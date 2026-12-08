import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

function stripSurroundingQuotes(raw: string): string {
  return raw
    .replace(/[\r\n\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .trim();
}

function normalizeCandidateSupabaseUrl(raw: string | undefined): string {
  let cleaned = stripSurroundingQuotes(raw || '');
  if (!cleaned) return '';

  // Strip accidental "SUPABASE_URL=" prefix if pasted directly into a secret value
  if (/^supabase_url\s*=/i.test(cleaned)) {
    cleaned = stripSurroundingQuotes(cleaned.replace(/^supabase_url\s*=/i, ''));
  }

  // Auto-prepend https:// when a bare Supabase project host (e.g. abcxyz.supabase.co) is provided
  if (
    !/^https?:\/\//i.test(cleaned) &&
    /^[a-z0-9-]+(\.[a-z0-9-]+)*\.supabase\.(co|in|net)(\/.*)?$/i.test(cleaned)
  ) {
    cleaned = `https://${cleaned}`;
  }

  return cleaned;
}

function isUsableEnvValue(key: string, raw: string | undefined): boolean {
  const cleaned =
    key === 'SUPABASE_URL' ? normalizeCandidateSupabaseUrl(raw) : stripSurroundingQuotes(raw || '');
  if (!cleaned) return false;
  const lower = cleaned.toLowerCase();
  if (
    lower.includes('your-project-id') ||
    lower.includes('your_supabase') ||
    lower.includes('your_') ||
    lower.includes('changeme') ||
    lower === 'todo' ||
    lower === 'placeholder' ||
    lower === 'none' ||
    lower === 'null' ||
    lower === 'undefined'
  ) {
    return false;
  }
  if (key === 'SUPABASE_URL') {
    try {
      const parsed = new URL(cleaned);
      return parsed.protocol === 'https:' && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }
  return true;
}

// Sanitize literal surrounding quotes and accidental formatting from injected runtime env vars
for (const key of [
  'SUPABASE_URL',
  'VITE_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_ANON_KEY',
  'VITE_SUPABASE_ANON_KEY',
  'DIOTP_API_KEY',
  'HTTPSMS_API_KEY',
  'MY_JIO_PHONE_NUMBER',
  'CASHFREE_APP_ID',
  'CASHFREE_SECRET_KEY',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY'
]) {
  if (typeof process.env[key] === 'string') {
    process.env[key] =
      key === 'SUPABASE_URL' || key === 'VITE_SUPABASE_URL'
        ? normalizeCandidateSupabaseUrl(process.env[key])
        : stripSurroundingQuotes(process.env[key]!);
  }
}

function loadEnvFileIntoEmptyVars(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  try {
    const parsed = dotenv.parse(fs.readFileSync(filePath));
    for (const [key, value] of Object.entries(parsed)) {
      const cleanedFileVal =
        key === 'SUPABASE_URL' || key === 'VITE_SUPABASE_URL'
          ? normalizeCandidateSupabaseUrl(value)
          : stripSurroundingQuotes(value || '');
      if (!cleanedFileVal) continue;
      if (!isUsableEnvValue(key, process.env[key]) && isUsableEnvValue(key, cleanedFileVal)) {
        process.env[key] = cleanedFileVal;
      }
    }
  } catch {
    dotenv.config({ path: filePath });
  }
}

// Load .env.local first, then .env (imported at the very top of server.ts before other modules)
loadEnvFileIntoEmptyVars(path.join(projectRoot, '.env.local'));
loadEnvFileIntoEmptyVars(path.join(projectRoot, '.env'));

// Fallback to VITE_SUPABASE_URL if SUPABASE_URL is missing/malformed
if (!isUsableEnvValue('SUPABASE_URL', process.env.SUPABASE_URL)) {
  const viteCandidate = normalizeCandidateSupabaseUrl(process.env.VITE_SUPABASE_URL);
  if (isUsableEnvValue('SUPABASE_URL', viteCandidate)) {
    process.env.SUPABASE_URL = viteCandidate;
  }
}

// Fallback to VITE_SUPABASE_ANON_KEY if SUPABASE_ANON_KEY is missing/placeholder
if (!isUsableEnvValue('SUPABASE_ANON_KEY', process.env.SUPABASE_ANON_KEY)) {
  const viteAnonCandidate = stripSurroundingQuotes(process.env.VITE_SUPABASE_ANON_KEY || '');
  if (isUsableEnvValue('SUPABASE_ANON_KEY', viteAnonCandidate)) {
    process.env.SUPABASE_ANON_KEY = viteAnonCandidate;
  }
}
