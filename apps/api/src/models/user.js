import pool from "../config/db.js";
import { v4 as uuidv4 } from "uuid";
import { signUserToken } from "../util/authToken.js";
import bcrypt from "bcrypt";
import { sendEmailService } from "./mail.js";
import { buildAccountCredentialsEmail, buildPasswordResetEmail } from "../services/accountEmails.js";
import { createWarehouseService } from "./warehouse.js";
import {
    resolveSubscriptionFeatureCodesService,
    checkTenantCanAddUser,
    checkTenantCanAddWarehouse,
    getTenantSubscriptionUsageService,
} from "./subscription.js";
import { SUPER_ADMIN_EXCLUDED_PERMISSION_CODES } from "../constants/permissionCodes.js";
import { getUserPermissionsService } from "./userRole.js";
import { projectTenantSettings } from "../utils/bulkDiscount.js";
import { getPlatformVasAccessSettingsService } from "./platformSettings.js";
import {
    applyPlatformVasGate,
    applyVasFeatureGate,
    getVasTenantAccessFromSettings,
} from "../utils/vasTenantAccess.js";
import { maskEmail } from "../util/devOtp.js";
import { generatePassword } from "../util/secureRandom.js";
import { issueMfaChallenge, userRequiresMfa } from "./mfa.js";

const saltRounds = 12;

/** Map permission codes → { code, name, description } for client display. */
async function permissionsWithNames(permissionCodes = []) {
    const codes = [...new Set((permissionCodes || []).filter(Boolean))];
    if (!codes.length) return [];

    const namedRes = await pool.query(
        `SELECT code, name, description
         FROM permissions
         WHERE code = ANY($1::text[])`,
        [codes]
    );
    const byCode = new Map(namedRes.rows.map((row) => [row.code, row]));

    return codes.map((code) => {
        const row = byCode.get(code);
        if (row) {
            return {
                code: row.code,
                name: row.name || row.code,
                description: row.description || null,
            };
        }
        // Fallback for codes not in permissions table (rare / legacy)
        const name = String(code)
            .replace(/[._]/g, " ")
            .replace(/\b\w/g, (c) => c.toUpperCase());
        return { code, name, description: null };
    });
}

const updateLastLogin = (id) => {
    pool.query("UPDATE users SET last_login=$1 WHERE id=$2",[new Date(), id])    
}

export const loginService = async (payload) => {
    const { email, password } = payload;

    if (!email || !password) return {};

    const result = await pool.query(
        "SELECT id, password, temporary_password, password_expires_at, tenant_id, is_active, warehouse_id FROM users WHERE email = $1",
        [email.trim().toLowerCase()]
    );

    if (result.rowCount) {
        const foundUser = result.rows[0];

        if (foundUser.is_active) {
            // A forgot-password request stores only temporary_password; the real password keeps working.
            const pendingReset =
                Boolean(foundUser.temporary_password) && foundUser.temporary_password !== foundUser.password;
            const expired =
                foundUser.password_expires_at && new Date(foundUser.password_expires_at) < new Date();
            if (expired && !pendingReset) {
                return { passwordExpired: true };
            }
            let cmp = Boolean(foundUser.password) && (await bcrypt.compare(password, foundUser.password));
            if (cmp && pendingReset) {
                // The owner still knows their password, so cancel the reset someone requested.
                await pool.query(
                    "UPDATE users SET temporary_password = NULL, password_expires_at = NULL, updated_at = $1 WHERE id = $2",
                    [new Date(), foundUser.id]
                );
            }
            if (!cmp && pendingReset && (await bcrypt.compare(password, foundUser.temporary_password))) {
                if (expired) return { passwordExpired: true };
                // Proven access to the reset email: the temporary password becomes the password and
                // reset_password forces a new one, as for a new account.
                await pool.query("UPDATE users SET password = temporary_password, token_version = token_version + 1, updated_at = $1 WHERE id = $2", [
                    new Date(),
                    foundUser.id,
                ]);
                cmp = true;
            }
            if (cmp) {
                if (await userRequiresMfa(foundUser.id)) {
                    return {
                        mfaRequired: true,
                        mfaToken: issueMfaChallenge(foundUser.id),
                        code: "MFA_REQUIRED",
                    };
                }
                const token = await signUserToken(foundUser);
                updateLastLogin(foundUser.id)
                return { token };
            }
            else {
                return {};
            }
        }
        else {
            return {isActive: false};
        }
    }
    else {
        return {};
    }
}

export const getAllUsersService = async (currentUser) => {
    const params = [currentUser.tenant_id, currentUser.id];
    // console.log('params',params);
    const result = await pool.query(
        `SELECT 
            u.id,
            u.first_name,
            u.last_name,
            u.email,
            u.phone,
            u.is_active,
            u.merchant_id,
            w.name AS warehouse_name,
            u.created_at,
            u.deleted,
            COALESCE(json_agg(DISTINCT jsonb_build_object('id', r.id, 'name', r.name)) 
                     FILTER (WHERE r.id IS NOT NULL), '[]') AS roles
         FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON ur.role_id = r.id
         LEFT JOIN warehouses w ON w.id = u.warehouse_id
         WHERE u.tenant_id = $1
           AND u.id <> $2
           AND NOT EXISTS (
               SELECT 1
               FROM customer_profiles cp
               WHERE cp.user_id = u.id
                 AND cp.tenant_id = u.tenant_id
                 AND (cp.profile_type IS NULL OR lower(trim(cp.profile_type)) = 'customer')
           )
         GROUP BY u.id, u.first_name, u.last_name, u.email, u.phone, u.is_active, u.merchant_id, w.name, u.created_at, u.deleted
         ORDER BY u.first_name, u.last_name`,
        params
    );
    // console.log('result',result.rows);
    return result.rows;
}

export const toggleUserActiveService = async (payload) => {
    const { id, is_active } = payload;
    await assertNotCustomerPortalUser(id);
    const result = await pool.query(
        `UPDATE users
         SET is_active = $1,
             token_version = token_version + CASE WHEN $1 THEN 0 ELSE 1 END,
             updated_at = $2
         WHERE id = $3
         RETURNING id, first_name, is_active`,
        [is_active, new Date(), id]
    );
    return result.rows[0] || null;
}

export const getUserByIdService = async (id) => {
    const userRes = await pool.query("SELECT u.id, u.first_name, u.last_name, u.deleted, u.merchant_id, u.email, u.phone, u.last_login, u.tenant_id, u.is_active, (u.temporary_password IS NOT NULL AND u.temporary_password = u.password) AS must_reset_password, u.warehouse_id, w.name AS warehouse_name FROM users u LEFT JOIN warehouses w ON u.warehouse_id = w.id WHERE u.id = $1", [id]);
    if(userRes.rowCount){
        const merchantRes = await pool.query(`SELECT id, agent_type, status FROM merchants WHERE user_id = $1 LIMIT 1`, [userRes.rows[0].id]);
        userRes.rows[0].merchant_id = merchantRes.rows[0]?.id ?? null;
        userRes.rows[0].merchant_agent_type = merchantRes.rows[0]?.agent_type ?? null;
        userRes.rows[0].merchant_status = merchantRes.rows[0]?.status ?? null;
        // Fetch tenant details (name, address, phone, email) as "company" in response data
        let company = null;
        if(userRes.rows[0]?.tenant_id){
            const tenantRes = await pool.query(
                `SELECT t.name, t.phone, t.address, t.organization, t.email, t.website, t.industry_id, t.logo, t.subscription_id, t.settings
                 FROM tenants t
                 WHERE t.id = $1`,
                [userRes.rows[0].tenant_id]
            );

            if (tenantRes.rowCount) {
                let industry = "Not set";
                if (tenantRes.rows[0].industry_id) {
                    const industryRes = await pool.query(
                        `SELECT name FROM industries WHERE id = $1`,
                        [tenantRes.rows[0].industry_id]
                    );
                    if (industryRes.rowCount && industryRes.rows[0].name) {
                        industry = industryRes.rows[0].name;
                    }
                }
                const planUsage = await getTenantSubscriptionUsageService(userRes.rows[0].tenant_id);
                let subscription = null;
                if (tenantRes.rows[0].subscription_id) {
                    const subRes = await pool.query(
                        `SELECT id, name, status, amount, billing_interval, start_at, end_at, features
                         FROM subscriptions
                         WHERE id = $1
                         LIMIT 1`,
                        [tenantRes.rows[0].subscription_id]
                    );
                    if (subRes.rowCount) {
                        const subRow = subRes.rows[0];
                        const planFeatures = await resolveSubscriptionFeatureCodesService({
                            subscriptionId: subRow.id,
                            subscriptionName: subRow.name,
                            fallbackFeatures: subRow.features,
                        });
                        const platformVas = await getPlatformVasAccessSettingsService();
                        const entitlementFeatures = applyVasFeatureGate(
                            planFeatures,
                            applyPlatformVasGate(
                                getVasTenantAccessFromSettings(tenantRes.rows[0].settings),
                                platformVas
                            )
                        );
                        subscription = {
                            id: subRow.id,
                            name: subRow.name,
                            status: subRow.status,
                            amount: subRow.amount != null ? Number(subRow.amount) : null,
                            billing_interval: subRow.billing_interval ?? null,
                            start_at: subRow.start_at,
                            end_at: subRow.end_at,
                            features: entitlementFeatures,
                            limits: {
                                maxUsers: planUsage.maxUsers,
                                maxWarehouses: planUsage.maxWarehouses,
                                maxLocations: planUsage.maxLocations,
                                userCount: planUsage.userCount,
                                warehouseCount: planUsage.warehouseCount,
                                locationCount: planUsage.locationCount,
                            },
                        };
                    }
                }

                const saleCheck = await pool.query(
                    `SELECT EXISTS (
                        SELECT 1 FROM sales WHERE tenant_id = $1
                     ) AS has_first_sale`,
                    [userRes.rows[0].tenant_id]
                );
                const has_first_sale = Boolean(saleCheck.rows[0]?.has_first_sale);

                company = {
                    name: tenantRes.rows[0].name || null,
                    address: tenantRes.rows[0].address || null,
                    phone: tenantRes.rows[0].phone || null,
                    email: tenantRes.rows[0].email || null,
                    organization: tenantRes.rows[0].organization || null,
                    website: tenantRes.rows[0].website || null,
                    industry,
                    industry_id: tenantRes.rows[0].industry_id ?? null,
                    logo: tenantRes.rows[0].logo || null,
                    /** Used to hide Go live checklist after the shop's first sale. */
                    has_first_sale,
                    subscription,
                    plan_usage: planUsage,
                    settings: projectTenantSettings(tenantRes.rows[0].settings),
                };
            }

            // Load user roles and permissions and return it as settings

            // Get roles for this user
            let roles = [];
            let permissions = [];
            if (userRes.rows[0]?.id) {
                // Load roles
                const rolesRes = await pool.query(
                    `SELECT r.name, r.description
                    FROM user_roles ur
                    INNER JOIN roles r ON ur.role_id = r.id
                    WHERE ur.user_id = $1`,
                    [userRes.rows[0].id]
                );
                if (rolesRes.rowCount) {
                    roles = rolesRes.rows.map(r => ({
                        name: r.name,
                        description: r.description
                    }));
                }

                // Load permissions via the same path as API auth (Super Admin shortcut included).
                const permissionCodes = await getUserPermissionsService(
                    userRes.rows[0].id,
                    userRes.rows[0].tenant_id
                );
                permissions = await permissionsWithNames(permissionCodes);
            }

            // Add settings with roles and permissions
            userRes.rows[0].settings = { roles, permissions };

            // Include profile image persisted in user_preferences.profile.image_url
            // so frontends can render avatar directly from /users/me.
            const prefsRes = await pool.query(
                `SELECT preferences
                 FROM user_preferences
                 WHERE user_id = $1
                 LIMIT 1`,
                [userRes.rows[0].id]
            );
            const prefs = prefsRes.rows[0]?.preferences || {};
            const profileImageUrl =
                prefs?.profile?.image_url ||
                prefs?.profile?.imageUrl ||
                null;
            if (profileImageUrl) {
                userRes.rows[0].profile_image = profileImageUrl;
                userRes.rows[0].settings = {
                    ...userRes.rows[0].settings,
                    profile: {
                        ...(userRes.rows[0].settings?.profile || {}),
                        image_url: profileImageUrl,
                    },
                };
            }
        } 

        const rtn = { ...userRes.rows[0], company };
        
        if(rtn.must_reset_password) {
            rtn.reset_password = true;
        }

        delete rtn['must_reset_password'];
        delete rtn['tenant_id'];
        /** id + merchant_id retained for client routing / portal gating */

        // console.log('rtn', rtn);
        return rtn;
    }

    return null;
}

export const getUserDetailsService = async (id) => {
    const result = await pool.query(
        `SELECT 
            u.id,
            u.first_name,
            u.last_name,
            u.email,
            u.last_login,
            u.created_at,
            u.deleted,
            u.deleted_reason,
            u.deleted_at,
            u.deleted_by,
            u.phone,
            u.is_active,
            u.tenant_id,
            u.warehouse_id,
            w.name AS warehouse_name,
            (u.temporary_password IS NOT NULL AND u.temporary_password = u.password) AS must_reset_password,
            u.mfa_enabled
         FROM users u
         LEFT JOIN warehouses w ON u.warehouse_id = w.id
         WHERE u.id = $1`,
        [id]
    );

    if (!result.rowCount) {
        return null;
    }

    const user = result.rows[0];

    // Load roles
    let roles = [];
    const rolesRes = await pool.query(
        `SELECT r.id, r.name
         FROM user_roles ur
         INNER JOIN roles r ON ur.role_id = r.id
         WHERE ur.user_id = $1`,
        [id]
    );
    if (rolesRes.rowCount) {
        roles = rolesRes.rows.map(r => ({
            id: r.id,
            name: r.name
        }));
    }

    // Load permissions via the same path as API auth (Super Admin shortcut included).
    let permissions = [];
    if (user.tenant_id) {
        const permissionCodes = await getUserPermissionsService(id, user.tenant_id);
        permissions = await permissionsWithNames(permissionCodes);
    }

    return {
        ...user,
        roles,
        permissions,
    };
}

/** App-signup / B2C portal accounts — not editable as staff users. */
async function assertNotCustomerPortalUser(userId) {
    const id = String(userId || "").trim();
    if (!id) return;
    const byRole = await pool.query(
        `SELECT 1
         FROM user_roles ur
         INNER JOIN roles r ON r.id = ur.role_id
         WHERE ur.user_id = $1 AND lower(r.name) = 'customer'
         LIMIT 1`,
        [id]
    );
    if (byRole.rowCount) {
        const err = new Error("App signup customer accounts cannot be edited here.");
        err.status = 400;
        throw err;
    }
    const byProfile = await pool.query(
        `SELECT 1
         FROM customer_profiles cp
         WHERE cp.user_id = $1
           AND (cp.profile_type IS NULL OR lower(trim(cp.profile_type)) = 'customer')
         LIMIT 1`,
        [id]
    );
    if (byProfile.rowCount) {
        const err = new Error("App signup customer accounts cannot be edited here.");
        err.status = 400;
        throw err;
    }
}

const STAFF_TEMP_PASSWORD_MS = 24 * 60 * 60 * 1000;

const sendCredentials = async (data) => {
    try {
        await sendEmailService(data);
        return true;
    } catch (err) {
        console.error(`[new user credentials] email send failed for ${maskEmail(data?.receipient)}; reset the password to resend: ${err?.message || "n/a"}`);
        return false;
    }
}

async function shopNameForTenant(tenantId) {
    if (!tenantId) return null;
    const result = await pool.query(`SELECT name, organization FROM tenants WHERE id = $1 LIMIT 1`, [tenantId]);
    const row = result.rows[0];
    const shop = String(row?.organization || row?.name || "").trim();
    return shop || null;
}

const sendNewPassword = async (data) => {
    try {
        await sendEmailService(data);
    } catch (err) {
        console.error(`[password reset] email send failed for ${data?.receipient}: ${err?.message || "n/a"}`);
    }
}

export const createUserService = async (payload) => {
    const { 
        first_name, 
        last_name, 
        email, 
        tenant_id, 
        phone, 
        registration_method, 
        isOnboarding = false, 
        password,
        role_id,
        warehouse_id,
        user_permissions = [],
        assigned_by_user_id,
        email_credentials = true,
    } = payload;

    // console.log('user create payload',payload);

    if (!first_name || !last_name || !tenant_id) {
        return { message: "Missing params first_name, last_name and tenant_id are required." };
    }

    if (!email || !String(email).trim()) {
        return { message: "Missing parameter email is required." };
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const phoneForInsert =
        phone != null && String(phone).trim() !== "" ? String(phone).trim() : null;

    if (!isOnboarding && !phoneForInsert) {
        return { message: "Missing parameter phone is required." };
    }

    const userCap = await checkTenantCanAddUser(tenant_id, { isOnboarding });
    if (!userCap.ok) {
        return { message: userCap.message };
    }

    const existingEmail = await pool.query(`SELECT id FROM users WHERE email = $1 LIMIT 1`, [normalizedEmail]);
    if (existingEmail.rowCount > 0) {
        return { message: "An account with this email already exists." };
    }

    if (phoneForInsert) {
        const existingPhone = await pool.query(`SELECT id FROM users WHERE phone = $1 LIMIT 1`, [phoneForInsert]);
        if (existingPhone.rowCount > 0) {
            return { message: "An account with this phone number already exists." };
        }
    }

    const id = uuidv4();
    const method = registration_method || "manual";
    const isManual = method === "manual";

    let plainPassword = null;
    let passwordHash = null;
    // An owner's own signup password is permanent; generated or admin-set passwords are temporary.
    const ownChosenPassword = Boolean(isOnboarding && password);

    if (ownChosenPassword) {
        plainPassword = password;
        passwordHash = await bcrypt.hash(plainPassword, saltRounds);
    } else if (isManual) {
        if (!isOnboarding && password != null && String(password).trim() !== "") {
            plainPassword = String(password).trim();
        } else {
            plainPassword = generatePassword(12);
        }
        passwordHash = await bcrypt.hash(plainPassword, saltRounds);
    }

    let resolvedWarehouseId = warehouse_id ?? null;
    if (isOnboarding) {
        const whCap = await checkTenantCanAddWarehouse(tenant_id);
        if (!whCap.ok) {
            return { message: whCap.message };
        }
        const wh = await createWarehouseService({
            name: "Main store",
            manager: `${first_name} ${last_name}`.trim(),
            phone: phoneForInsert,
            tenant_id,
            address: null,
            is_refrigerated: false,
            location_id: null,
            creator_id: null,
            printer_type: "any",
        });
        if (!wh?.id) {
            return { message: "Failed to create default store." };
        }
        resolvedWarehouseId = wh.id;
    }

    const values = [
        id,
        first_name,
        last_name,
        normalizedEmail,
        tenant_id,
        phoneForInsert,
        passwordHash,
        ownChosenPassword ? null : passwordHash,
        new Date(),
        true,
        method,
        resolvedWarehouseId,
        ownChosenPassword ? null : new Date(Date.now() + STAFF_TEMP_PASSWORD_MS),
    ]
    // console.log('values',values);
    const result = await pool.query(
        `INSERT INTO users 
            (id, first_name, last_name, email, tenant_id, phone, password, temporary_password, created_at, is_active, registration_method, warehouse_id, password_expires_at)
         VALUES 
            ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING id`,
        values
    );

    const newUser = result.rows[0];

    if (isOnboarding && newUser?.id && resolvedWarehouseId) {
        await pool.query(`UPDATE warehouses SET creator_id = $1, updated_at = $2 WHERE id = $3`, [
            newUser.id,
            new Date(),
            resolvedWarehouseId,
        ]);
    }

    // 1. Create admin role for this tenant (if not exists)
    const roleId = isOnboarding ? uuidv4() : role_id;
    const roleName = 'Super Admin';
    const roleDesc = 'System Super Administrator (full permissions)';
    // let adminRole = null;
    let permissions = [];

    if(isOnboarding) {
    // Check if admin role already exists for this tenant
        // const roleCheck = await pool.query(
        //     `SELECT id FROM roles WHERE name = $1 AND tenant_id = $2`,
        //     [roleName, tenant_id]
        // );

        // if (roleCheck.rows.length > 0) {
        //     adminRole = roleCheck.rows[0];
        // } 
        // else {
            // const newRoleResult = 
            await pool.query(
                `INSERT INTO roles (id, name, description, tenant_id, created_at)
                VALUES ($1, $2, $3, $4, $5) RETURNING id`,
                [roleId, roleName, roleDesc, tenant_id, new Date()]
            );
        //     adminRole = { id: newRoleResult.rows[0].id };
        // }

        // 2. Assign all permissions to this role in role_permissions table
        // Find all permissions
        const excludedPlaceholders = SUPER_ADMIN_EXCLUDED_PERMISSION_CODES.map((_, i) => `$${i + 1}`).join(", ");
        const permsResult = await pool.query(
            `SELECT id FROM permissions WHERE code NOT IN (${excludedPlaceholders})`,
            SUPER_ADMIN_EXCLUDED_PERMISSION_CODES
        );
        permissions = permsResult.rows.map(row => row.id);
    }
    else {
        permissions = user_permissions.length > 0 ? user_permissions : [];
    }

    // console.log('permissions to assign',permissions);

    // Find already assigned permissions (avoid duplicates)
    const existingPermsRes = await pool.query(
        `SELECT permission_id FROM role_permissions WHERE role_id = $1`,
        [roleId]
    );

    const existingPermIds = new Set(existingPermsRes.rows.map(r => r.permission_id));

    // Insert missing role_permissions
    for (const permId of permissions) {
        if (!existingPermIds.has(permId)) {
            await pool.query(
                `INSERT INTO role_permissions (id, role_id, permission_id) VALUES ($1, $2, $3)`,
                [uuidv4(), roleId, permId]
            );
        }
    }

    // 3. Assign role to this user (user_roles)
    // Check if user already has the role
    const userRoleRes = await pool.query(
        `SELECT id FROM user_roles WHERE user_id = $1 AND role_id = $2`,
        [id, roleId]
    );
    const assignedByForRole = assigned_by_user_id || id;
    if (userRoleRes.rows.length === 0) {
        await pool.query(
            `INSERT INTO user_roles (id, user_id, role_id, assigned_by, created_at) VALUES ($1, $2, $3, $4, $5)`,
            [uuidv4(), id, roleId, assignedByForRole, new Date()]
        );
    }

    if (newUser.id) {
        const sendCreds =
            Boolean(plainPassword) && !password &&
            isManual &&
            (isOnboarding || email_credentials);
        let credentialsEmailed = null;
        if (sendCreds) {
            const shopName = await shopNameForTenant(tenant_id);
            credentialsEmailed = await sendCredentials({
                from: "noreply",
                sender_name: "Shopynn",
                receipient: normalizedEmail,
                ...buildAccountCredentialsEmail({
                    firstName: first_name,
                    email: normalizedEmail,
                    temporaryPassword: plainPassword,
                    expiresIn: "24 hours",
                    shopName,
                }),
            });
        }
        return { id: newUser.id, credentials_emailed: credentialsEmailed };
    }

    return { status: "Errored" };
}

export const updateUserService = async (payload) => {
    const { id, first_name, last_name, email, fcm_token, phone, is_active, role_id, warehouse_id } = payload;
    await assertNotCustomerPortalUser(id);
    const updates = [];
    const values = [];
    let i = 1;
    if (first_name !== undefined) { updates.push(`first_name = $${i++}`); values.push(first_name); }
    if (last_name !== undefined) { updates.push(`last_name = $${i++}`); values.push(last_name); }
    if (email !== undefined) { updates.push(`email = $${i++}`); values.push(email); }
    if (fcm_token !== undefined) { updates.push(`fcm_token = $${i++}`); values.push(fcm_token === "" ? null : fcm_token); }
    if (phone !== undefined) { updates.push(`phone = $${i++}`); values.push(phone); }
    if (is_active !== undefined) {
        updates.push(`is_active = $${i++}`);
        values.push(is_active);
        if (!is_active) updates.push(`token_version = token_version + 1`);
    }
    if (warehouse_id !== undefined) { updates.push(`warehouse_id = $${i++}`); values.push(warehouse_id); }

    let updatedRow = null;
    if (updates.length > 0) {
        updates.push(`updated_at = $${i++}`);
        values.push(new Date(), id);
        const result = await pool.query(
            `UPDATE users SET ${updates.join(", ")} WHERE id = $${i} RETURNING id`,
            values
        );
        updatedRow = result.rows[0] || null;
        if (!updatedRow) return null;
    } else {
        // Role-only (or no-op) updates must not 404 — confirm the user exists first.
        const exists = await pool.query(`SELECT id FROM users WHERE id = $1`, [id]);
        updatedRow = exists.rows[0] || null;
        if (!updatedRow) return null;
    }

    // Update user role if role_id is provided and different from the current
    if (role_id) {
        // Get current roles for user
        const currentRolesRes = await pool.query(
            "SELECT role_id FROM user_roles WHERE user_id = $1",
            [id]
        );
        // Only update if the user doesn't already have the same role
        const currentRoleIds = currentRolesRes.rows.map(r => r.role_id);
        if (!currentRoleIds.includes(role_id) || currentRoleIds.length !== 1) {
            // Remove existing roles for this user
            await pool.query("DELETE FROM user_roles WHERE user_id = $1", [id]);
            // Add the new role
            await pool.query(
                `INSERT INTO user_roles (id, user_id, role_id, assigned_by, created_at)
                 VALUES ($1, $2, $3, $4, $5)`,
                [uuidv4(), id, role_id, id, new Date()]
            );
        }
    }

    return updatedRow;
};

/**
 * The signed-in person deletes their own login. Personal details are removed and the
 * session is revoked. Sales and other shop records stay with the business.
 */
export const deleteMyAccountService = async (userId) => {
    const id = String(userId || "").trim();
    if (!id) return null;

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const current = await client.query(
            `SELECT id, email, phone, deleted FROM users WHERE id = $1 FOR UPDATE`,
            [id]
        );
        const row = current.rows[0];
        if (!row) {
            await client.query("ROLLBACK");
            return null;
        }
        if (row.deleted) {
            await client.query("ROLLBACK");
            const err = new Error("This account is already deleted.");
            err.status = 400;
            throw err;
        }

        const oldEmail = String(row.email || "").trim().toLowerCase();
        const oldPhone = String(row.phone || "").trim();
        if (oldEmail || oldPhone) {
            await client.query(
                `UPDATE customers
                 SET name = 'Deleted customer',
                     email = NULL,
                     phone = NULL,
                     address = NULL,
                     notes = NULL,
                     updated_at = now()
                 WHERE tenant_id = (SELECT tenant_id FROM users WHERE id = $1)
                   AND (
                     customer_profile_id IN (SELECT id FROM customer_profiles WHERE user_id = $1)
                     OR ($2 <> '' AND lower(email) = $2)
                     OR ($3 <> '' AND phone = $3)
                   )`,
                [id, oldEmail, oldPhone]
            );
        }

        const tombstone = `deleted-${id}@deleted.shopynn.local`;
        const deadPassword = await bcrypt.hash(uuidv4(), 10);
        await client.query(
            `UPDATE users
             SET first_name = 'Deleted',
                 last_name = 'Account',
                 email = $2,
                 phone = NULL,
                 password = $3,
                 temporary_password = NULL,
                 password_expires_at = NULL,
                 fcm_token = NULL,
                 is_active = false,
                 deleted = true,
                 deleted_at = now(),
                 deleted_by = $1,
                 deleted_reason = 'Account deleted by the user',
                 token_version = token_version + 1,
                 updated_at = now()
             WHERE id = $1`,
            [id, tombstone, deadPassword]
        );
        await client.query(
            `UPDATE user_preferences
             SET preferences = preferences - 'profile',
                 updated_at = now()
             WHERE user_id = $1`,
            [id]
        );
        await client.query(
            `UPDATE user_sessions
             SET revoked_at = now()
             WHERE user_id = $1 AND revoked_at IS NULL`,
            [id]
        );
        await client.query("COMMIT");
        return { id };
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch {
            /* already closed */
        }
        throw error;
    } finally {
        client.release();
    }
};

export const deleteUserService = async (payload) => {
    const { id, deleted_by, deleted_reason } = payload;
    await assertNotCustomerPortalUser(id);
    const result = await pool.query(
        `UPDATE users
         SET is_active = false,
             token_version = token_version + 1,
             deleted = true,
             deleted_at = $1,
             deleted_by = $2,
             deleted_reason = $3,
             updated_at = $1
         WHERE id = $4
         RETURNING id, first_name`,
        [new Date(), deleted_by || null, deleted_reason || null, id]
    );

    return result.rows[0];
}

export const resetPasswordService = async (newPassword, oldPassword, id) => {    
    if(!newPassword || !oldPassword) return {status: 400, message: "New password and old password are required"};

    // Ensure the old password is correct before changing
    // Fetch current hashed password for this user
    const userResult = await pool.query("SELECT password FROM users WHERE id = $1", [id]);
    if (userResult.rowCount === 0) {
        return {status: 404, message: "User not found"};
    }
    const user = userResult.rows[0];

    const passwordMatch = await bcrypt.compare(oldPassword, user.password);

    if (!passwordMatch) {
        return {status: 400, message: "Old password is incorrect"};
    }
    const password = await bcrypt.hash(newPassword, saltRounds);
    // console.log('bcrypt',password);
 
    const result = await pool.query(`
        UPDATE users SET password=$1, temporary_password=$2, password_expires_at=$3, token_version = token_version + 1, updated_at=$4  WHERE id=$5 RETURNING id`,
        [ password, null, null, new Date(), id]
    );

    if(result.rows[0]) {
        // console.log('result.rows[0]',result.rows[0]);
        return {status: 201}
    }

    return {status: 500}
}

export const changePasswordWithTemporaryService = async (payload = {}) => {
    const {
        user_id,
        current_password,
        new_password,
    } = payload;

    if (!user_id || !current_password || !new_password) {
        return { status: 400, message: "Current password and new password are required." };
    }

    if (String(new_password).length < 8) {
        return { status: 400, message: "Password must be at least 8 characters." };
    }

    const userResult = await pool.query(
        "SELECT id, password, temporary_password, password_expires_at FROM users WHERE id = $1",
        [user_id]
    );

    if (!userResult.rowCount) {
        return { status: 404, message: "User not found." };
    }

    const user = userResult.rows[0];
    if (!user.temporary_password) {
        return { status: 400, message: "No password is set for this user." };
    }

    if (user.password_expires_at && new Date(user.password_expires_at) < new Date()) {
        return { status: 400, message: "Password expired." };
    }

    const temporaryMatches = await bcrypt.compare(
        String(current_password),
        String(user.temporary_password)
    );

    if (!temporaryMatches) {
        return { status: 400, message: "Current password is incorrect." };
    }

    const passwordHash = await bcrypt.hash(String(new_password), saltRounds);
    await pool.query(
        `UPDATE users
         SET password = $1,
             temporary_password = NULL,
             password_expires_at = NULL,
             token_version = token_version + 1,
             updated_at = $2
         WHERE id = $3`,
        [passwordHash, new Date(), user_id]
    );

    return { status: 200 };
}

/** Activates a user that was created inactive (e.g. a recruit awaiting approval) and emails a temporary password. */
export const activateUserWithCredentialsService = async (userId) => {
    const result = await pool.query(`SELECT id, first_name, email FROM users WHERE id = $1`, [userId]);
    if (!result.rowCount) return { status: 404, message: "User not found." };
    const user = result.rows[0];

    const plainPassword = generatePassword(12);
    const passwordHash = await bcrypt.hash(plainPassword, saltRounds);
    await pool.query(
        `UPDATE users
         SET password = $1, temporary_password = $1, password_expires_at = $2, is_active = true,
             token_version = token_version + 1, updated_at = $3
         WHERE id = $4`,
        [passwordHash, new Date(Date.now() + 24 * 60 * 60 * 1000), new Date(), user.id]
    );

    sendNewPassword({
        from: "noreply",
        sender_name: "Shopynn",
        receipient: user.email,
        ...buildAccountCredentialsEmail({
            firstName: user.first_name,
            email: user.email,
            temporaryPassword: plainPassword,
            expiresIn: "24 hours",
            accountKind: "agent",
        }),
    });
    return { status: 200 };
};

/** New temporary password for a staff member who has not signed in yet. */
export const resendStaffCredentialsService = async ({ userId, tenantId }) => {
    const result = await pool.query(
        `SELECT id, first_name, email, tenant_id, is_active, deleted, last_login,
                (temporary_password IS NOT NULL AND temporary_password = password) AS must_reset_password
         FROM users
         WHERE id = $1
         LIMIT 1`,
        [userId]
    );
    if (!result.rowCount || String(result.rows[0].tenant_id) !== String(tenantId)) {
        return { status: 404, message: "User not found." };
    }
    const user = result.rows[0];
    if (user.deleted) return { status: 400, message: "This user has been deleted." };
    await assertNotCustomerPortalUser(user.id);
    if (!user.is_active) return { status: 400, message: "Activate this user before resending the welcome email." };
    if (user.last_login) return { status: 400, message: "This user has already signed in." };
    if (!user.must_reset_password) {
        return { status: 400, message: "This user has already chosen a password." };
    }

    const plainPassword = generatePassword(12);
    const passwordHash = await bcrypt.hash(plainPassword, saltRounds);
    await pool.query(
        `UPDATE users
         SET password = $1,
             temporary_password = $1,
             password_expires_at = $2,
             token_version = token_version + 1,
             updated_at = $3
         WHERE id = $4`,
        [passwordHash, new Date(Date.now() + STAFF_TEMP_PASSWORD_MS), new Date(), user.id]
    );

    const shopName = await shopNameForTenant(user.tenant_id);
    const emailed = await sendCredentials({
        from: "noreply",
        sender_name: "Shopynn",
        receipient: user.email,
        ...buildAccountCredentialsEmail({
            firstName: user.first_name,
            email: user.email,
            temporaryPassword: plainPassword,
            expiresIn: "24 hours",
            shopName,
        }),
    });
    if (!emailed) {
        return { status: 502, message: "The welcome email could not be sent. Try again." };
    }
    return { status: 200, credentials_emailed: true };
};

export const forgotPasswordService = async (email) => {
    const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!normalized) return { status: 400, message: "Email is required." };

    const result = await pool.query(
        "SELECT id, first_name, email FROM users WHERE email = $1 AND is_active = true",
        [normalized]
    );

    if (result.rowCount) {
        const user = result.rows[0];
        const plainPassword = generatePassword(12);
        const temporaryHash = await bcrypt.hash(plainPassword, saltRounds);
        const passwordExpiresAt = new Date(Date.now() + 30 * 60 * 1000);

        // Leave the current password in place so a request from someone else can't lock the owner out.
        await pool.query(
            `UPDATE users
             SET temporary_password = $1,
                 password_expires_at = $2,
                 updated_at = $3
             WHERE id = $4`,
            [temporaryHash, passwordExpiresAt, new Date(), user.id]
        );

        sendNewPassword({
            from: "noreply",
            sender_name: "Shopynn",
            receipient: user.email,
            ...buildPasswordResetEmail({ firstName: user.first_name, email: user.email, temporaryPassword: plainPassword }),
        });
    }
    // Same response whether or not the email has an account, so it can't be used to probe for users.

    return { status: 200 };
}

/**
 * Tie merchant-related permissions to a role and assign that role to a user.
 * Body: { user_id, role_id }
 */
export const assignMerchantPermissionsToUserRoleService = async ({
    user_id,
    role_id,
    tenant_id,
    assigned_by,
}) => {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        const userRes = await client.query(
            `SELECT id FROM users WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
            [user_id, tenant_id]
        );
        if (userRes.rowCount === 0) {
            await client.query("ROLLBACK");
            return { status: 404, message: "User not found for this tenant." };
        }

        const roleRes = await client.query(
            `SELECT id FROM roles WHERE id = $1 AND (tenant_id = $2 OR tenant_id IS NULL) LIMIT 1`,
            [role_id, tenant_id]
        );
        if (roleRes.rowCount === 0) {
            await client.query("ROLLBACK");
            return { status: 404, message: "Role not found for this tenant." };
        }

        const permissionCodes = ["merchants.view", "merchants.operate", "merchants.manage_team", "merchants.payouts.approve", "tenants.directory.view"];
        const permsResult = await client.query(
            `SELECT id, code FROM permissions WHERE code = ANY($1::text[])`,
            [permissionCodes]
        );
        if (permsResult.rowCount === 0) {
            await client.query("ROLLBACK");
            return { status: 404, message: "Required permissions are missing." };
        }

        let permissionsLinked = 0;
        for (const row of permsResult.rows) {
            const inserted = await client.query(
                `INSERT INTO role_permissions (id, role_id, permission_id)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (role_id, permission_id) DO NOTHING
                 RETURNING id`,
                [uuidv4(), role_id, row.id]
            );
            if (inserted.rowCount > 0) permissionsLinked++;
        }

        await client.query(
            `INSERT INTO user_roles (id, user_id, role_id, assigned_by, created_at)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (user_id, role_id) DO UPDATE
             SET assigned_by = EXCLUDED.assigned_by`,
            [uuidv4(), user_id, role_id, assigned_by || null, new Date()]
        );

        await client.query("COMMIT");
        return {
            status: 200,
            user_id,
            role_id,
            permissions: permsResult.rows.map((r) => r.code),
            permissions_linked: permissionsLinked,
            role_assigned: true,
        };
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};