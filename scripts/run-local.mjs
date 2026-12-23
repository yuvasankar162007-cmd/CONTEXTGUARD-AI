import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outFile = path.join(rootDir, 'dist-local', 'local-server.mjs');
const uiDist = path.join(rootDir, 'src', 'frontend', 'dist', 'index.html');

if (!fs.existsSync(uiDist)) {
  console.error('Frontend build missing at src/frontend/dist. Run "npm.cmd run build" first.');
  process.exit(1);
}

await build({
  entryPoints: [path.join(rootDir, 'src', 'dev', 'local-server.ts')],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: {
    js: `import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);`
  }
});

const child = spawn(process.execPath, [outFile], {
  cwd: rootDir,
  stdio: 'inherit',
  env: process.env
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
