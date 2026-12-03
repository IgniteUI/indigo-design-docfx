import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';

function htmlFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? htmlFiles(p) : e.name.endsWith('.html') ? [p] : [];
  });
}

export interface IndigoSiteOptions {
  /** Image folders for `@images/…` imports, highest precedence first (the jp overrides, then the shared set). */
  imageRoots: string[];
  /** The site's base path, e.g. /products/indigo-design/help. */
  base: string;
  /** The page language for <html lang> (DocsLayout always writes "en"). */
  htmlLang: string;
  /** An image banner placed before the third h2 of every article, as the Japanese DocFX site did. */
  ctaBanner?: { image: string; href: string };
  /** The GTM container whose <noscript> iframe goes right after <body> on every page. */
  gtmId?: string;
}

function insertCtaBanner(html: string, { image, href }: { image: string; href: string }): string {
  const main = html.search(/<main\b[^>]*data-pagefind-body/);
  if (main < 0) return html;
  const end = html.indexOf('</main>', main);
  let at = main;
  for (let i = 0; i < 3; i++) {
    at = html.indexOf('<h2', at + 1);
    if (at < 0 || (end > 0 && at > end)) return html;
  }
  const title = (html.match(/<title>([^<|]*)/)?.[1] ?? '').trim();
  const banner = `<div class="dfx-seo-banner" data-pagefind-ignore><a href="${href}"><img src="${image}" alt="${title} | CTA Banner" loading="lazy" style="width:100%"></a></div>`;
  return html.slice(0, at) + banner + html.slice(at);
}

const IMAGES = '@images/';

/**
 * Resolves `@images/<path>` (the imports the pages' <Image> tags use) to the first image root
 * that has the file, so a Japanese screenshot wins over the shared English one. A path found in
 * none resolves to the last root, so the build error names where the file belongs.
 */
function imagesAlias(roots: string[]) {
  return {
    name: 'indigo:images',
    enforce: 'pre' as const,
    resolveId(source: string) {
      if (!source.startsWith(IMAGES)) return null;
      const rel = source.slice(IMAGES.length);
      const hit = roots.find((root) => fs.existsSync(path.join(root, rel)));
      return path.join(hit ?? roots[roots.length - 1], rel);
    },
  };
}

/**
 * What igniteui-astro-components 1.8.1 doesn't do for this site: resolves the `@images/`
 * imports, sets <html lang>, and adds the Japanese promo banner. Images that are not imports
 * (only the ones whose file is missing) get the base path, so check-built can report them.
 */
export function indigoSite({ imageRoots, base, htmlLang, ctaBanner, gtmId }: IndigoSiteOptions): AstroIntegration {
  const prefix = base.replace(/\/$/, '');
  // DocsLayout has no slot at the start of <body>, where GTM wants its noscript tag.
  const gtmNoscript = gtmId
    ? `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${gtmId}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>`
    : '';
  return {
    name: 'indigo-site',
    hooks: {
      'astro:config:setup'({ updateConfig }) {
        updateConfig({ vite: { plugins: [imagesAlias(imageRoots)] } });
      },
      'astro:build:done'({ dir }) {
        for (const file of htmlFiles(fileURLToPath(dir))) {
          const html = fs.readFileSync(file, 'utf-8');
          let next = html
            .replace(/\bsrc="(\/images\/[^"]*)"/g, (_, u) => `src="${prefix}${u}"`)
            .replace(/<html lang="en"/, `<html lang="${htmlLang}"`);
          if (gtmNoscript && !next.includes('googletagmanager.com/ns.html')) next = next.replace(/<body[^>]*>/, (tag) => tag + gtmNoscript);
          if (ctaBanner) next = insertCtaBanner(next, ctaBanner);
          if (next !== html) fs.writeFileSync(file, next);
        }
      },
    },
  };
}

const SITE_META_ID = '\0virtual:docs-template/site-meta';
// DocsSubHeader imports these from site-meta, but siteMetaIntegration doesn't export them.
const MISSING_SITE_META = 'export const packages = [];\nexport const selectedPackage = undefined;\n';

type VitePluginLike = { name?: string; load?: (this: unknown, id: string) => unknown };

/**
 * Works around two gaps in siteMetaIntegration() in igniteui-astro-components 1.8.1:
 * it injects /[...slug] and /sitemap.xml from a routes/ folder the package doesn't
 * ship (src/pages/ provides them here), and its virtual site-meta module lacks
 * the `packages` and `selectedPackage` exports DocsSubHeader imports. Everything
 * else it does (the site-meta module, llms.txt, Pagefind) is kept.
 */
export function withoutInjectedRoutes(integration: AstroIntegration): AstroIntegration {
  const setup = integration.hooks['astro:config:setup'];
  if (!setup) return integration;
  return {
    ...integration,
    hooks: {
      ...integration.hooks,
      'astro:config:setup': (options) =>
        setup({
          ...options,
          injectRoute: () => {},
          updateConfig: (config) => {
            for (const plugin of (config.vite?.plugins ?? []) as VitePluginLike[]) {
              const load = plugin?.load;
              if (plugin?.name !== 'vite-plugin-docs-template-site-meta' || !load) continue;
              plugin.load = function (id: string) {
                const code = load.call(this, id);
                return id === SITE_META_ID && typeof code === 'string' && !code.includes('export const packages')
                  ? code + MISSING_SITE_META
                  : code;
              };
            }
            return options.updateConfig(config);
          },
        }),
    },
  };
}
