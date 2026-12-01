import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export function notFound(req, _res, next) { next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`)); }

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err?.code === 'P2002') return res.status(409).json({ error: 'A record with this value already exists' });
  if (err?.code === 'P2025') return res.status(404).json({ error: 'Record not found' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON body' });
  if (err?.name === 'MulterError') return res.status(400).json({ error: err.message });
  const status = err instanceof AppError ? err.status : 500;
  if (status >= 500) logger.error(err);
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : err.message, details: err.details });
}
