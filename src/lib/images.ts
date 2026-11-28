// Maps content-relative paths (e.g. "images/team/karl-khoury.jpg") to files Vite can serve.
import type { ImageMetadata } from 'astro';

const photos = import.meta.glob<{ default: ImageMetadata }>('/content/images/**/*.{jpg,jpeg,png,webp}', { eager: true });
const urls = import.meta.glob<string>('/content/logos/**/*.{svg,png,jpg,jpeg,webp}', { eager: true, query: '?url', import: 'default' });
const raw = import.meta.glob<string>('/brand/**/*.svg', { eager: true, query: '?raw', import: 'default' });

export const photo = (rel?: string | null) => (rel ? photos[`/content/${rel}`]?.default : undefined);
export const assetUrl = (rel?: string | null) => (rel ? urls[`/content/${rel}`] : undefined);
export const brandSvg = (rel: string) => raw[`/${rel}`];
