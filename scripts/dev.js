// Starts backend (port 4000) and frontend (port 5173) together. Ctrl+C stops both.
import { spawn } from 'node:child_process';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (name, args) => {
  const p = spawn(npm, args, { stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  const pipe = (s) => s.on('data', (d) => process.stdout.write(d.toString().split('\n').filter(Boolean).map((l) => `[${name}] ${l}`).join('\n') + '\n'));
  pipe(p.stdout); pipe(p.stderr);
  p.on('exit', (code) => { console.log(`[${name}] exited with code ${code}`); process.exit(code ?? 0); });
  return p;
};
const procs = [run('backend', ['run', 'dev', '--prefix', 'backend']), run('frontend', ['run', 'dev', '--prefix', 'frontend'])];
const stop = () => { procs.forEach((p) => p.kill()); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
