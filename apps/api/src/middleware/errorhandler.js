//Centralised error handling

const uploadErrorMessage = (err) => {
    const code = String(err?.code || err?.name || "");
    const msg = String(err?.message || "");
    if (code === "AccessControlListNotSupported" || /does not allow ACLs/i.test(msg)) {
        return "Image upload is misconfigured (S3 ACLs). Contact support.";
    }
    if (err?.name === "MulterError") {
        if (err.code === "LIMIT_FILE_SIZE") return "That image is too large. Use a smaller file.";
        if (err.code === "LIMIT_FILE_COUNT") return "Too many files in one upload.";
        return err.message || "Upload failed.";
    }
    if (/Only JPEG|HEIC|image/i.test(msg)) return msg;
    return null;
};

const errorHandling = (err, req, res, next) => {
    console.error(`[${req.method} ${req.originalUrl}]`, err?.stack || err);
    const uploadMsg = uploadErrorMessage(err);
    if (uploadMsg) {
        const status = err?.name === "MulterError" ? 400 : 502;
        return res.status(status).json({
            status,
            message: uploadMsg,
            ...(err.code ? { code: err.code } : {}),
        });
    }
    const status = err?.name === "MulterError" ? 400 : Number(err?.status || err?.statusCode);
    if (status >= 400 && status < 500) {
        return res.status(status).json({
            status,
            message: err.message || "Request failed.",
            ...(err.code ? { code: err.code } : {}),
        });
    }
    res.status(500).json({
        status: 500,
        message: "Something failed.",
    })
}

export default errorHandling;
