import { spawnSync } from 'node:child_process';
const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key || url.includes('PROJECT') || key.includes('REPLACE')) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY'); process.exit(1);
}
try { if (new URL(url).protocol !== 'https:') throw new Error(); } catch { console.error('Invalid Supabase HTTPS URL'); process.exit(1); }
if (!key.startsWith('sb_publishable_') && !key.startsWith('eyJ')) { console.error('Use a publishable or legacy anon key, never a secret key.'); process.exit(1); }
if (key.startsWith('eyJ')) {
  try { const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')); if (payload.role !== 'anon') throw new Error(); } catch { console.error('Only legacy anon JWTs are allowed in the browser.'); process.exit(1); }
}
const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { stdio: 'inherit', env: { ...process.env, PAGES_BASE: '/' }, shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
