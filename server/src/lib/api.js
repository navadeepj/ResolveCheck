export const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
export const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });
