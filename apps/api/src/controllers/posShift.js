import { handleResponse } from "../util/handleresponse.js";
import {
    closePosShiftService,
    getCurrentPosShiftService,
    getPosShiftZReportService,
    listPosShiftsService,
    openPosShiftService,
} from "../models/posShift.js";

export const listPosShifts = async (req, res, next) => {
    try {
        const rows = await listPosShiftsService(req.user.tenant_id, req.query);
        handleResponse(res, 200, "POS shifts.", rows);
    } catch (error) {
        next(error);
    }
};

export const getCurrentPosShift = async (req, res, next) => {
    try {
        const shift = await getCurrentPosShiftService(req.user.tenant_id, req.query);
        handleResponse(res, 200, "Current POS shift.", shift);
    } catch (error) {
        next(error);
    }
};

export const openPosShift = async (req, res, next) => {
    try {
        const shift = await openPosShiftService(req.user, req.body || {});
        handleResponse(res, 201, "Shift opened.", shift);
    } catch (error) {
        next(error);
    }
};

export const closePosShift = async (req, res, next) => {
    try {
        const report = await closePosShiftService(req.user, req.params.id, req.body || {});
        handleResponse(res, 200, "Shift closed.", report);
    } catch (error) {
        next(error);
    }
};

export const getPosShiftZReport = async (req, res, next) => {
    try {
        const report = await getPosShiftZReportService(req.user.tenant_id, req.params.id);
        handleResponse(res, 200, "Z-report.", report);
    } catch (error) {
        next(error);
    }
};
