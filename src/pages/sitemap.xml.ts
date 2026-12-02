import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

export const prerender = true;

// Every page of this language, on its own host (the DocFX sitemap used the www host for jp too).
export const GET: APIRoute = async ({ site }) => {
  const base = (site?.href ?? '').replace(/\/$/, '');
  const urls = (await getCollection('docs'))
    .map(({ id }) => `  <url><loc>${base}/${id.replace(/\.(md|mdx)$/i, '')}</loc></url>`)
    .sort()
    .join('\n');
  return new Response(`<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
