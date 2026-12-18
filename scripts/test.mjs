// Runs the logic tests in several time zones, including ones with clock changes.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
const files = readdirSync('tests').filter((f) => f.endsWith('.test.ts'));
await build({ entryPoints: files.map((f) => `tests/${f}`), bundle: true, platform: 'node', format: 'esm', outdir: '.cache/tests', outExtension: { '.js': '.mjs' }, logLevel: 'error' });
let bad = 0;
for (const TZ of ['Asia/Kolkata', 'America/New_York', 'Pacific/Auckland', 'UTC']) {
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=dot', ...files.map((f) => `.cache/tests/${f.replace('.ts', '.mjs')}`)], { env: { ...process.env, TZ }, encoding: 'utf8' });
  console.log(`${TZ}: ${r.status === 0 ? 'passed' : 'FAILED'}`); if (r.status) { bad = 1; console.log(r.stdout, r.stderr); }
}
process.exit(bad);
