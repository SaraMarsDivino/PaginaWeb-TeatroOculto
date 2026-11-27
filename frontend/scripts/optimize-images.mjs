// Optimiza las imágenes de public/images ANTES de hacer commit.
//
//   npm run optimize-images
//
// Qué hace con cada .jpg/.jpeg/.png:
//   1. Si mide más de MAX_SIDE px por lado, la achica (sin deformar).
//   2. La recomprime en su mismo formato, solo si el resultado pesa menos.
//   3. Genera al lado una copia WebP con el nombre "archivo.ext.webp".
//      nginx la entrega sola a los navegadores que aceptan WebP
//      (ver nginx/teatro.conf: try_files $uri$webp_suffix $uri).
//
// Es seguro correrlo varias veces: lo que ya está optimizado se salta.
// Las rutas en el código no cambian.

import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/images');
const MAX_SIDE = 1920;
const MIN_BYTES = 150 * 1024; // archivos más chicos (íconos, favicons) se dejan tal cual
const JPEG_QUALITY = 82;
const WEBP_QUALITY = 80;

const kb = (b) => `${Math.round(b / 1024)} KB`;

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

let before = 0;
let after = 0;
let webpCount = 0;

for await (const file of walk(ROOT)) {
  const ext = path.extname(file).toLowerCase();
  if (!['.jpg', '.jpeg', '.png'].includes(ext)) continue;

  const rel = path.relative(ROOT, file);
  const original = await stat(file);
  if (original.size < MIN_BYTES) continue;

  before += original.size;
  const input = sharp(await readFile(file), { failOn: 'none' }).rotate();
  const meta = await input.metadata();
  const tooBig = Math.max(meta.width ?? 0, meta.height ?? 0) > MAX_SIDE;
  const resized = () =>
    input.clone().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true });

  // 1-2. Versión original redimensionada / recomprimida
  const encoded =
    ext === '.png'
      ? await resized().png({ compressionLevel: 9, effort: 10 }).toBuffer()
      : await resized().jpeg({ quality: JPEG_QUALITY, mozjpeg: true }).toBuffer();

  let finalSize = original.size;
  // Se reescribe si hubo que achicarla o si ahorra al menos 10 %
  if (tooBig || encoded.length < original.size * 0.9) {
    await writeFile(file, encoded);
    finalSize = encoded.length;
    console.log(`✔ ${rel}: ${kb(original.size)} → ${kb(finalSize)}`);
  }
  after += finalSize;

  // 3. Copia WebP (archivo.jpg.webp)
  const webpPath = `${file}.webp`;
  const webpStat = await stat(webpPath).catch(() => null);
  if (!webpStat || webpStat.mtimeMs < (await stat(file)).mtimeMs) {
    const webp = await resized().webp({ quality: WEBP_QUALITY }).toBuffer();
    if (webp.length >= finalSize) continue; // el WebP no ahorra nada: se sirve el original
    await writeFile(webpPath, webp);
    webpCount++;
    console.log(`  + ${rel}.webp (${kb(webp.length)})`);
  }
}

console.log(`\nOriginales: ${kb(before)} → ${kb(after)}. WebP nuevos: ${webpCount}.`);
