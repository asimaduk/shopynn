import express from "express";
import auth from "../middleware/auth.js";
import { requirePermission } from "../middleware/requirePermission.js";
import {
    closePosShift,
    getCurrentPosShift,
    getPosShiftZReport,
    listPosShifts,
    openPosShift,
} from "../controllers/posShift.js";

const router = express.Router();

router.get("/", auth, requirePermission("pos_shifts.view"), listPosShifts);
router.get("/current", auth, requirePermission("pos_shifts.view"), getCurrentPosShift);
router.post("/open", auth, requirePermission("pos_shifts.open"), openPosShift);
router.post("/:id/close", auth, requirePermission("pos_shifts.close"), closePosShift);
router.get("/:id/z-report", auth, requirePermission("pos_shifts.view"), getPosShiftZReport);

export default router;
