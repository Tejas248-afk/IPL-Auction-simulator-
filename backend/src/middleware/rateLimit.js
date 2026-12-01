import rateLimit from 'express-rate-limit';

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === 'test' ? 1000 : 30,
  standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in a few minutes.' },
});

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000, limit: process.env.NODE_ENV === 'test' ? 100000 : 600,
  standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many requests. Slow down a little.' },
});
