import { createHash } from 'node:crypto';
import { rolldown } from 'rolldown';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
const bundle = await rolldown({ input: 'src/main.js' });
try {
  // A classic self-contained script also runs from WKWebView's local file URL.
  await bundle.write({ file: 'dist/game.js', format: 'iife', minify: true, comments: { legal: true } });
} finally {
  await bundle.close();
}
const assets = ['index.html', 'style.css', 'manifest.webmanifest'];
for (const file of assets) {
  await copyFile(file, 'dist/' + file);
}
await copyFile('node_modules/three/LICENSE', 'dist/THREE-LICENSE.txt');
await copyFile('../Seedlings/Assets.xcassets/AppIcon.appiconset/icon-1024.png', 'dist/icon.png');
const worker = await readFile('sw.js', 'utf8');
const hash = createHash('sha256').update(worker);
for (const asset of [...assets, 'game.js', 'icon.png']) hash.update(await readFile('dist/' + asset));
await writeFile('dist/sw.js', worker.replace('__BUILD_HASH__', hash.digest('hex').slice(0, 16)));
