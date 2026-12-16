import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

export const IS_CLOUDFLARE_WORKER =
  typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== 'undefined';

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

const SANITIZED_ENV_KEYS = [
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
  'FIREBASE_PRIVATE_KEY',
  'ZUGGI_ADMIN_PASSCODE',
  'TRACKING_TOKEN_SECRET',
  'GEMINI_API_KEY',
  'GOOGLE_MAPS_API_KEY'
] as const;

/**
 * Sanitizes literal surrounding quotes and accidental formatting from runtime `process.env`
 * variables and applies safe VITE_* fallbacks for Supabase configuration.
 * Safe to invoke both at Node.js startup and after syncing Cloudflare Worker `env` bindings.
 */
export function sanitizeProcessEnvVars(): void {
  if (typeof process === 'undefined' || !process.env) return;

  for (const key of SANITIZED_ENV_KEYS) {
    if (typeof process.env[key] === 'string') {
      process.env[key] =
        key === 'SUPABASE_URL' || key === 'VITE_SUPABASE_URL'
          ? normalizeCandidateSupabaseUrl(process.env[key])
          : stripSurroundingQuotes(process.env[key]!);
    }
  }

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
}

function loadEnvFileIntoEmptyVars(filePath: string): void {
  if (IS_CLOUDFLARE_WORKER) return;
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

// Run initial sanitization in all runtimes
sanitizeProcessEnvVars();

// Load .env.local and .env from disk ONLY in Node.js (skip in Cloudflare Workers)
if (!IS_CLOUDFLARE_WORKER) {
  try {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const projectRoot = path.resolve(__dirname, '..');
    loadEnvFileIntoEmptyVars(path.join(projectRoot, '.env.local'));
    loadEnvFileIntoEmptyVars(path.join(projectRoot, '.env'));
    sanitizeProcessEnvVars();
  } catch {
    // Non-fatal fallback when import.meta.url is not a filesystem path
  }
}
