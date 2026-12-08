import { execSync } from 'child_process';
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const desktopAppDir = path.resolve(rootDir, 'desktop/app');

fs.mkdirSync(desktopAppDir, { recursive: true });

console.log('1/2 Building React frontend (dist/)...');
execSync('npm run build', { stdio: 'inherit', cwd: rootDir });

console.log('2/2 Bundling Express + FFmpeg backend (desktop/app/server.mjs)...');
await build({
  entryPoints: [path.resolve(rootDir, 'server.ts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  outfile: path.resolve(desktopAppDir, 'server.mjs'),
  external: ['vite'],
  banner: {
    js: `import { createRequire as __createRequire } from 'module'; const require = __createRequire(import.meta.url);`,
  },
});

console.log('Desktop bundle ready in desktop/app/server.mjs and dist/.');
