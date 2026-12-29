import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist');
await copyFile('static/manifest.json', 'dist/manifest.json');
await build({
  entryPoints: ['src/content.ts', 'src/background.ts'],
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'chrome120',
});
