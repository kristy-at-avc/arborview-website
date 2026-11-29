// Migrates the Squarespace WordPress export into /content.
//
//   npm run migrate -- "migration-source/Squarespace-Wordpress-Export-11-27-2026.xml"
//
// What it does
//   - every published post  -> content/news/YYYY-MM-DD-<slug>.md (drafts skipped)
//   - images and files in posts are downloaded into public/media/ and links rewritten
//   - /termsconditions      -> content/pages/terms.md
//   - current bio pages     -> bios filled into content/team.yaml
//   - every other page URL and each /s/ file -> content/redirects.yaml
//   - writes MIGRATION-REPORT.md with counts against the source and every failure
//
// The export is treated as data: nothing in it is executed, and files are only
// downloaded from Squarespace's own hosts or the firm's /s/ file URLs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import TurndownService from 'turndown';
import YAML from 'yaml';

const ROOT = process.env.MIGRATE_ROOT || process.cwd(); // MIGRATE_ROOT lets a dry run write somewhere else
const SRC = process.argv[2] ?? 'migration-source/Squarespace-Wordpress-Export-11-27-2026.xml';
const SITE_HOSTS = ['arborviewcapital.com', 'www.arborviewcapital.com'];
const DOWNLOAD_HOSTS = /(^|\.)squarespace-cdn\.com$|(^|\.)squarespace\.com$/i;
const BIO_PAGES = {
  'bio-karl': 'karl-khoury',
  'bio-joe-l': 'joe-lipscomb',
  'bio-carolyn': 'carolyn-farley',
  'bio-kristy': 'kristy-shea',
  'bio-roger': 'roger-ballentine',
};

if (!fs.existsSync(SRC)) {
  console.error(`Export not found: ${SRC}\nPut the Squarespace export XML in migration-source/ or pass its path.`);
  process.exit(1);
}

// ---------- Parse ----------
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  trimValues: false,
  processEntities: true,
  htmlEntities: true,
  isArray: (name) => ['item', 'category', 'wp:postmeta', 'wp:author'].includes(name),
});
const xml = parser.parse(fs.readFileSync(SRC, 'utf8'));
const channel = xml?.rss?.channel;
if (!channel) { console.error('Not a WordPress export (no rss > channel).'); process.exit(1); }
const text = (v) => (v == null ? '' : typeof v === 'object' ? String(v['#text'] ?? '') : String(v)).trim();
const items = channel.item ?? [];
const authors = Object.fromEntries((channel['wp:author'] ?? []).map((a) => [text(a['wp:author_login']), text(a['wp:author_display_name']) || text(a['wp:author_login'])]));

const byType = (t) => items.filter((i) => text(i['wp:post_type']) === t);
const posts = byType('post');
const pages = byType('page');
const attachments = byType('attachment');
const published = posts.filter((p) => text(p['wp:status']) === 'publish');
const drafts = posts.filter((p) => text(p['wp:status']) !== 'publish');

// ---------- Helpers ----------
const report = { downloads: [], failures: [], fixedLinks: [], reportLinks: [], removedImages: [], sRedirects: [], notes: [] };
const companies = YAML.parse(fs.readFileSync(path.join(ROOT, 'content', 'companies.yaml'), 'utf8')) ?? [];

const pathOf = (url) => { try { return new URL(url, 'https://www.arborviewcapital.com').pathname; } catch { return ''; } };
const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'post';

const downloaded = new Map(); // source URL -> local public path
async function download(url, destDir, kindHint) {
  if (downloaded.has(url)) return downloaded.get(url);
  let u;
  try { u = new URL(url, 'https://www.arborviewcapital.com'); } catch { report.failures.push(`Bad URL: ${url}`); return null; }
  const isSiteFile = SITE_HOSTS.includes(u.hostname) && u.pathname.startsWith('/s/');
  if (!DOWNLOAD_HOSTS.test(u.hostname) && !isSiteFile) return null;
  try {
    const res = await fetch(u, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = res.headers.get('content-type') || '';
    const buf = Buffer.from(await res.arrayBuffer());
    let base = decodeURIComponent(u.pathname.split('/').pop() || 'file').replace(/\+/g, ' ');
    let ext = path.extname(base).toLowerCase();
    if (!ext) ext = type.includes('pdf') ? '.pdf' : type.includes('png') ? '.png' : type.includes('gif') ? '.gif' : type.includes('webp') ? '.webp' : type.includes('jpeg') ? '.jpg' : '';
    const stem = slugify(path.basename(base, path.extname(base)));
    const hash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 6);
    const kind = ext === '.pdf' || type.includes('pdf') ? 'pdf' : type.startsWith('image/') || /\.(jpe?g|png|gif|webp|svg)$/.test(ext) ? 'image' : kindHint || 'file';
    const dir = path.join(ROOT, 'public', 'media', destDir);
    fs.mkdirSync(dir, { recursive: true });
    const name = `${stem}-${hash}${ext}`;
    fs.writeFileSync(path.join(dir, name), buf);
    const local = `/media/${destDir}/${name}`;
    downloaded.set(url, local);
    report.downloads.push({ url: u.href, local, kind, bytes: buf.length });
    return local;
  } catch (err) {
    report.failures.push(`Download failed (${err.message}): ${u.href}`);
    return null;
  }
}

const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced', emDelimiter: '*' });
td.remove(['script', 'style', 'noscript']);
td.addRule('iframe', { filter: 'iframe', replacement: (_, node) => { const src = node.getAttribute('src'); return src ? `\n\n[Video](${src.startsWith('//') ? 'https:' + src : src})\n\n` : ''; } });

// Fix links: schemeless external links (e.g. "energy.gov/…") and old-site absolute links.
function fixHref(href, postTitle) {
  if (!href) return href;
  const h = href.trim();
  if (/^(mailto:|tel:|#)/i.test(h)) return h;
  if (/^\/\//.test(h)) return 'https:' + h;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.(gov|com|org|net|edu|io|co|us)(\/|$)/i.test(h)) {
    report.fixedLinks.push(`${postTitle}: "${h}" -> "https://${h}"`);
    return 'https://' + h;
  }
  if (/^\/(www\.)?[a-z0-9-]+\.(gov|com|org|net|edu)\//i.test(h)) {
    const fixed = 'https://' + h.slice(1);
    report.fixedLinks.push(`${postTitle}: "${h}" -> "${fixed}"`);
    return fixed;
  }
  return h;
}

// Links to an impact report (in any of the old, sometimes mangled, forms) go to
// that year's PDF in public/reports/ when it exists.
function reportFor(href) {
  if (!/impact[-+_ ]?report/i.test(href)) return null;
  const year = href.match(/20\d\d/)?.[0];
  if (!year) return null;
  const file = `/reports/${year}-impact-report.pdf`;
  return fs.existsSync(path.join(ROOT, 'public', file)) ? file : null;
}

async function htmlToMarkdown(html, mediaDir, title) {
  let out = html ?? '';
  // Images. One that no longer exists on the CDN is removed and listed in the report.
  const imgUrls = [...out.matchAll(/<img\b[^>]*?\s(?:data-src|src)=["']([^"']+)["']/gi)].map((m) => m[1]);
  for (const src of new Set(imgUrls)) {
    const clean = src.replace(/&amp;/g, '&');
    const local = await download(clean.split('?')[0], mediaDir, 'image');
    if (local) out = out.split(src).join(local);
    else if (DOWNLOAD_HOSTS.test((() => { try { return new URL(clean).hostname; } catch { return ''; } })())) {
      out = out.replace(new RegExp(`<img\\b[^>]*${src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^>]*>`, 'g'), '');
      report.removedImages.push(`${title}: ${clean}`);
    }
  }
  // Squarespace lazy images keep the real URL in data-src; make it the src.
  out = out.replace(/<img\b([^>]*?)\sdata-src=["']([^"']+)["']([^>]*)>/gi, '<img$1 src="$2"$3>');
  // Links to files (PDFs on the CDN or /s/)
  const hrefs = [...out.matchAll(/<a\b[^>]*?\shref=["']([^"']+)["']/gi)].map((m) => m[1]);
  for (const href of new Set(hrefs)) {
    const clean = href.replace(/&amp;/g, '&');
    let target = clean;
    let u; try { u = new URL(clean, 'https://www.arborviewcapital.com'); } catch {}
    const isFile = u && ((DOWNLOAD_HOSTS.test(u.hostname)) || (SITE_HOSTS.includes(u.hostname) && u.pathname.startsWith('/s/')));
    const report_ = isFile ? reportFor(clean) : null;
    if (report_) {
      target = report_;
      report.reportLinks.push(`${title}: ${clean} -> ${report_}`);
      if (SITE_HOSTS.includes(u.hostname) && u.pathname.startsWith('/s/')) report.sRedirects.push({ from: decodeURI(u.pathname), to: report_ });
    } else if (isFile && (/^https?:|^\/s\//.test(clean))) {
      const local = await download(clean, 'files', 'file');
      if (local) target = local;
    } else target = fixHref(clean, title);
    if (target !== href) out = out.split(`"${href}"`).join(`"${target}"`).split(`'${href}'`).join(`'${target}'`);
  }
  return td.turndown(out)
    .replace(/(?<!!)\[\s*\]\([^)]*\)/g, '') // links with no text (left behind by removed images)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function postmeta(item, re) {
  for (const m of item['wp:postmeta'] ?? []) if (re.test(text(m['wp:meta_key']))) return text(m['wp:meta_value']);
  return '';
}

function companyTags(item, title, body) {
  const cats = (item.category ?? []).map((c) => text(c).toLowerCase());
  const hay = `${title}\n${cats.join('\n')}`.toLowerCase();
  return companies.filter((c) => hay.includes(c.name.toLowerCase()) || cats.includes(c.slug)).map((c) => c.slug);
}

// ---------- Posts ----------
const newsDir = path.join(ROOT, 'content', 'news');
fs.mkdirSync(newsDir, { recursive: true });
const usedSlugs = new Set();
const migrated = [];
for (const item of published) {
  const title = text(item.title);
  const link = text(item.link);
  const date = text(item['wp:post_date']).slice(0, 10) || new Date(text(item.pubDate)).toISOString().slice(0, 10);
  let slug = slugify(pathOf(link).split('/').filter(Boolean).pop() || text(item['wp:post_name']) || title);
  while (usedSlugs.has(slug)) slug += '-2';
  usedSlugs.add(slug);
  try {
    const body = await htmlToMarkdown(text(item['content:encoded']), `news/${slug}`, title);
    let source = postmeta(item, /source|passthrough|external.?url|link/i);
    if (source) source = fixHref(source, title);
    const summary = text(item['excerpt:encoded']).replace(/<[^>]+>/g, '').trim();
    const fm = {
      title,
      date,
      author: /^guest/i.test(text(item['dc:creator'])) ? undefined : authors[text(item['dc:creator'])] || undefined,
      companies: companyTags(item, title, body),
      source_url: /^https?:\/\//.test(source) ? source : undefined,
      original_url: link || undefined,
      summary: summary || undefined,
    };
    Object.keys(fm).forEach((k) => fm[k] === undefined && delete fm[k]);
    const file = `${date}-${slug}.md`;
    fs.writeFileSync(path.join(newsDir, file), `---\n${YAML.stringify(fm).trim()}\n---\n${body}\n`);
    migrated.push({ title, file, slug });
  } catch (err) {
    report.failures.push(`Post failed: "${title}" (${err.message})`);
  }
}

// ---------- Pages ----------
const redirects = [];
const pageResults = [];
const OLD_BIOS = { khoury: 'karl-khoury', lipscomb: 'joe-lipscomb', farley: 'carolyn-farley', ballentine: 'roger-ballentine', delguercio: 'joe-del-guercio' };
const closest = (p) => {
  const s = p.toLowerCase();
  const bio = Object.keys(OLD_BIOS).find((k) => s.includes(k));
  if (bio) return `/about#${OLD_BIOS[bio]}`;
  if (/^\/(abouthome|home)$/.test(s)) return '/';
  if (/^\/company$/.test(s)) return '/about';
  if (/portfolio/.test(s)) return '/#portfolio';
  if (/people|team|bio|partner|staff/.test(s)) return '/about#team';
  if (/impact|sdg|report/.test(s)) return '/about#impact';
  if (/contact/.test(s)) return '/#contact';
  if (/news|blog|press/.test(s)) return '/news';
  if (/terms/.test(s)) return '/terms';
  if (/privacy/.test(s)) return '/privacy';
  if (/about|firm|approach|thesis/.test(s)) return '/about';
  return '/';
};
let teamYaml = fs.readFileSync(path.join(ROOT, 'content', 'team.yaml'), 'utf8');
for (const page of pages) {
  const link = text(page.link);
  const p = pathOf(link).replace(/\/+$/, '') || '/';
  const name = text(page['wp:post_name']) || p.split('/').pop();
  const status = text(page['wp:status']);
  if (name === 'termsconditions' || p === '/termsconditions') {
    const body = (await htmlToMarkdown(text(page['content:encoded']), 'pages', 'Terms')).replace(/^#+\s*\**Terms (&|and) Conditions\**\s*\n+/i, '');
    fs.writeFileSync(path.join(ROOT, 'content', 'pages', 'terms.md'), `---\ntitle: Terms and Conditions\n---\n${body}\n`);
    pageResults.push(`${p}: migrated to content/pages/terms.md`);
    continue;
  }
  if (BIO_PAGES[name] && status === 'publish') {
    const slug = BIO_PAGES[name];
    let body = await htmlToMarkdown(text(page['content:encoded']), 'team', name);
    body = body.replace(/^#+ .*$/gm, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[LinkedIn\]\([^)]*\)/gi, '').replace(/\n{3,}/g, '\n\n').trim();
    const placeholder = new RegExp(`^(\\s*)bio: "\\[Bio to migrate from the export: /${name}\\]"\\s*$`, 'm');
    if (placeholder.test(teamYaml)) {
      teamYaml = teamYaml.replace(placeholder, (_, indent) => `${indent}bio: |\n${body.split('\n').map((l) => (l ? `${indent}  ${l}` : '')).join('\n')}`);
      pageResults.push(`${p}: bio filled into content/team.yaml (${slug})`);
    } else pageResults.push(`${p}: bio found, but team.yaml no longer has its placeholder (left unchanged)`);
    continue;
  }
  if (p !== '/') redirects.push({ from: p, to: closest(p) });
  pageResults.push(`${p}: ${status}, not migrated (redirect -> ${closest(p)})`);
}
fs.writeFileSync(path.join(ROOT, 'content', 'team.yaml'), teamYaml);

// ---------- Attachments ----------
for (const a of attachments) {
  const url = text(a['wp:attachment_url']) || text(a.guid);
  if (!url) { report.failures.push(`Attachment without URL: ${text(a.title)}`); continue; }
  const rep = reportFor(url);
  if (rep) {
    report.reportLinks.push(`attachment ${url} -> ${rep} (already in public/reports)`);
    const p = pathOf(url);
    if (p.startsWith('/s/')) report.sRedirects.push({ from: decodeURI(p), to: rep });
    continue;
  }
  await download(url, 'attachments', 'file');
}

// /s/ file redirects
redirects.push(...report.sRedirects);
for (const d of report.downloads) {
  try {
    const u = new URL(d.url);
    if (SITE_HOSTS.includes(u.hostname) && u.pathname.startsWith('/s/')) redirects.push({ from: decodeURI(u.pathname), to: d.local });
  } catch {}
}
fs.writeFileSync(path.join(ROOT, 'content', 'redirects.yaml'), `# Generated by scripts/migrate-squarespace.mjs.\n${YAML.stringify(redirects)}`);

// ---------- Remaining Squarespace references ----------
const leftovers = [];
for (const f of fs.readdirSync(newsDir)) {
  const t = fs.readFileSync(path.join(newsDir, f), 'utf8');
  for (const m of t.matchAll(/https?:\/\/[^\s)"']*(squarespace-cdn\.com|static1\.squarespace\.com)[^\s)"']*/g)) leftovers.push(`${f}: ${m[0]}`);
}

// ---------- Report ----------
const imgs = report.downloads.filter((d) => d.kind === 'image');
const pdfs = report.downloads.filter((d) => d.kind === 'pdf');
const other = report.downloads.filter((d) => d.kind !== 'image' && d.kind !== 'pdf');
const failedImgs = report.failures.filter((f) => /\.(jpe?g|png|gif|webp)/i.test(f));
const failedPdfs = report.failures.filter((f) => /\.pdf|\/s\//i.test(f));
const lines = [
  '# Migration report',
  '',
  `Source: \`${path.basename(SRC)}\`, run ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC.`,
  '',
  '| | In source | Migrated | Failed |',
  '|---|---|---|---|',
  `| Published posts | ${published.length} | ${migrated.length} | ${published.length - migrated.length} |`,
  `| Draft posts (skipped) | ${drafts.length} | — | — |`,
  `| Pages | ${pages.length} | ${pageResults.filter((r) => /: (migrated to|bio filled)/.test(r)).length} (terms + bios) | — |`,
  `| Attachments | ${attachments.length} | — | — |`,
  `| Images downloaded | ${imgs.length + failedImgs.length} found | ${imgs.length} | ${failedImgs.length} |`,
  `| PDFs downloaded | ${pdfs.length + failedPdfs.length} found | ${pdfs.length} | ${failedPdfs.length} |`,
  `| Other files | | ${other.length} | |`,
  '',
  `Squarespace CDN references left in content/news: **${leftovers.length}**`,
  '',
];
if (report.failures.length) lines.push('## Failures', '', ...report.failures.map((f) => `- ${f}`), '');
if (leftovers.length) lines.push('## Remaining Squarespace references', '', ...leftovers.map((l) => `- ${l}`), '');
if (report.removedImages.length) lines.push('## Images removed (no longer on the Squarespace CDN; already broken on the current site)', '', ...report.removedImages.map((l) => `- ${l}`), '');
if (report.fixedLinks.length) lines.push('## Links fixed', '', ...report.fixedLinks.map((l) => `- ${l}`), '');
if (report.reportLinks.length) lines.push('## Impact report links pointed at /reports/', '', ...report.reportLinks.map((l) => `- ${l}`), '');
lines.push('## Pages', '', ...pageResults.map((r) => `- ${r}`), '');
lines.push('## Files downloaded', '', ...report.downloads.map((d) => `- ${d.kind}: ${d.local} (${Math.round(d.bytes / 1024)} KB) ← ${d.url}`), '');
fs.writeFileSync(path.join(ROOT, 'MIGRATION-REPORT.md'), lines.join('\n'));

console.log(`Posts: ${migrated.length}/${published.length} published migrated, ${drafts.length} draft(s) skipped.`);
console.log(`Pages: ${pages.length} in source. Attachments: ${attachments.length}.`);
console.log(`Downloads: ${imgs.length} images, ${pdfs.length} PDFs, ${other.length} other. Failures: ${report.failures.length}. CDN references left: ${leftovers.length}.`);
console.log('Full report: MIGRATION-REPORT.md');
