import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

const logoPath = path.join(rootDir, 'src', 'assets', 'logo.png');
const outputSvgPath = path.join(rootDir, 'public', 'icon.svg');

if (!fs.existsSync(logoPath)) {
  console.error(`❌ Logo introuvable: ${logoPath}`);
  process.exit(1);
}

const logo = sharp(logoPath).ensureAlpha();
const { data, info } = await logo.raw().toBuffer({ resolveWithObject: true });

const { width, height, channels } = info;
const out = Buffer.from(data);

for (let i = 0; i < out.length; i += channels) {
  const r = out[i];
  const g = out[i + 1];
  const b = out[i + 2];
  const avg = (r + g + b) / 3;

  if (avg >= 250) {
    out[i + 3] = 0;
  } else if (avg >= 235) {
    const alpha = Math.max(0, Math.min(255, Math.round(((250 - avg) / 15) * 255)));
    out[i + 3] = alpha;
  }
}

const transparentPng = await sharp(out, { raw: { width, height, channels } })
  .png()
  .toBuffer();

const base64 = transparentPng.toString('base64');
const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="INWOOF icone">',
  `  <image href="data:image/png;base64,${base64}" x="0" y="0" width="512" height="512" preserveAspectRatio="xMidYMid meet" />`,
  '</svg>',
  '',
].join('\n');

fs.mkdirSync(path.dirname(outputSvgPath), { recursive: true });
fs.writeFileSync(outputSvgPath, svg);
console.log(`✅ icon.svg généré: ${outputSvgPath}`);
