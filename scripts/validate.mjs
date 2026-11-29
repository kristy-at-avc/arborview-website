// Checks every content file and returns a list of open items.
// Preview builds print the list and keep going; production builds fail on it.
import fs from 'node:fs';
import path from 'node:path';
import { loadAll, brandLogoExists, ROOT } from '../src/lib/content.mjs';
import { SDGS, sdgIconFile } from '../src/data/sdgs.mjs';

const PLACEHOLDER = /\[([^\[\]\n]{1,160})\](?!\()/g;
const PLACEHOLDER_WORDS = /to come|to be decided|tbd|placeholder|copy tab|to confirm|\?/i;
const FORBIDDEN = [
  { re: /\bB[\s-]?Corp(oration)?s?\b|\bCertified B\b|bcorporation\.net/i, what: 'B Corp mention' },
  { re: /\b(MOIC|TVPI|DPI|IRR)\b/, what: 'fund performance metric' },
  { re: /\bfund size\b|\bmanagement fee|\bcarried interest\b|\bFund (I|II|III|IV|V|VI)\b/i, what: 'fund terms or fund name' },
];

function walkStrings(value, visit, trail = []) {
  if (typeof value === 'string') visit(value, trail.join('.'));
  else if (Array.isArray(value)) value.forEach((v, i) => walkStrings(v, visit, [...trail, i]));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) if (!k.startsWith('_')) walkStrings(v, visit, [...trail, k]);
  }
}

export function validate() {
  const d = loadAll();
  const items = [];
  const add = (area, file, message) => items.push({ area, file, message });
  const approved = new Set(d.approved);
  const focusSlugs = new Set(d.focusAreas.map((f) => f.slug));
  const companySlugs = new Set(d.companies.map((c) => c.slug));

  // Brand
  const tokens = fs.readFileSync(path.join(ROOT, 'brand', 'tokens.css'), 'utf8');
  if (tokens.includes('[brand tokens to come]')) add('Brand', 'brand/tokens.css', 'Brand colors and fonts: temporary neutral tokens in use [brand tokens to come].');
  if (!brandLogoExists()) add('Brand', 'brand/logo.svg', 'Arborview logo SVG missing; a text wordmark is showing.');

  // Placeholders and forbidden content (everything except news)
  const scan = (label, value, file) =>
    walkStrings(value, (s, where) => {
      for (const m of s.matchAll(PLACEHOLDER)) {
        const text = m[0];
        if (/^\[[ xX]\]$/.test(text)) continue;
        if (!approved.has(text)) add('Copy', file, `Placeholder ${text} (${where || label})`);
      }
      for (const f of FORBIDDEN) if (f.re.test(s)) add('Content rules', file, `${f.what} found (${where || label}). Not allowed outside news posts.`);
    });

  scan('firm', d.firm, 'content/firm.md');
  d.focusAreas.forEach((f) => scan(f.slug, f, f._file));
  scan('companies', d.companies.map(({ logoColor, logoWhite, photo, ...c }) => c), 'content/companies.yaml');
  scan('team', d.team.map(({ photoPath, ...p }) => p), 'content/team.yaml');
  scan('network', d.network.map(({ logo, ...n }) => n), 'content/network.yaml');
  scan('metrics', d.metrics, 'content/impact-metrics.csv');
  if (d.terms) scan('terms', d.terms, 'content/pages/terms.md');
  else add('Copy', 'content/pages/terms.md', 'Terms and Conditions missing (migrate /termsconditions from the export).');
  if (d.privacy) scan('privacy', d.privacy, 'content/pages/privacy.md');
  else add('Copy', 'content/pages/privacy.md', 'Privacy Policy missing (draft in the Copy tab).');

  // Source files the site itself is built from must not mention B Corp or performance figures either.
  const srcFiles = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (/\.(astro|mjs|js|ts|css)$/.test(e.name)) srcFiles.push(p);
  });
  walk(path.join(ROOT, 'src'));
  for (const p of srcFiles) {
    const text = fs.readFileSync(p, 'utf8').split('\n').filter((l) => !l.includes('// rule-pattern')).join('\n');
    for (const f of FORBIDDEN) if (f.re.test(text)) add('Content rules', path.relative(ROOT, p), `${f.what} found in site source.`);
  }

  // Companies
  const seen = new Set();
  for (const c of d.companies) {
    const where = `content/companies.yaml (${c.name ?? c.slug ?? '?'})`;
    if (!c.name || !c.slug) add('Companies', where, 'Missing name or slug.');
    if (seen.has(c.slug)) add('Companies', where, `Duplicate slug "${c.slug}".`);
    seen.add(c.slug);
    if (c.slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.slug)) add('Companies', where, `Slug "${c.slug}" must be lowercase letters, numbers and dashes.`);
    if (!focusSlugs.has(c.focus)) add('Companies', where, `Unknown focus "${c.focus}". Use one of: ${[...focusSlugs].join(', ')}.`);
    if (!['active', 'exited'].includes(c.status)) add('Companies', where, `Status must be active or exited (is "${c.status}").`);
    if (c.status === 'exited' && !['acquired', 'ipo'].includes(c.exit?.type)) add('Companies', where, 'Exited company needs exit type: acquired or ipo.');
    if (c.exit?.year && !/^\d{4}$/.test(String(c.exit.year))) add('Companies', where, `Exit year "${c.exit.year}" is not a year.`);
    if (c.website && !/^https?:\/\//.test(c.website)) add('Companies', where, 'Website must start with https://');
    if (c.status === 'active') {
      if (!c.website) add('Companies', where, 'Missing website.');
      if (!c.description) add('Companies', where, 'Missing one-line description.');
      else if (c.description_reviewed !== true) add('Companies', where, `One-line description awaiting review: "${c.description}"`);
      if (!c.photo) add('Companies', where, `Photo missing: content/images/companies/${c.slug}.jpg (no hover photo until added).`);
      if (!c.sdgs.length) add('Companies', where, 'SDG goal numbers not set (no SDG icons shown).');
      if (!c.themes.length) add('Companies', where, 'No theme assigned.');
    }
    if (!c.logoColor) add('Companies', where, `Color logo missing: content/logos/companies/${c.slug}-color.{svg,png,webp,jpg,jpeg} (name shown in type).`);
    if (!c.logoWhite) add('Companies', where, `White logo missing: content/logos/companies/${c.slug}-white.{svg,png,webp,jpg,jpeg}.`);
    const focus = d.focusAreas.find((f) => f.slug === c.focus);
    const themeSlugs = new Set((focus?.themes ?? []).map((t) => t.slug));
    for (const t of c.themes) if (!themeSlugs.has(t)) add('Companies', where, `Unknown theme "${t}" for ${c.focus}.`);
    for (const n of c.sdgs) {
      if (!SDGS[n]) add('Companies', where, `Unknown SDG number ${n} (must be 1-17).`);
      else if (!fs.existsSync(path.join(ROOT, sdgIconFile(n)))) add('Companies', where, `Official icon for SDG ${n} missing: ${sdgIconFile(n)}.`);
    }
  }

  // Impact metrics
  const featuredPerCompany = {};
  for (const m of d.metrics) {
    const where = `content/impact-metrics.csv line ${m._line}`;
    if (!m.year) add('Impact', where, `Metric "${m.label}" has no year.`);
    else if (!/^\d{4}$/.test(m.year)) add('Impact', where, `Year "${m.year}" is not a year.`);
    if (!m.value) add('Impact', where, `Metric "${m.label}" has no value.`);
    if (!m.label) add('Impact', where, 'Metric has no label.');
    if (m.scope !== 'portfolio' && !companySlugs.has(m.scope)) add('Impact', where, `Scope "${m.scope}" is not "portfolio" or a company slug.`);
    if (!focusSlugs.has(m.focus)) add('Impact', where, `Unknown focus "${m.focus}".`);
    if (m.scope !== 'portfolio' && m.featured) {
      featuredPerCompany[m.scope] = (featuredPerCompany[m.scope] ?? 0) + 1;
      if (featuredPerCompany[m.scope] === 2) add('Impact', where, `${m.scope} has more than one featured metric; only the first is shown.`);
    }
  }

  // Team
  for (const p of d.team) {
    const where = `content/team.yaml (${p.name})`;
    if (!['partner', 'principal', 'venture-partner'].includes(p.tier)) add('Team', where, `Tier must be partner, principal or venture-partner (is "${p.tier}").`);
    if (p.tier !== 'venture-partner' && !p.photoPath) add('Team', where, `Photo missing: content/images/team/${p.photo ?? p.slug + '.jpg'}.`);
    if (!p.bio) add('Team', where, 'Bio missing.');
  }

  // Network
  for (const n of d.network) if (!n.logo) add('Network', `content/network.yaml (${n.name})`, `Logo missing: content/logos/network/${n.slug}.svg (name shown in type).`);

  // Reports
  for (const r of d.reports.reports) if (!r.exists) add('Reports', 'content/reports.yaml', `PDF missing: public/reports/${r.file}.`);
  if (d.reports.method_post && !d.news.some((n) => n.slug === d.reports.method_post)) add('Reports', 'content/reports.yaml', `"How we measure + manage impact" post "${d.reports.method_post}" not found in content/news.`);

  // News
  if (!d.news.length) add('News', 'content/news/', 'No news posts yet (run the migration script on the Squarespace export).');
  for (const n of d.news) {
    if (!n.title || !n.date) add('News', n._file, 'Missing title or date.');
    if (/squarespace-cdn\.com|static1\.squarespace\.com/.test(n.body + (n.source_url ?? ''))) add('News', n._file, 'Still points at the Squarespace CDN.');
    for (const m of n.body.matchAll(PLACEHOLDER)) if (PLACEHOLDER_WORDS.test(m[1]) && !approved.has(m[0])) add('Copy', n._file, `Placeholder ${m[0]}`);
    for (const m of n.body.matchAll(/\]\((\/media\/[^)\s]+)\)/g)) {
      if (!fs.existsSync(path.join(ROOT, 'public', decodeURI(m[1])))) add('News', n._file, `Image missing: public${m[1]}`);
    }
  }

  // Decisions logged by hand
  for (const dec of d.decisions) add('Decisions', 'content/open-decisions.yaml', dec);

  return items;
}
