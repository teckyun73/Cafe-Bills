import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import webpush from 'web-push';

const rootDir = process.cwd();
const examplePath = path.join(rootDir, '.env.example');
const envLocalPath = path.join(rootDir, '.env.local');

if (!fs.existsSync(envLocalPath)) {
  if (fs.existsSync(examplePath)) {
    fs.copyFileSync(examplePath, envLocalPath);
  } else {
    fs.writeFileSync(envLocalPath, '', 'utf-8');
  }
}

let content = fs.readFileSync(envLocalPath, 'utf-8');

function getEnvValue(raw, key) {
  const regex = new RegExp(`^${key}=(.*)$`, 'm');
  const match = raw.match(regex);
  return match ? match[1].trim() : '';
}

function setEnvValue(raw, key, value) {
  const regex = new RegExp(`^${key}=.*$`, 'm');
  if (regex.test(raw)) {
    return raw.replace(regex, `${key}=${value}`);
  }
  const sep = raw.endsWith('\n') || raw.length === 0 ? '' : '\n';
  return `${raw}${sep}${key}=${value}\n`;
}

// 1. APP_SESSION_SECRET 생성
const existingSecret = getEnvValue(content, 'APP_SESSION_SECRET');
let secretGenerated = false;
if (!existingSecret || existingSecret === 'change-this-to-a-long-random-secret-key') {
  const randomSecret = crypto.randomBytes(32).toString('hex');
  content = setEnvValue(content, 'APP_SESSION_SECRET', randomSecret);
  secretGenerated = true;
}

// 2. Web Push VAPID 키 생성
const existingVapidPub = getEnvValue(content, 'NEXT_PUBLIC_VAPID_PUBLIC_KEY');
const existingVapidPriv = getEnvValue(content, 'VAPID_PRIVATE_KEY');
let vapidGenerated = false;
let publicKey = existingVapidPub;

if (!existingVapidPub || !existingVapidPriv) {
  const keys = webpush.generateVAPIDKeys();
  content = setEnvValue(content, 'NEXT_PUBLIC_VAPID_PUBLIC_KEY', keys.publicKey);
  content = setEnvValue(content, 'VAPID_PRIVATE_KEY', keys.privateKey);
  publicKey = keys.publicKey;
  vapidGenerated = true;
}

fs.writeFileSync(envLocalPath, content, 'utf-8');

// 보안 규칙: 비밀 값(APP_SESSION_SECRET, VAPID_PRIVATE_KEY 등)은 출력하지 않음
console.log(
  JSON.stringify(
    {
      env_local_ready: true,
      app_session_secret: secretGenerated ? 'GENERATED' : 'ALREADY_SET',
      vapid_keys: vapidGenerated ? 'GENERATED' : 'ALREADY_SET',
      next_public_vapid_public_key: publicKey,
      supabase_configured:
        Boolean(getEnvValue(content, 'NEXT_PUBLIC_SUPABASE_URL')) &&
        Boolean(getEnvValue(content, 'SUPABASE_SERVICE_ROLE_KEY')),
      gemini_key_in_env_local: Boolean(getEnvValue(content, 'GEMINI_API_KEY')),
      gemini_key_in_process_env: Boolean(process.env.GEMINI_API_KEY),
    },
    null,
    2
  )
);
