import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const ALLOWED_KEYS = [
  'ALLOWED_EMAIL_DOMAINS',
  'INITIAL_ADMIN_EMAILS',
  'INITIAL_SUPER_ADMIN_EMAILS',
  'APP_SESSION_SECRET',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'GEMINI_API_KEY',
  'GEMINI_OCR_MODEL',
  'NEXT_PUBLIC_VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
];

const envLocalPath = path.join(process.cwd(), '.env.local');
const envMap = new Map();

if (fs.existsSync(envLocalPath)) {
  const lines = fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (val) {
      envMap.set(key, val);
    }
  }
}

// Fallback for GEMINI_API_KEY / GEMINI_OCR_MODEL from process.env if not explicitly set in .env.local
if (!envMap.has('GEMINI_API_KEY') && process.env.GEMINI_API_KEY) {
  envMap.set('GEMINI_API_KEY', process.env.GEMINI_API_KEY.trim());
}
if (!envMap.has('GEMINI_OCR_MODEL')) {
  envMap.set(
    'GEMINI_OCR_MODEL',
    (process.env.GEMINI_OCR_MODEL || 'gemini-3.5-flash-lite').trim()
  );
}

const isWin = process.platform === 'win32';
const results = [];

for (const key of ALLOWED_KEYS) {
  let value = envMap.get(key);
  if (!value) {
    results.push({ key, status: 'SKIPPED_EMPTY' });
    continue;
  }

  if (key === 'NEXT_PUBLIC_SUPABASE_URL') {
    try {
      value = new URL(value).origin;
    } catch {
      // keep raw if malformed
    }
  }

  const res = spawnSync(
    isWin ? 'npx.cmd' : 'npx',
    ['vercel', 'env', 'add', key, 'production', '--force'],
    {
      input: value,
      encoding: 'utf8',
      shell: isWin,
      stdio: ['pipe', 'pipe', 'pipe'],
    }
  );

  if (res.status === 0) {
    results.push({ key, status: 'SYNCED' });
  } else {
    results.push({
      key,
      status: 'FAILED',
      code: res.status,
      error: (res.stderr || res.stdout || '').slice(0, 160).trim(),
    });
  }
}

console.log(JSON.stringify({ results }, null, 2));
const anyFailed = results.some((r) => r.status === 'FAILED');
if (anyFailed) {
  process.exit(1);
}
