import { handleResponse } from "../util/handleresponse.js";
import { buildDataBackupService } from "../models/dataExport.js";

export const getDataBackup = async (req, res, next) => {
    try {
        const pack = await buildDataBackupService(req.user.tenant_id);
        handleResponse(res, 200, "Data backup.", pack);
    } catch (error) {
        next(error);
    }
};