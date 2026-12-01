import { Router } from 'express';
import { body } from 'express-validator';
import { asyncHandler } from '../utils/errors.js';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import * as c from '../controllers/authController.js';

const r = Router();
const username = body('username').isString().trim().isLength({ min: 3, max: 24 }).withMessage('Username must be 3–24 characters')
  .matches(/^[a-zA-Z0-9_.]+$/).withMessage('Username may contain letters, numbers, underscore and dot only');

r.post('/register', authLimiter, username,
  body('password').isString().isLength({ min: 8, max: 128 }).withMessage('Password must be at least 8 characters'),
  body('confirmPassword').custom((v, { req }) => v === req.body.password).withMessage('Passwords do not match'),
  validate, asyncHandler(c.register));
r.post('/login', authLimiter, body('username').isString().trim().notEmpty().withMessage('Username is required'),
  body('password').isString().notEmpty().withMessage('Password is required'), validate, asyncHandler(c.login));
r.get('/me', requireAuth, asyncHandler(c.me));
export default r;
