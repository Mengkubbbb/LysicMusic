// Copies the single-thread FFmpeg.wasm core into public/ffmpeg so the optional
// fallback exporter works offline and without a CDN.
import { cp, mkdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [
  join(root, 'node_modules/@ffmpeg/core/dist/esm'),
  join(root, 'node_modules/@ffmpeg/core/dist/umd')
];
const targetDir = join(root, 'public/ffmpeg');
const files = ['ffmpeg-core.js', 'ffmpeg-core.wasm'];

let source = null;
for (const dir of candidates) {
  try {
    await stat(join(dir, 'ffmpeg-core.js'));
    await stat(join(dir, 'ffmpeg-core.wasm'));
    source = dir;
    break;
  } catch {
    // try next location
  }
}

if (!source) {
  console.warn('[copy-ffmpeg] FFmpeg core not found - the fallback exporter will need it. Run npm install first.');
  process.exit(0);
}

await mkdir(targetDir, { recursive: true });
for (const file of files) {
  await cp(join(source, file), join(targetDir, file));
}
const size = (await stat(join(targetDir, 'ffmpeg-core.wasm'))).size;
console.log(`[copy-ffmpeg] copied core from ${source} (${(size / 1024 / 1024).toFixed(1)} MB wasm)`);
