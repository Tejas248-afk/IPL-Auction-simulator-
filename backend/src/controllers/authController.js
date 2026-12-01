import bcrypt from 'bcryptjs';
import { prisma } from '../config/db.js';
import { signToken } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';

const publicUser = (u) => ({ id: u.id, username: u.username, role: u.role });

export async function register(req, res) {
  const { username, password } = req.body;
  const exists = await prisma.user.findUnique({ where: { username } });
  if (exists) throw new AppError(409, 'That username is already taken');
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({ data: { username, passwordHash } });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}

export async function login(req, res) {
  const { username, password } = req.body;
  const user = await prisma.user.findUnique({ where: { username } });
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) throw new AppError(401, 'Invalid username or password');
  res.json({ token: signToken(user), user: publicUser(user) });
}

export async function me(req, res) { res.json({ user: req.user }); }
