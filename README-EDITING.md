# Editing the Arborview website

Everything you can change lives in the `content` folder. Each change is a small edit to a plain text file. Saving a file changes nothing online; you publish when you're ready.

**Editing:** open the file from the project folder in any text editor (VS Code, or Notepad), make the change and save. To add a logo, a photo or a news post, copy the file into the right folder.

**Publishing:** open PowerShell in the project folder (in File Explorer, right-click the folder → **Open in Terminal**) and run one of these:

| | |
|---|---|
| `npm run publish:test` | puts the change on the test site so you can check it. Production is not touched. |
| `npm run publish:production` | updates the production site (arborviewcapital.com once the domain moves). |

The address of each site is printed at the end of the publish.

**The check:** every publish checks the content first. If something is missing (a logo, a year on a metric, a leftover `[placeholder]`), the test site still updates and the window lists what's missing. `OPEN-ITEMS.md` has the same list. A production publish stops before uploading anything until that list is empty.

**Undo:** SharePoint keeps earlier versions of every file (right-click the file → **Version history**). Restore the old version, then publish again.

## Two rules for the `.yaml` files

1. **Indentation is spaces, lined up exactly** with the line above. Copy an existing entry and change the values.
2. **Put "quotes" around text that contains a colon (:)** or starts with `[` or `#`.
   `description: "Cultured dairy: cottage cheese and sour cream."`

If you break one of these, the build log says which file and which line.

---

## Add a company

1. Open `content/companies.yaml` and copy an existing active company, including the `- name:` line.
2. Paste it at the end of the active list and change the values:

```yaml
- name: Example Energy
  slug: example-energy
  focus: climate
  status: active
  description: Grid-scale batteries for rural cooperatives.
  description_reviewed: true
  website: https://www.exampleenergy.com/
  themes: [mitigate]
  sdgs: [7, 13]
```

3. Upload the company's files, named with the slug exactly:
   - `content/logos/companies/example-energy-color.svg`
   - `content/logos/companies/example-energy-white.svg`
   - `content/images/companies/example-energy.jpg`: a photo at least 1600 px wide, with no text or logos in it

Until a logo arrives, the tile shows the company name in type. Until a photo arrives, there's no hover photo, but the tile still links to the company's website. Leave out `sdgs:` until the goal numbers are confirmed.

Company logos can also use `.png`, `.webp`, `.jpg`, or `.jpeg`, with the same `-color` / `-white` filename suffix. SVG is preferred when an authentic vector original exists; keep raster artwork in its original format instead of wrapping it in an SVG. The loader prefers SVG when more than one format is present. Sources, dimensions, and research notes for the portfolio logos are in `content/logos/companies/sources.json`; unselected historical references are in `research/portfolio-logos/`.

The portfolio presents logos in the website's green (`--color-primary`) using CSS masks. Optional `<slug>-mark` assets override the original artwork for this presentation; these remove secondary slogans or badges and preserve transparent lettering. `node scripts/prepare-portfolio-marks.mjs` regenerates the four simplified SVG masks. Envocore, Drexel and Kite Hill masks contain their original raster artwork with SVG clipping; they are not vector redraws. The supplied transparent Soli PNG is used directly. Originals remain available as `-color` assets.

## Mark a company exited

In `content/companies.yaml`, change `status` to `exited` and add an `exit:` line. Acquirer and year are optional.

```yaml
- name: Example Energy
  slug: example-energy
  focus: climate
  status: exited
  exit: { type: acquired, acquirer: Big Utility Co, year: 2027 }
  website: https://www.exampleenergy.com/
```

Use `type: ipo` for an IPO. The company moves from Portfolio to Exited on its focus-area page and drops off the Home grid.

## Refresh the year's impact numbers

Open `content/impact-metrics.csv`. It opens in Excel. Each row is one figure:

| scope | focus | label | value | unit | year | featured |
|---|---|---|---|---|---|---|
| portfolio | climate | Water saved | 31.2B | gallons | 2026 | true |
| kite-hill | climate | Water saved | 270M | gallons | 2026 | true |

- **scope**: `portfolio` for a portfolio total, or a company slug for one company.
- **featured**: `true` shows it. Portfolio totals show on the focus-area Impact section. For a company, the first featured row shows on its card (one per company).
- **year** is required. Every figure on the site shows its year.

To refresh: change the value and year on each row, or add new rows and set the old ones to `false`. Save as **CSV (Comma delimited)** when Excel asks.

## Add a news post

Create a new file in `content/news/` named `YYYY-MM-DD-short-title.md`, for example `2027-03-04-example-energy-raises-series-b.md`:

```markdown
---
title: Example Energy raises $40M Series B
date: 2027-03-04
author: Kristy Shea
companies: [example-energy]
source_url: https://www.businesswire.com/news/example
summary: Arborview led the round, joined by existing investors.
---
Body text goes here. A blank line starts a new paragraph.

**Bold**, *italic*, and [links](https://example.com) work like this.
```

The post appears on `/news`, at `/news/example-energy-raises-series-b`, and on About if it's among the four most recent. To add an image, upload it to `public/media/news/` and write `![Description of the image](/media/news/file-name.jpg)`.

## Change a bio

Open `content/team.yaml`, find the person, and edit the text under `bio: |`. Keep every line of the bio indented by four spaces. A blank line starts a new paragraph.

```yaml
- name: Kristy Shea
  slug: kristy-shea
  title: Principal
  tier: principal
  order: 5
  photo: kristy-shea.jpg
  linkedin: https://www.linkedin.com/in/example/
  bio: |
    Kristy sources and evaluates new investments.

    Before Arborview, she worked at ...
```

To change a photo, upload a square image to `content/images/team/` and put its file name after `photo:`. People with `tier: venture-partner` appear in the text-only row below the photo grid.

---

## Other files

| File | What it holds |
|---|---|
| `content/firm.md` | Mission, firm summary, partnership approach, impact paragraph, site description |
| `content/focus-areas/*.md` | Each focus area's name, URL, thesis, themes and approach. To rename one, change `name` and `slug` and add the old slug to `previous_slugs`; old links will redirect. |
| `content/network.yaml` | Network organizations. Logos go in `content/logos/network/<slug>.svg`. |
| `content/reports.yaml` | Impact reports. PDFs go in `public/reports/`. |
| `content/pages/terms.md`, `privacy.md` | Terms and Conditions, Privacy Policy |
| `content/open-decisions.yaml` | Decisions still open. Delete a line once it's settled. |
| `content/approved-placeholders.yaml` | Bracketed placeholders approved to go live |
| `brand/tokens.css` | Brand colors and fonts |
| `brand/logo.svg` | The Arborview logo |
| `brand/sdg/sdg-01.svg` … `sdg-17.svg` | Official UN SDG icons |
