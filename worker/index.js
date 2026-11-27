// Cloudflare Worker: two form endpoints. Every other request is served from the
// static site (dist/) by Workers static assets, including public/_redirects.
//
//   POST /api/inquiry    validates, then emails info@ through Postmark
//   POST /api/subscribe  adds the address to Mailchimp with double opt-in
//
// Secrets (entered by Kristy in the Cloudflare dashboard, never committed):
//   POSTMARK_TOKEN, MAILCHIMP_API_KEY, MAILCHIMP_AUDIENCE_ID, TURNSTILE_SECRET (optional)
// For local testing only, FORMS_DRY_RUN=true in .dev.vars returns success without sending.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ROLES = ['Founder', 'Investor', 'Other'];

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

async function readJson(request) {
  const type = request.headers.get('content-type') || '';
  if (!type.includes('application/json')) return null;
  const text = await request.text();
  if (text.length > 20000) return null;
  try { return JSON.parse(text); } catch { return null; }
}

async function rateLimited(env, request, route) {
  if (!env.FORM_LIMITER) return false;
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const { success } = await env.FORM_LIMITER.limit({ key: `${route}:${ip}` });
  return !success;
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip || '' }),
  });
  const data = await res.json().catch(() => ({}));
  return data.success === true;
}

async function handleInquiry(request, env) {
  if (await rateLimited(env, request, 'inquiry')) return json(429, { message: 'Too many messages from this connection. Wait a minute and try again.' });
  const body = await readJson(request);
  if (!body) return json(400, { message: 'Your message was not sent. Reload the page and try again.' });

  // Honeypot: bots fill hidden fields. Pretend success, send nothing.
  if (str(body.website, 500)) return json(200, { ok: true });

  const role = ROLES.includes(body.role) ? body.role : 'Other';
  const name = str(body.name, 200);
  const email = str(body.email, 254);
  const organization = str(body.organization, 200);
  const message = str(body.message, 5000);
  if (!name) return json(400, { field: 'name', message: 'Enter your name.' });
  if (!EMAIL_RE.test(email)) return json(400, { field: 'email', message: 'Enter a valid email address, like name@example.com.' });
  if (!message) return json(400, { field: 'message', message: 'Enter a message.' });

  if (!(await verifyTurnstile(env, body['cf-turnstile-response'], request.headers.get('cf-connecting-ip')))) {
    return json(400, { message: 'Your message was not sent. Reload the page and try again.' });
  }

  if (!env.POSTMARK_TOKEN) {
    if (env.FORMS_DRY_RUN === 'true') return json(200, { ok: true, dryRun: true });
    return json(503, { message: 'The contact form is not set up yet. Try again later.' });
  }

  const subject = `Website inquiry: ${role}, ${name}${organization ? ` (${organization})` : ''}`;
  const lines = [`I am a: ${role}`, `Name: ${name}`, `Email: ${email}`, `Organization: ${organization || '—'}`, '', message];
  const res = await fetch('https://api.postmarkapp.com/email', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json', 'X-Postmark-Server-Token': env.POSTMARK_TOKEN },
    body: JSON.stringify({
      From: env.INQUIRY_FROM,
      To: env.INQUIRY_TO,
      ReplyTo: email,
      Subject: subject,
      TextBody: lines.join('\n'),
      HtmlBody: `<p>${lines.map(escapeHtml).join('<br>')}</p>`,
      MessageStream: 'outbound',
    }),
  });
  if (!res.ok) {
    console.error('Postmark error', res.status, await res.text().catch(() => ''));
    return json(502, { message: 'Your message was not sent. Try again later.' });
  }
  return json(200, { ok: true });
}

async function md5Hex(text) {
  const buf = await crypto.subtle.digest('MD5', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function handleSubscribe(request, env) {
  if (await rateLimited(env, request, 'subscribe')) return json(429, { message: 'Too many attempts. Wait a minute and try again.' });
  const body = await readJson(request);
  if (!body) return json(400, { message: 'Subscription failed. Reload the page and try again.' });
  if (str(body.company_url, 500)) return json(200, { message: 'Check your email to confirm your subscription.' });

  const email = str(body.email, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) return json(400, { message: 'Enter a valid email address.' });

  if (!env.MAILCHIMP_API_KEY || !env.MAILCHIMP_AUDIENCE_ID) {
    if (env.FORMS_DRY_RUN === 'true') return json(200, { message: 'Check your email to confirm your subscription.', dryRun: true });
    return json(503, { message: 'Subscriptions are not set up yet. Try again later.' });
  }

  const dc = env.MAILCHIMP_API_KEY.split('-').pop();
  const base = `https://${dc}.api.mailchimp.com/3.0/lists/${env.MAILCHIMP_AUDIENCE_ID}/members/${await md5Hex(email)}`;
  const headers = { authorization: `Basic ${btoa(`anystring:${env.MAILCHIMP_API_KEY}`)}`, 'content-type': 'application/json' };

  // Upsert: new addresses become "pending", which makes Mailchimp send the confirmation email (double opt-in).
  let res = await fetch(base, { method: 'PUT', headers, body: JSON.stringify({ email_address: email, status_if_new: 'pending' }) });
  let data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('Mailchimp error', res.status, data?.title, data?.detail);
    return json(502, { message: 'Subscription failed. Try again later.' });
  }
  if (data.status === 'subscribed') return json(200, { message: 'You are already subscribed.' });
  if (data.status === 'unsubscribed' || data.status === 'cleaned') {
    res = await fetch(base, { method: 'PATCH', headers, body: JSON.stringify({ status: 'pending' }) });
    if (!res.ok) return json(502, { message: 'Subscription failed. Try again later.' });
  }
  return json(200, { message: 'Check your email to confirm your subscription.' });
}

// Only the real domain may be crawled. Preview and workers.dev addresses must not
// show up in search results next to (or instead of) the live site.
const LIVE_HOSTS = new Set(['arborviewcapital.com', 'www.arborviewcapital.com']);

function robots(url) {
  const body = LIVE_HOSTS.has(url.hostname)
    ? 'User-agent: *\nAllow: /\n\nSitemap: https://arborviewcapital.com/sitemap-index.xml\n'
    : 'User-agent: *\nDisallow: /\n';
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/robots.txt') return robots(url);
    if (url.pathname === '/api/inquiry' || url.pathname === '/api/subscribe') {
      if (request.method !== 'POST') return json(405, { message: 'Method not allowed.' });
      try {
        return url.pathname === '/api/inquiry' ? await handleInquiry(request, env) : await handleSubscribe(request, env);
      } catch (err) {
        console.error(err);
        return json(500, { message: 'Something went wrong. Try again later.' });
      }
    }
    if (url.pathname.startsWith('/api/')) return json(404, { message: 'Not found.' });
    return env.ASSETS.fetch(request);
  },
};
