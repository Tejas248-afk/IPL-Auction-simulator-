import { validationResult } from 'express-validator';
import { AppError } from '../utils/errors.js';

export function validate(req, _res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const errors = result.array().map((e) => ({ field: e.path, message: e.msg }));
    return next(new AppError(400, errors[0].message, errors));
  }
  next();
}

// Strip control characters / angle brackets from free text (React escapes output, this is defence in depth).
export function sanitizeText(value) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001F\u007F<>]/g, '').trim() : value;
}
