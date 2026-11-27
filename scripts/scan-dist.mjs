// After the build: scans the generated site for things that must not ship.
//  - B Corp mentions outside /news
//  - fund performance terms anywhere outside /news
//  - any reference to the Squarespace CDN
//  - bracketed placeholders (listed; production fails unless approved)
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const isProduction = process.env.SITE_ENV === 'production' || process.env.WORKERS_CI_BRANCH === 'main' || process.env.CF_PAGES_BRANCH === 'main';
const approved = new Set(YAML.parse(fs.readFileSync(path.join(ROOT, 'content', 'approved-placeholders.yaml'), 'utf8'))?.approved ?? []);

const files = [];
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) walk(p); else if (/\.(html|xml|txt|js|css|json)$/.test(e.name) || e.name === '_redirects') files.push(p);
});
walk(DIST);

const problems = [];
const placeholders = new Map();
for (const f of files) {
  const rel = path.relative(DIST, f).replace(/\\/g, '/');
  const inNews = rel === 'news.html' || rel.startsWith('news/');
  let text = fs.readFileSync(f, 'utf8');
  if (/squarespace-cdn\.com|static1\.squarespace\.com/i.test(text)) problems.push(`${rel}: references the Squarespace CDN`);
  if (rel.endsWith('.html')) {
    const visible = text.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
    if (!inNews && /\bB[\s-]?Corp|\bCertified B\b|bcorporation/i.test(visible)) problems.push(`${rel}: mentions B Corp outside news`);
    if (!inNews && /\b(MOIC|TVPI|DPI|IRR)\b/.test(visible)) problems.push(`${rel}: fund performance term`);
    const words = visible.replace(/<[^>]+>/g, ' ');
    for (const m of words.matchAll(/\[([^\[\]\n]{1,160})\]/g)) {
      if (approved.has(m[0])) continue;
      if (/^(\S\s+){3,}\S?\s*$/.test(m[1])) continue; // letter-by-letter animated copy (aria-hidden duplicate)
      if (inNews && !/to come|to be decided|tbd|placeholder|copy tab|to confirm/i.test(m[1])) continue;
      if (!placeholders.has(m[0])) placeholders.set(m[0], new Set());
      placeholders.get(m[0]).add(rel);
    }
  }
}

console.log(`\nBuilt-site scan: ${files.length} files checked.`);
if (placeholders.size) {
  console.log(`Placeholders visible on the built site (${placeholders.size}):`);
  for (const [p, where] of placeholders) console.log(`  ${p}  — ${[...where].slice(0, 4).join(', ')}${where.size > 4 ? ', …' : ''}`);
}
if (problems.length) {
  console.log('Content rule problems:');
  problems.forEach((p) => console.log('  ' + p));
}
if (!placeholders.size && !problems.length) console.log('Clean: no placeholders, no B Corp outside news, no performance terms, no Squarespace CDN.');
if (problems.length || (isProduction && placeholders.size)) process.exit(1);
