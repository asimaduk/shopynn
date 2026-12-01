import pool from "../config/db.js";
import { sendToTokens } from "../services/firebaseMessaging.js";
import { sendEmailService } from "../models/mail.js";
import { renderEmail, signoff, textBlock } from "../services/emailLayout.js";
import { sendSmsService, isSmsConfigured } from "../services/sms.js";
import { createNotificationService } from "../models/notification.js";
import {
    getTenantStaffRecipients,
    resolveEngagementAudienceTenantIds,
} from "./tenantEngagement.js";

const FCM_CHUNK = 450;

export const BROADCAST_AUDIENCES = [
    { id: "myself", label: "Myself only", needsConfirm: false },
    { id: "all", label: "All active staff", needsConfirm: true },
    {
        id: "inactive_quiet",
        label: "Inactive: went quiet (no sale 14d)",
        needsConfirm: true,
    },
    {
        id: "inactive_never_activated",
        label: "Inactive: never activated",
        needsConfirm: true,
    },
    {
        id: "inactive_expired_recent",
        label: "Inactive: recently expired",
        needsConfirm: true,
    },
    {
        id: "inactive_expiring_soon",
        label: "At risk: expiring within 3 days",
        needsConfirm: true,
    },
    {
        id: "inactive_cold_login",
        label: "Inactive: no login 14d",
        needsConfirm: true,
    },
    {
        id: "inactive_all",
        label: "All inactive / at-risk shops",
        needsConfirm: true,
    },
];

const AUDIENCE_IDS = new Set(BROADCAST_AUDIENCES.map((a) => a.id));

export function normalizeBroadcastAudience(raw) {
    const audience = String(raw || "myself").trim().toLowerCase();
    return AUDIENCE_IDS.has(audience) ? audience : "myself";
}

/**
 * @param {{ audience: string, user: { id: string } }} opts
 */
export async function getBroadcastAudienceService({ audience, user }) {
    const aud = normalizeBroadcastAudience(audience);
    if (aud === "myself") {
        const r = await pool.query(
            `SELECT id, email, phone, fcm_token, tenant_id, first_name, last_name
             FROM users
             WHERE id = $1 AND deleted = false AND is_active = true`,
            [user.id]
        );
        return r.rows;
    }

    if (aud === "all") {
        const r = await pool.query(
            `SELECT id, email, phone, fcm_token, tenant_id, first_name, last_name
             FROM users
             WHERE deleted = false
               AND is_active = true
               AND coalesce(user_type, 0) <> 0`
        );
        return r.rows;
    }

    const tenantIds = await resolveEngagementAudienceTenantIds(aud);
    return getTenantStaffRecipients(tenantIds || []);
}

export async function getBroadcastAudienceCountsService({ audience, user }) {
    const aud = normalizeBroadcastAudience(audience);
    const rows = await getBroadcastAudienceService({ audience: aud, user });
    let push = 0;
    let email = 0;
    let sms = 0;
    const tenantIds = new Set();
    for (const row of rows) {
        if (String(row.fcm_token || "").trim()) push += 1;
        if (String(row.email || "").trim()) email += 1;
        if (String(row.phone || "").trim()) sms += 1;
        if (row.tenant_id) tenantIds.add(String(row.tenant_id));
    }
    return {
        audience: aud,
        recipients: rows.length,
        shops: tenantIds.size,
        push,
        email,
        sms,
        sms_configured: isSmsConfigured(),
        audiences: BROADCAST_AUDIENCES,
    };
}

/**
 * Platform broadcast: push / email / SMS to myself, all staff, or inactive segments.
 */
export async function sendBroadcastService({
    audience = "myself",
    channels = {},
    title,
    body,
    user,
    createInApp = true,
}) {
    const titleTrim = String(title || "").trim();
    const bodyTrim = String(body || "").trim();
    if (!titleTrim) throw new Error("title is required");
    if (!bodyTrim) throw new Error("body is required");

    const wantPush = Boolean(channels.push);
    const wantEmail = Boolean(channels.email);
    const wantSms = Boolean(channels.sms);
    if (!wantPush && !wantEmail && !wantSms) {
        throw new Error("Select at least one channel: push, email, or sms");
    }

    const aud = normalizeBroadcastAudience(audience);
    const recipients = await getBroadcastAudienceService({ audience: aud, user });

    const summary = {
        audience: aud,
        recipients: recipients.length,
        push: { attempted: 0, success: 0, failure: 0 },
        email: { attempted: 0, success: 0, failure: 0 },
        sms: { attempted: 0, success: 0, failure: 0, skipped_unconfigured: 0 },
        in_app: { created: 0 },
    };

    if (wantPush) {
        const tokens = [
            ...new Set(
                recipients
                    .map((r) => String(r.fcm_token || "").trim())
                    .filter(Boolean)
            ),
        ];
        summary.push.attempted = tokens.length;
        for (let i = 0; i < tokens.length; i += FCM_CHUNK) {
            const chunk = tokens.slice(i, i + FCM_CHUNK);
            const result = await sendToTokens(chunk, {
                notification: { title: titleTrim, body: bodyTrim },
                data: {
                    type: "broadcast",
                    title: titleTrim,
                    body: bodyTrim,
                },
            });
            summary.push.success += result.successCount || 0;
            summary.push.failure += result.failureCount || 0;
        }
    }

    if (wantEmail) {
        for (const row of recipients) {
            const to = String(row.email || "").trim();
            if (!to) continue;
            summary.email.attempted += 1;
            try {
                await sendEmailService({
                    sender_name: "Shopynn",
                    receipient: to,
                    from: "noreply",
                    subject: titleTrim,
                    text: bodyTrim,
                    html: renderEmail({
                        heading: titleTrim,
                        preheader: bodyTrim.slice(0, 120),
                        body: [textBlock(bodyTrim), signoff()],
                    }),
                });
                summary.email.success += 1;
            } catch (err) {
                summary.email.failure += 1;
                console.warn("broadcast email failed", to, err?.message || err);
            }
        }
    }

    if (wantSms) {
        if (!isSmsConfigured()) {
            const withPhone = recipients.filter((r) => String(r.phone || "").trim()).length;
            summary.sms.skipped_unconfigured = withPhone;
        } else {
            for (const row of recipients) {
                const phone = String(row.phone || "").trim();
                if (!phone) continue;
                summary.sms.attempted += 1;
                const result = await sendSmsService({
                    to: phone,
                    message: `${titleTrim}\n${bodyTrim}`.slice(0, 320),
                });
                if (result.ok) summary.sms.success += 1;
                else summary.sms.failure += 1;
            }
        }
    }

    if (createInApp && (wantPush || wantEmail || wantSms)) {
        for (const row of recipients) {
            if (!row.tenant_id || !row.id) continue;
            try {
                await createNotificationService({
                    tenant_id: row.tenant_id,
                    user_id: row.id,
                    type: "broadcast",
                    title: titleTrim,
                    message: bodyTrim,
                    metadata: { source: "platform_broadcast", audience: aud },
                    icon: "bell",
                });
                summary.in_app.created += 1;
            } catch (err) {
                console.warn("broadcast in-app failed", row.id, err?.message || err);
            }
        }
    }

    return summary;
}
