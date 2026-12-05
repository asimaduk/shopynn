export const handleResponse = (res, status, message, data = {}) => {
    // Authenticated JSON APIs must not be heuristic-cached (Chrome especially).
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.status(status).json({
        status,
        message,
        data
    });
}