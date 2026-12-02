import cron from "node-cron";
import { sendEmailService } from "../models/mail.js";
import { buildSubscriptionExpiryNudgeEmail } from "../services/accountEmails.js";
import {
    listSubscriptionsNeedingExpiryNudgeService,
    recordLifecycleMessageService,
} from "../models/tenantEngagement.js";

const CRON =
    process.env.SUBSCRIPTION_EXPIRY_NUDGE_CRON ||
    process.env.SUBSCRIPTION_EXPIRY_CRON ||
    "0 9 * * *"; // 09:00 daily
const WITHIN_DAYS = Number(process.env.SUBSCRIPTION_EXPIRY_NUDGE_DAYS || 3);

function planLabel(name) {
    return (
        { solo: "Solo", basic: "Starter", standard: "Business", premium: "Scale", free: "Free" }[
            String(name || "").toLowerCase()
        ] ||
        name ||
        "your plan"
    );
}

function endAtKey(endAt) {
    const d = new Date(endAt);
    if (Number.isNaN(d.getTime())) return String(endAt);
    return d.toISOString().slice(0, 10);
}

export const runSubscriptionExpiryNudge = async () => {
    if (process.env.SUBSCRIPTION_EXPIRY_NUDGE_ENABLED === "false") {
        console.log("[expiry-nudge] Disabled via SUBSCRIPTION_EXPIRY_NUDGE_ENABLED=false");
        return { considered: 0, sent: 0, skipped: 0 };
    }

    const rows = await listSubscriptionsNeedingExpiryNudgeService({
        withinDays: Number.isFinite(WITHIN_DAYS) && WITHIN_DAYS > 0 ? WITHIN_DAYS : 3,
    });

    let sent = 0;
    let skipped = 0;

    for (const row of rows) {
        const email = String(row.owner_email || "").trim();
        if (!email) {
            skipped += 1;
            continue;
        }
        const endAt = row.end_at;
        const daysLeft = (new Date(endAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000);
        const endsOn = new Date(endAt).toLocaleDateString("en-GB", {
            day: "numeric",
            month: "long",
            year: "numeric",
        });
        const referenceKey = `${row.subscription_id}:${endAtKey(endAt)}`;

        // Claim the send slot first so concurrent cron runs don't double-email.
        const claimed = await recordLifecycleMessageService({
            tenantId: row.tenant_id,
            messageType: "subscription_expiry_nudge",
            referenceKey,
            channel: "email",
            sentTo: email,
            meta: {
                subscription_id: row.subscription_id,
                end_at: endAt,
                days_left: daysLeft,
            },
        });
        if (!claimed) {
            skipped += 1;
            continue;
        }

        try {
            const content = buildSubscriptionExpiryNudgeEmail({
                firstName: row.owner_first_name,
                shopName: row.tenant_name,
                planLabel: planLabel(row.subscription_name),
                endsOn,
                daysLeft,
            });
            await sendEmailService({
                sender_name: "Shopynn",
                receipient: email,
                from: "billing",
                ...content,
            });
            sent += 1;
        } catch (error) {
            console.error(
                `[expiry-nudge] Failed for tenant ${row.tenant_id}:`,
                error?.message || error
            );
            skipped += 1;
        }
    }

    console.log(
        `[expiry-nudge] Considered ${rows.length}, sent ${sent}, skipped ${skipped}.`
    );
    return { considered: rows.length, sent, skipped };
};

export const startSubscriptionExpiryNudgeJob = () => {
    if (process.env.SUBSCRIPTION_EXPIRY_NUDGE_ENABLED === "false") {
        console.log("[expiry-nudge] Job not scheduled (disabled).");
        return;
    }

    cron.schedule(CRON, async () => {
        try {
            await runSubscriptionExpiryNudge();
        } catch (error) {
            console.error("[expiry-nudge] Failed:", error);
        }
    });

    console.log(`[expiry-nudge] Scheduled (${CRON}), within ${WITHIN_DAYS} day(s).`);
};
