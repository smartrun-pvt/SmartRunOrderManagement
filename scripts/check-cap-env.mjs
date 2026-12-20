import { loadEnv } from 'vite';

const env = loadEnv('production', process.cwd(), '');

// Match the exact public allowlist used in vite.config.ts.
// Never reference or print secret/service-role variables.
const supabaseUrl = (
  env.VITE_SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  env.SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  ''
).trim();

const supabaseAnonKey = (
  env.VITE_SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();

const missing = [];
if (!supabaseUrl) missing.push('VITE_SUPABASE_URL');
if (!supabaseAnonKey) missing.push('VITE_SUPABASE_ANON_KEY');

if (missing.length > 0) {
  console.error(
    `\n[cap:sync] Aborted: missing required Supabase config for the Android bundle:\n` +
      missing.map((name) => `  - ${name}`).join('\n') +
      `\n\nUnlike Vercel, local Android builds do not automatically receive hosting env vars.\n` +
      `To fix:\n` +
      `  1. Copy .env.example to .env.local in the project root (or run: vercel env pull .env.local)\n` +
      `  2. Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY\n` +
      `  3. Re-run: npm run cap:sync\n`
  );
  process.exit(1);
}

try {
  const parsed = new URL(supabaseUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Invalid protocol');
  }
} catch {
  console.error(
    `\n[cap:sync] Aborted: VITE_SUPABASE_URL must be a valid http(s) URL.\n`
  );
  process.exit(1);
}

const mapsKey = (
  env.VITE_GOOGLE_MAPS_API_KEY ||
  process.env.VITE_GOOGLE_MAPS_API_KEY ||
  ''
).trim();

if (!mapsKey) {
  console.warn(
    `[cap:sync] Note: VITE_GOOGLE_MAPS_API_KEY is not set; live map tracking will be disabled in the Android build.`
  );
}

console.log('[cap:sync] Supabase environment configuration verified.');
