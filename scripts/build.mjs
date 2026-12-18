// node scripts/build.mjs [--serve]   Builds the app into dist/. Reads SUPABASE_URL and SUPABASE_ANON_KEY from the environment or .env.
import { build, context } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split('\n')) { const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
// The project in supabase/config.json is used unless both variables are set. Its key is public by design; row level security guards the data.
const cfg = JSON.parse(readFileSync('supabase/config.json', 'utf8')), own = process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY;
const url = own ? process.env.SUPABASE_URL : cfg.url, key = own ? process.env.SUPABASE_ANON_KEY : cfg.publishableKey, serve = process.argv.includes('--serve');
let role = ''; try { role = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString()).role; } catch { /* not a JWT */ }
if (role === 'service_role' || key.startsWith('sb_secret_')) { console.error('SUPABASE_ANON_KEY holds a secret key. Use the anon or publishable key: it ends up inside the app.'); process.exit(1); }
rmSync('dist', { recursive: true, force: true }); mkdirSync('dist'); cpSync('public', 'dist', { recursive: true }); cpSync('index.html', 'dist/index.html');
const opts = { entryPoints: { app: 'src/main.tsx' }, bundle: true, outdir: 'dist', minify: !serve, sourcemap: serve, target: ['chrome87', 'safari15'], jsx: 'automatic', external: ['*.woff'], loader: { '.woff': 'file' }, define: { __MODELS__: JSON.stringify(createHash('sha256').update(readFileSync('src/world/models.ts')).update(readFileSync('src/world/geo.ts')).digest('hex').slice(0, 12)), 'process.env.NODE_ENV': serve ? '"development"' : '"production"', __SUPABASE_URL__: JSON.stringify(url.replace(/\/+$/, '')), __SUPABASE_KEY__: JSON.stringify(key) }, logLevel: 'info' };
if (serve) { const c = await context(opts); await c.watch(); const s = await c.serve({ servedir: 'dist', port: 5173 }); console.log(`http://localhost:${s.port}`); }
else { await build(opts); const h = createHash('sha256').update(readFileSync('dist/app.js')).update(readFileSync('dist/app.css')).digest('hex').slice(0, 10); writeFileSync('dist/sw.js', readFileSync('dist/sw.js', 'utf8').replace('__BUILD__', h)); }
