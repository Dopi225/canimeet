import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

const logoPath = path.join(rootDir, 'src', 'assets', 'logo.png');
const outputPath = path.join(rootDir, 'src', 'assets', 'icon-oo.png');

if (!fs.existsSync(logoPath)) {
  console.error(`❌ Logo introuvable: ${logoPath}`);
  process.exit(1);
}

const logo = sharp(logoPath).ensureAlpha();
const { data, info } = await logo.raw().toBuffer({ resolveWithObject: true });

const { width, height, channels } = info;

const isOpaque = (() => {
  for (let i = 3; i < data.length; i += channels) {
    if (data[i] < 255) return false;
  }
  return true;
})();

const mask = new Uint8Array(width * height);
for (let y = 0; y < height; y += 1) {
  for (let x = 0; x < width; x += 1) {
    const idx = (y * width + x) * channels;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    let on = 0;
    if (!isOpaque) {
      on = a > 0 ? 1 : 0;
    } else {
      on = r < 245 || g < 245 || b < 245 ? 1 : 0;
    }
    mask[y * width + x] = on;
  }
}

const getBBox = () => {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (mask[y * width + x]) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX === -1) return null;
  return { minX, minY, maxX, maxY };
};

const bbox = getBBox();
if (!bbox) {
  console.error('❌ Impossible de détecter le contenu du logo.');
  process.exit(1);
}

const contentWidth = bbox.maxX - bbox.minX + 1;
const contentHeight = bbox.maxY - bbox.minY + 1;

const colSums = new Array(contentWidth).fill(0);
for (let x = 0; x < contentWidth; x += 1) {
  let sum = 0;
  for (let y = 0; y < contentHeight; y += 1) {
    const mx = bbox.minX + x;
    const my = bbox.minY + y;
    sum += mask[my * width + mx];
  }
  colSums[x] = sum;
}

const runs = [];
let start = null;
for (let x = 0; x < colSums.length; x += 1) {
  if (colSums[x] > 0 && start === null) {
    start = x;
  } else if (colSums[x] === 0 && start !== null) {
    runs.push([start, x - 1]);
    start = null;
  }
}
if (start !== null) runs.push([start, colSums.length - 1]);

let targetRuns = [];
if (runs.length >= 5) {
  targetRuns = runs.slice(3, 5);
} else if (runs.length >= 2) {
  const mid = Math.floor(runs.length / 2);
  targetRuns = runs.slice(Math.max(0, mid - 1), Math.min(runs.length, mid + 1));
} else {
  targetRuns = [[Math.floor(contentWidth * 0.3), Math.floor(contentWidth * 0.7)]];
}

let x0 = Math.min(...targetRuns.map((r) => r[0]));
let x1 = Math.max(...targetRuns.map((r) => r[1]));

const pad = Math.floor(contentWidth * 0.06);
x0 = Math.max(0, x0 - pad);
x1 = Math.min(contentWidth - 1, x1 + pad);

const padY = Math.floor(contentHeight * 0.06);
const y0 = Math.max(0, 0 - padY);
const y1 = Math.min(contentHeight - 1, contentHeight - 1 + padY);

const cropLeft = bbox.minX + x0;
const cropTop = bbox.minY + y0;
const cropWidth = x1 - x0 + 1;
const cropHeight = y1 - y0 + 1;

const size = Math.max(cropWidth, cropHeight);
const leftPad = Math.floor((size - cropWidth) / 2);
const topPad = Math.floor((size - cropHeight) / 2);

const region = await sharp(logoPath)
  .extract({ left: cropLeft, top: cropTop, width: cropWidth, height: cropHeight })
  .extend({
    top: topPad,
    bottom: size - cropHeight - topPad,
    left: leftPad,
    right: size - cropWidth - leftPad,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .resize(1024, 1024, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, region);
console.log(`✅ Icône OO générée: ${outputPath}`);
