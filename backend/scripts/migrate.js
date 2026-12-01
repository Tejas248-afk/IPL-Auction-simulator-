// Applies prisma/migrations/*/migration.sql in order using better-sqlite3.
// Writes to the standard `_prisma_migrations` table so it stays compatible with `npx prisma migrate deploy`.
// Works fully offline (no Prisma schema-engine download needed).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import { env } from '../src/config/env.js';

const migrationsDir = path.join(env.backendRoot, 'prisma', 'migrations');
fs.mkdirSync(path.dirname(env.dbFile), { recursive: true });
const db = new Database(env.dbFile);
// Foreign keys stay OFF while migrating: table rebuilds (DROP + RENAME) must not cascade-delete child rows.
// PRAGMA foreign_keys is ignored inside a transaction, so it has to be set here, before any transaction starts.
db.pragma('foreign_keys = OFF');
db.exec(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" TEXT PRIMARY KEY NOT NULL, "checksum" TEXT NOT NULL, "finished_at" DATETIME,
  "migration_name" TEXT NOT NULL, "logs" TEXT, "rolled_back_at" DATETIME,
  "started_at" DATETIME NOT NULL DEFAULT current_timestamp, "applied_steps_count" INTEGER UNSIGNED NOT NULL DEFAULT 0)`);

const applied = new Set(db.prepare('SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL').all().map((r) => r.migration_name));
const dirs = fs.readdirSync(migrationsDir).filter((d) => fs.statSync(path.join(migrationsDir, d)).isDirectory()).sort();
let count = 0;
for (const dir of dirs) {
  if (applied.has(dir)) continue;
  const sql = fs.readFileSync(path.join(migrationsDir, dir, 'migration.sql'), 'utf8');
  const checksum = crypto.createHash('sha256').update(sql).digest('hex');
  const id = crypto.randomUUID();
  db.transaction(() => {
    db.exec(sql);
    const broken = db.pragma('foreign_key_check');
    if (broken.length) throw new Error(`Migration ${dir} left ${broken.length} broken foreign key(s); rolled back.`);
    db.prepare(`INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, applied_steps_count, started_at)
      VALUES (?, ?, ?, ?, 1, ?)`).run(id, checksum, new Date().toISOString(), dir, new Date().toISOString());
  })();
  console.log(`Applied migration ${dir}`);
  count++;
}
db.pragma('foreign_keys = ON');
console.log(count ? `${count} migration(s) applied to ${env.dbFile}` : `Database is up to date (${env.dbFile})`);
db.close();
