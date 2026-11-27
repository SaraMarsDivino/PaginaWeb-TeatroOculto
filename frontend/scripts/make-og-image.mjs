// Genera public/images/brand/og-image.jpg (1200×630): la imagen que aparece
// al compartir el link en WhatsApp, Facebook, Instagram, etc.
//
//   node scripts/make-og-image.mjs
//
// Foto de fondo + degradado oscuro a la derecha + logo blanco encima.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const IMG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/images');
const W = 1200;
const H = 630;

const photo = await sharp(path.join(IMG, 'carousel/ensayo 1.jpg'))
  .resize(W, H, { fit: 'cover', position: 'left' })
  .toBuffer();

// Degradado del color de fondo de la web (#060810) para que el logo se lea
const shade = Buffer.from(`
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="g" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0.25" stop-color="#060810" stop-opacity="0"/>
      <stop offset="0.62" stop-color="#060810" stop-opacity="0.85"/>
      <stop offset="1" stop-color="#060810" stop-opacity="0.95"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
</svg>`);

const logo = await sharp(path.join(IMG, 'brand/logo.png'))
  .trim()
  .resize({ width: 420, height: 330, fit: 'inside' })
  .toBuffer();
const { width: lw, height: lh } = await sharp(logo).metadata();

await sharp(photo)
  .composite([
    { input: shade },
    { input: logo, left: W - lw - 60, top: Math.round((H - lh) / 2) },
  ])
  .jpeg({ quality: 85, mozjpeg: true })
  .toFile(path.join(IMG, 'brand/og-image.jpg'));

console.log('✔ public/images/brand/og-image.jpg');
