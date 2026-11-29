import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://arborviewcapital.com',
  trailingSlash: 'never',
  build: { format: 'file' },
  // /news redirects to /about#news, so it stays out of the sitemap.
  integrations: [sitemap({ filter: (page) => !/\/news\/?$/.test(page) })],
});
