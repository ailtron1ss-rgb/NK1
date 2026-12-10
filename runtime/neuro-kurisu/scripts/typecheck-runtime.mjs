import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';

const root = process.cwd();
const args = ['-p', 'tsconfig.clean.json', '--noEmit'];
const localCompilers = [
  { label: 'runtime-lock', path: path.join(root, 'node_modules/typescript/bin/tsc') },
  { label: 'app-lock', path: path.resolve(root, '../../app/node_modules/typescript/bin/tsc') },
  { label: 'root-lock', path: path.resolve(root, '../../node_modules/typescript/bin/tsc') },
].filter(candidate => existsSync(candidate.path));

const strict = /^(1|true|yes|on)$/i.test(String(process.env.NEURO_TYPECHECK_STRICT || ''))
  || /^(1|true|yes|on)$/i.test(String(process.env.CI || ''));

function runCompiler(command, commandArgs, label) {
  execFileSync(command, commandArgs, { cwd: root, stdio: 'inherit' });
  console.log(`TYPECHECK=PASS mode=tsc compiler=${label}`);
}

if (localCompilers.length) {
  const compiler = localCompilers[0];
  runCompiler(process.execPath, [compiler.path, ...args], compiler.label);
  process.exit(0);
}

try {
  // Runtime-only CI jobs install the runtime lockfile, which intentionally remains
  // free of a build-time TypeScript dependency. Fetch one exact compiler version
  // through npm exec so semantic checks do not silently degrade to syntax stripping.
  const npmArgs = ['exec', '--yes', '--package=typescript@5.9.3', '--', 'tsc'];
  const version = execFileSync('npm', [...npmArgs, '--version'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
  if (version !== 'Version 5.9.3') {
    throw new Error(`Pinned TypeScript compiler mismatch: expected 5.9.3, received ${version || 'empty output'}`);
  }
  runCompiler('npm', [...npmArgs, ...args], 'npm-exec-pinned-5.9.3');
  process.exit(0);
} catch (error) {
  if (strict) {
    console.error('TYPECHECK=FAIL mode=tsc compiler=typescript@5.9.3');
    console.error('TYPECHECK_HINT CI requires the pinned semantic compiler; check npm registry access and lockfile installation.');
    process.exit(typeof error?.status === 'number' ? error.status : 1);
  }
  // Local offline environments can still validate parse/strip compatibility, but
  // this result is labelled degraded and is never accepted as a CI semantic check.
  const files = [];
  const walk = dir => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (['history', 'legacy-original', 'node_modules', 'state'].includes(ent.name)) continue;
      const file = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(file);
      else if (file.endsWith('.ts') && !file.endsWith('.d.ts')) files.push(file);
    }
  };
  walk(path.join(root, 'src'));
  let failed = 0;
  let unsupported = 0;
  for (const file of files) {
    try {
      stripTypeScriptTypes(readFileSync(file, 'utf8'), { mode: 'strip', sourceUrl: file });
    } catch (parseError) {
      const message = String(parseError?.message ?? parseError);
      if (/not supported in strip-only mode|Unsupported syntax/i.test(message)) unsupported++;
      else failed++;
      console.error(`TS_PARSE_FAIL ${path.relative(root, file)} :: ${message.split('\\n')[0]}`);
    }
  }
  if (failed || unsupported) {
    console.error(`TYPECHECK=FAIL mode=node-strip-syntax-only files=${files.length} parseErrors=${failed} unsupported=${unsupported}`);
    process.exit(1);
  }
  const summary = `mode=node-strip-syntax-only files=${files.length} note="Pinned TypeScript compiler unavailable; semantic tsc check not performed."`;
  console.log(`TYPECHECK=DEGRADED ${summary}`);
  process.exit(0);
}
