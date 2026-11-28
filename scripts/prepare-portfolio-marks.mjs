// Presentation-only SVG masks. Original artwork is retained unchanged.
// Raster sources stay raster: SVG viewports clip secondary copy without tracing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'content/logos/companies');
const image = (file, mime, width, height) => `<image id="source" width="${width}" height="${height}" href="data:${mime};base64,${fs.readFileSync(file).toString('base64')}"/>`;
const write = (slug, viewBox, defs, body) => {
  const [, , width, height] = viewBox.split(' ');
  fs.writeFileSync(path.join(dir, `${slug}-mark.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}"><defs>${defs}</defs>${body}</svg>\n`);
};

// User-requested cow-and-wordmark lockup. Trim only its transparent canvas.
write('copper-cow-coffee', '58 228 716 352',
  image(path.join(root, 'research/portfolio-logos/user-supplied/copper-cow-coffee.png'), 'image/png', 835, 834),
  '<use href="#source"/>');

// Remove uneven transparent margins so visible artwork is centered consistently.
write('soli-organic', '1 2 2012 1713',
  image(path.join(dir, 'soli-organic-mark.png'), 'image/png', 2014, 1845),
  '<use href="#source"/>');
write('soupergirl', '52 27 1120 241',
  image(path.join(dir, 'soupergirl-color.png'), 'image/png', 1200, 308),
  '<use href="#source"/>');

// Keep the full diamond while removing the separator and division list.
write('envocore', '25 14 682 133',
  image(path.join(dir, 'envocore-color.png'), 'image/png', 746, 208) +
  '<clipPath id="primary"><path d="M0 0H746V122H150V151H0Z"/></clipPath>',
  '<use href="#source" clip-path="url(#primary)"/>');

// Keep the wordmark and arrow symbol; align the symbol to the wordmark height.
// Exclude Roofing Systems + Custom Fabrication and the Carlisle endorsement.
write('drexel-metals', '0 0 1695 192',
  image(path.join(dir, 'drexel-metals-color.png'), 'image/png', 1801, 418) +
  '<clipPath id="wordmark"><rect width="1442" height="192"/></clipPath>',
  '<use href="#source" clip-path="url(#wordmark)"/>' +
  '<svg x="1505" y="0" width="190" height="192" viewBox="1522 0 279 283"><use href="#source"/></svg>');

// The user supplied the clean Kite Hill lockup without the Dairy Free badge.
// Convert its white JPEG paper to transparent mask space at render time.
write('kite-hill', '0 230 3969 850',
  image(path.join(root, 'research/portfolio-logos/user-supplied/kite-hill.jpg'), 'image/jpeg', 3969, 1185) +
  '<filter id="paper" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1 -1 -1 0 2.88"/></filter>',
  '<use href="#source" filter="url(#paper)"/>');

// Preserve the badge and letterforms, omitting the small EST. 2007 caption.
// Its white lettering must remain negative space rather than a solid circle.
let vital = fs.readFileSync(path.join(dir, 'vital-farms-color.svg'), 'utf8');
const paths = [...vital.matchAll(/<path\b[^>]*(?:\/>|>[\s\S]*?<\/path>)/g)];
if (paths.length !== 19) throw new Error('Vital Farms source changed: review caption paths before preparing its mask.');
for (const p of paths.slice(10, 18)) vital = vital.replace(p[0], '');
vital = vital.replace(/<\?xml[^>]*\?>/g, '').replace(/<!DOCTYPE[^>]*>/g, '');
vital = vital.replace(/<style>[\s\S]*?<\/style>/, '<style>.cls-1{fill:white}.cls-2{fill:black}</style>');
write('vital-farms', '0 0 180.37 180.64',
  `<mask id="badge" maskUnits="userSpaceOnUse" x="0" y="0" width="180.37" height="180.64" style="mask-type:luminance">${vital}</mask>`,
  '<rect width="180.37" height="180.64" fill="black" mask="url(#badge)"/>');

console.log('Prepared seven portfolio presentation masks.');
