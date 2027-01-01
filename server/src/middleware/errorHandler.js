export function notFound(req, _res, next) { next(Object.assign(new Error(`Route ${req.method} ${req.path} was not found.`), { code: 'NOT_FOUND', status: 404 })); }
export function errorHandler(err, _req, res, _next) {
  if (err.name === 'ZodError') return res.status(422).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Please review the highlighted fields.', details: err.flatten() } });
  if (err.code === 11000) return res.status(409).json({ success: false, error: { code: 'DUPLICATE_RESOURCE', message: 'An account with that email or phone number already exists.' } });
  console.error(err);
  res.status(err.status || 500).json({ success: false, error: { code: err.code || 'INTERNAL_ERROR', message: err.status ? err.message : 'Something went wrong. Please try again.' } });
}
