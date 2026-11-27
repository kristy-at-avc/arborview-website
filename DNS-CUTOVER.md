# DNS cutover checklist

For Kristy and IT. The domain is registered at Network Solutions. Serving arborviewcapital.com from Cloudflare means moving the domain's DNS to Cloudflare. The registration stays at Network Solutions.

**Ground rules**

- Squarespace stays live until the new site passes verification on its preview URL.
- No DNS change happens without Kristy's go-ahead.
- Email must keep working throughout. Mail to info@ and every other mailbox must keep reaching Microsoft 365. Only the website records change.

## 1. Before (any time)

- [ ] Export the current zone from Network Solutions (or screenshot every record) and keep the copy.
- [ ] Set up the inquiry-email sender (Postmark) on the subdomain `mail.arborviewcapital.com`. Add the DKIM and Return-Path records Postmark gives you **at Network Solutions now**, so the form works on the preview URL before cutover. These are subdomain records; the root domain's MX, SPF and DMARC are not touched.
- [ ] Open-items list empty and `npm run publish:production` succeeded, so the production Worker exists at `arborview-site.<subdomain>.workers.dev`.
- [ ] New site verified on that production `workers.dev` URL (pages, forms, redirects), with the production secrets entered.

## 2. Add the zone in Cloudflare (no effect on live traffic yet)

- [ ] Cloudflare dashboard → **Add a domain** → `arborviewcapital.com` → Free plan. Cloudflare scans and imports existing records.
- [ ] Compare Cloudflare's imported records **line by line** with the export from step 1. Confirm each of these exists with the same value:
  - [ ] **MX**: Microsoft 365 (`arborviewcapital-com.mail.protection.outlook.com` or similar)
  - [ ] **SPF**: TXT on the root starting `v=spf1` (keep it exactly as is, e.g. `include:spf.protection.outlook.com`)
  - [ ] **DKIM**: CNAMEs `selector1._domainkey` and `selector2._domainkey`
  - [ ] **DMARC**: TXT on `_dmarc`
  - [ ] **autodiscover**: CNAME to `autodiscover.outlook.com`
  - [ ] **Microsoft 365 verification**: TXT `MS=ms…`
  - [ ] Any other TXT verification records (Google, Mailchimp, DocuSign, etc.)
  - [ ] Postmark records on `mail.arborviewcapital.com` from step 1
  - [ ] Any other subdomains in use (VPN, portals, etc.)
- [ ] Set every mail-related record (MX, autodiscover, DKIM CNAMEs) to **DNS only (grey cloud)**. Only the website records may be proxied.
- [ ] Note the two Cloudflare nameservers shown on the overview page.

## 3. A day ahead

- [ ] At Network Solutions, lower the TTL on the records that will change (root A/CNAME and `www`) to 300 seconds (5 minutes). Wait at least the old TTL, often 24 hours.

## 4. Cutover (Kristy's go-ahead required)

- [ ] At Network Solutions → Domain → **Change nameservers** to the two Cloudflare nameservers.
- [ ] Wait for Cloudflare to show the zone as **Active** (minutes to a few hours).
- [ ] Attach the domain to the production Worker. In `wrangler.jsonc`, un-comment the `routes` block inside `env.production` (never at the top level, which is the test environment), then run `npm run publish:production`. Cloudflare replaces the old Squarespace website records with ones pointing at the Worker. Keeping the domain in this file, rather than adding it in the dashboard, means every production publish keeps it attached.
- [ ] Add a redirect rule: `www.arborviewcapital.com/*` → `https://arborviewcapital.com/$1` (301).
- [ ] Remove any leftover Squarespace website records (A records `198.185.159.x` / `198.49.23.x`, `www` CNAME to `ext-squarespace.com`), keeping every mail record.

## 5. Verify (same day)

- [ ] Send a test email from outside to info@ and one other mailbox. Both arrive.
- [ ] Send a reply out from Outlook. It isn't marked as spam. Check the headers: SPF, DKIM and DMARC pass.
- [ ] Outlook desktop and phone still connect (autodiscover).
- [ ] `https://arborviewcapital.com` and `https://www.arborviewcapital.com` load the new site with a valid certificate.
- [ ] A few old URLs redirect (`/portfolio`, `/people`, an old `/news/2021/...` post).
- [ ] Submit the contact form. The email reaches info@.
- [ ] Subscribe with a test address. Mailchimp sends the confirmation email.

## 6. After a week

- [ ] Set TTLs back to Auto.
- [ ] Cancel the Squarespace plan once nothing points at it.

## Rollback

If mail or the site breaks and can't be fixed quickly, change the nameservers at Network Solutions back to the originals (recorded in step 1). With low TTLs, most traffic returns within the hour.
