// Builds public/og.png (1200 × 630 social sharing image) from brand/logo.svg,
// or from a text wordmark until the logo arrives. Called by prebuild.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

export async function buildOgImage(root = process.cwd()) {
  const logoFile = path.join(root, 'brand', 'logo.svg');
  const tokens = fs.readFileSync(path.join(root, 'brand', 'tokens.css'), 'utf8');
  const ink = tokens.match(/--color-ink:\s*(#[0-9a-f]{3,8})/i)?.[1] ?? '#1b1c1a';
  const bg = tokens.match(/--color-surface:\s*(#[0-9a-f]{3,8})/i)?.[1] ?? '#ffffff';
  const W = 1200, H = 630;
  let layers = [];
  if (fs.existsSync(logoFile)) {
    const logo = await sharp(fs.readFileSync(logoFile), { density: 600 }).resize({ width: 760, height: 300, fit: 'inside' }).png().toBuffer();
    const meta = await sharp(logo).metadata();
    layers.push({ input: logo, left: Math.round((W - meta.width) / 2), top: Math.round((H - meta.height) / 2) });
  } else {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="72" font-weight="700" letter-spacing="6" fill="${ink}">ARBORVIEW CAPITAL</text></svg>`;
    layers.push({ input: Buffer.from(svg), left: 0, top: 0 });
  }
  await sharp({ create: { width: W, height: H, channels: 3, background: bg } })
    .composite(layers)
    .png()
    .toFile(path.join(root, 'public', 'og.png'));
}
