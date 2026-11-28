// Loads every editable file in /content. Used by the Astro pages and by
// scripts/validate.mjs, so the site and the validator always read the same data.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import matter from 'gray-matter';
import { marked } from 'marked';

export const ROOT = process.cwd();
export const contentPath = (...p) => path.join(ROOT, 'content', ...p);
const exists = (p) => fs.existsSync(p);

marked.setOptions({ gfm: true });

export function md(text = '') {
  return marked.parse(String(text ?? ''), { async: false });
}
export function mdInline(text = '') {
  return marked.parseInline(String(text ?? ''), { async: false });
}

function readYaml(rel, fallback) {
  const file = contentPath(rel);
  if (!exists(file)) return fallback;
  try {
    return YAML.parse(fs.readFileSync(file, 'utf8')) ?? fallback;
  } catch (err) {
    throw friendlyYamlError(`content/${rel}`, err);
  }
}

function friendlyYamlError(file, err) {
  const line = err.linePos?.[0]?.line ?? err.mark?.line + 1;
  const e = new Error(
    `\n\nCould not read ${file}${line ? ` (line ${line})` : ''}.\n` +
      `Common causes: text containing a colon (:) or starting with [ or # needs "quotes" around it; ` +
      `indentation must use spaces, lined up with the line above.\n\nDetail: ${err.message.split('\n')[0]}\n`,
  );
  e.stack = e.message;
  return e;
}

function readMatter(file) {
  const raw = fs.readFileSync(file, 'utf8');
  try {
    const { data, content } = matter(raw);
    return { data, body: content.trim() };
  } catch (err) {
    throw friendlyYamlError(path.relative(ROOT, file).replace(/\\/g, '/'), err);
  }
}

export function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const kept = rows.map((r, i) => ({ r, line: i + 1 })).filter(({ r }) => r.some((c) => c.trim() !== ''));
  if (!kept.length) return [];
  const keys = kept[0].r.map((h) => h.trim().toLowerCase());
  return kept.slice(1).map(({ r, line }) => {
    const obj = Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()]));
    obj._line = line;
    return obj;
  });
}

const truthy = (v) => /^(true|yes|y|1)$/i.test(String(v ?? '').trim());

// ---------- Firm, focus areas, pages ----------

export function loadFirm() {
  const { data } = readMatter(contentPath('firm.md'));
  return data;
}

export function loadFocusAreas() {
  const dir = contentPath('focus-areas');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const { data, body } = readMatter(path.join(dir, f));
      return {
        ...data,
        _file: `content/focus-areas/${f}`,
        previous_slugs: data.previous_slugs ?? [],
        themes: data.themes ?? [],
        approach: data.approach ?? [],
        thesis: body,
      };
    })
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

export function loadPage(name) {
  const file = contentPath('pages', `${name}.md`);
  if (!exists(file)) return null;
  const { data, body } = readMatter(file);
  return { ...data, body };
}

// ---------- Companies and metrics ----------

const PHOTO_EXT = ['jpg', 'jpeg', 'png', 'webp'];
const LOGO_EXT = ['svg', 'png', 'webp', 'jpg', 'jpeg'];

export function companyAssets(slug) {
  const logo = (v) => {
    const ext = LOGO_EXT.find((e) => exists(contentPath('logos', 'companies', `${slug}-${v}.${e}`)));
    return ext ? `logos/companies/${slug}-${v}.${ext}` : null;
  };
  const photoExt = PHOTO_EXT.find((e) => exists(contentPath('images', 'companies', `${slug}.${e}`)));
  return {
    logoColor: logo('color'),
    logoMark: logo('mark'),
    logoWhite: logo('white'),
    photo: photoExt ? `images/companies/${slug}.${photoExt}` : null,
  };
}

export function loadCompanies() {
  const list = readYaml('companies.yaml', []) ?? [];
  return list.map((c) => ({
    ...c,
    themes: c.themes ?? [],
    sdgs: c.sdgs ?? [],
    ...companyAssets(c.slug),
  }));
}

export function loadMetrics() {
  const file = contentPath('impact-metrics.csv');
  if (!exists(file)) return [];
  return parseCsv(fs.readFileSync(file, 'utf8')).map((m) => ({
    ...m,
    featured: truthy(m.featured),
  }));
}

// ---------- Team, network, reports ----------

export function loadTeam() {
  const list = readYaml('team.yaml', []) ?? [];
  return list
    .map((p) => ({
      ...p,
      photoPath: p.photo && exists(contentPath('images', 'team', p.photo)) ? `images/team/${p.photo}` : null,
    }))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

export function loadNetwork() {
  const list = readYaml('network.yaml', []) ?? [];
  return list.map((n) => {
    const ext = ['svg', 'png', 'jpg', 'webp'].find((e) => exists(contentPath('logos', 'network', `${n.slug}.${e}`)));
    return { ...n, logo: ext ? `logos/network/${n.slug}.${ext}` : null };
  });
}

export function loadReports() {
  const data = readYaml('reports.yaml', { reports: [] }) ?? { reports: [] };
  const reports = (data.reports ?? [])
    .map((r) => ({ ...r, exists: exists(path.join(ROOT, 'public', 'reports', r.file ?? '')) }))
    .sort((a, b) => b.year - a.year);
  return { method_post: data.method_post, reports };
}

// ---------- News ----------

function toISODate(d) {
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d ?? '').slice(0, 10);
}

export function plainText(markdown = '') {
  return String(markdown)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function firstSentence(markdown = '', max = 180) {
  const text = plainText(markdown);
  const m = text.match(/^(.{20,}?[.!?])(\s|$)/);
  let s = m ? m[1] : text;
  if (s.length > max) s = s.slice(0, max).replace(/\s+\S*$/, '') + '…';
  return s;
}

export function loadNews() {
  const dir = contentPath('news');
  if (!exists(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const { data, body } = readMatter(path.join(dir, f));
      const slug = data.slug ?? f.replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, '');
      return {
        ...data,
        _file: `content/news/${f}`,
        slug,
        date: toISODate(data.date),
        companies: data.companies ?? [],
        summary: data.summary || firstSentence(body),
        body,
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

// Posts that may appear only inside the news archive (/news and the post pages),
// never in the recent-news list on About (site rule: certification news stays in the archive).
const ARCHIVE_ONLY = /\bB[\s-]?Corp|\bB Lab\b/i; // rule-pattern
export const archiveOnly = (post) => ARCHIVE_ONLY.test(`${post.title} ${post.summary}`);

// ---------- Everything ----------

export function loadAll() {
  return {
    firm: loadFirm(),
    focusAreas: loadFocusAreas(),
    companies: loadCompanies(),
    metrics: loadMetrics(),
    team: loadTeam(),
    network: loadNetwork(),
    reports: loadReports(),
    news: loadNews(),
    terms: loadPage('terms'),
    privacy: loadPage('privacy'),
    approved: readYaml('approved-placeholders.yaml', { approved: [] })?.approved ?? [],
    decisions: readYaml('open-decisions.yaml', []) ?? [],
  };
}

export function brandLogoExists() {
  return exists(path.join(ROOT, 'brand', 'logo.svg'));
}
