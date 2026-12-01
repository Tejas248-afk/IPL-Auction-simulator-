import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/db.js';
import { AppError } from '../utils/errors.js';

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, username: user.username }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

export async function userFromToken(token) {
  const payload = jwt.verify(token, env.jwtSecret);
  const user = await prisma.user.findUnique({ where: { id: Number(payload.sub) }, select: { id: true, username: true, role: true } });
  if (!user) throw new AppError(401, 'Account no longer exists');
  return user;
}

export async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new AppError(401, 'Authentication required');
    req.user = await userFromToken(token);
    next();
  } catch (e) {
    next(e instanceof AppError ? e : new AppError(401, 'Invalid or expired session'));
  }
}

export function requireAdmin(req, _res, next) {
  if (req.user?.role !== 'ADMIN') return next(new AppError(403, 'Admin access required'));
  next();
}
