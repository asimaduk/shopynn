import cron from "node-cron";
import { reconcilePendingVasTransactionsService } from "../models/vas.js";

const ENABLED = String(process.env.VAS_PENDING_RECONCILE_ENABLED || "true").toLowerCase() !== "false";
const CRON = process.env.VAS_PENDING_RECONCILE_CRON || "*/2 * * * *";
const MIN_AGE = Number(process.env.VAS_PENDING_RECONCILE_MIN_AGE_MINUTES || 5);
const LIMIT = Number(process.env.VAS_PENDING_RECONCILE_LIMIT || 50);

export function startVasPendingReconcileJob() {
    if (!ENABLED) {
        console.log("[vas-reconcile] disabled");
        return;
    }
    if (!cron.validate(CRON)) {
        console.warn(`[vas-reconcile] invalid cron "${CRON}", not started`);
        return;
    }
    cron.schedule(CRON, async () => {
        try {
            const results = await reconcilePendingVasTransactionsService({
                minAgeMinutes: MIN_AGE,
                limit: LIMIT,
            });
            if (results.length) {
                console.log(`[vas-reconcile] checked ${results.length} pending VAS txns`);
            }
        } catch (err) {
            console.error("[vas-reconcile] failed:", err?.message || err);
        }
    });
    console.log(`[vas-reconcile] scheduled (${CRON}, minAge=${MIN_AGE}m)`);
}
