import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist');
for (const file of ['manifest.json', 'options.html', 'options.css', 'page.css', 'icon-16.png', 'icon-32.png', 'icon-48.png', 'icon-128.png']) await copyFile(`static/${file}`, `dist/${file}`);
await build({
  entryPoints: ['src/content.ts', 'src/background.ts', 'src/options.ts'],
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'chrome120',
});
