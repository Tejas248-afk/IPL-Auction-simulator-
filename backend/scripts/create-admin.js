// Creates or updates the admin account from ADMIN_USERNAME / ADMIN_PASSWORD (env) or CLI args:
//   npm run create-admin -- <username> <password>
import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/db.js';

const username = process.argv[2] || process.env.ADMIN_USERNAME;
const password = process.argv[3] || process.env.ADMIN_PASSWORD;
if (!username || !password) {
  console.error('Provide ADMIN_USERNAME and ADMIN_PASSWORD in .env, or run: npm run create-admin -- <username> <password>');
  process.exit(1);
}
if (password.length < 8) { console.error('Admin password must be at least 8 characters.'); process.exit(1); }
const passwordHash = await bcrypt.hash(password, 12);
const user = await prisma.user.upsert({
  where: { username },
  update: { passwordHash, role: 'ADMIN' },
  create: { username, passwordHash, role: 'ADMIN' },
});
await prisma.admin.upsert({ where: { userId: user.id }, update: {}, create: { userId: user.id } });
console.log(`Admin account ready: ${username}`);
await prisma.$disconnect();
