// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { satteri } from '@astrojs/markdown-satteri';
import {
  siteMetaIntegration,
  buildSidebarFromToc,
  igChrome,
  rehypeTableWrapper,
  rehypeHeadingAnchors,
  rehypePagefindIgnore,
} from 'igniteui-astro-components/integration';
import type { HeadEntry } from 'igniteui-astro-components/platform';
import { remarkMdLinks } from 'igniteui-astro-components/plugins/remark-md-links';
import { indigoSite, withoutInjectedRoutes } from './integrations/indigo-site.ts';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// DOCS_ENV: development | staging | production. DOCS_LANG: en | jp. One build per language.
const mode = (process.env.DOCS_ENV ?? 'development') as 'development' | 'staging' | 'production';
const lang = (process.env.DOCS_LANG ?? 'en') as 'en' | 'jp';
if (!['development', 'staging', 'production'].includes(mode)) throw new Error(`Invalid DOCS_ENV "${mode}"`);
if (!['en', 'jp'].includes(lang)) throw new Error(`Invalid DOCS_LANG "${lang}"`);

export const BASE = '/products/indigo-design/help';
const HOSTS = {
  en: { development: 'http://localhost:4321', staging: 'https://astro-staging.infragistics.com', production: 'https://www.infragistics.com' },
  jp: { development: 'http://localhost:4321', staging: 'https://astro-staging-jp.infragistics.com', production: 'https://jp.infragistics.com' },
};
const site = `${HOSTS[lang][mode]}${BASE}`;

const docsDir = path.join(ROOT, 'src', 'content', lang);
const siteConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'config', `site.${lang}.json`), 'utf-8'));
const gtmId: string = siteConfig.environment[mode].GTMContainerId;

// Read by the package's content helper and remark-md-links.
process.env.DOCS_SOURCE_PATH = docsDir;
process.env.DOCS_BASE = BASE;
process.env.DOCS_BUILD_MODE = mode;
process.env.DOCS_ENV = mode;
process.env.DOCS_LANG = lang;
// The project root, for components that read files: never the working directory.
process.env.INDIGO_ROOT = ROOT;
process.env.DOCS_HOSTS = JSON.stringify({ en: HOSTS.en[mode], jp: HOSTS.jp[mode] });

// Cookie consent before GTM, then GTM, then the banner (Marketing-Infragistics docs/CONSENT-EMBEDDING.md).
// Japanese has no consent engine yet (see README).
// Every build, local ones included, loads the consent files from www, which is reachable from
// anywhere (astro-staging answers only on the office network).
const consentHost = lang === 'en' ? 'https://www.infragistics.com' : null;
const consentHead: HeadEntry[] = consentHost
  ? [
      { tag: 'script', content: "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',functionality_storage:'denied',personalization_storage:'denied',security_storage:'granted',wait_for_update:500});" },
      { tag: 'script', attrs: { src: `${consentHost}/assets/consent/consent-bootstrap.js` } },
    ]
  : [];
const gtmHead: HeadEntry[] = [
  { tag: 'script', content: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');` },
  // Moving between pages swaps the page without a load (Astro's ClientRouter), so report each one
  // with the event the DocFX site sent for the same case (igniteui-docfx-template router.ts).
  {
    tag: 'script',
    content: "(function(){if(window.__igdSpaPageview)return;window.__igdSpaPageview=1;var first=true;document.addEventListener('astro:page-load',function(){if(first){first=false;return}(window.dataLayer=window.dataLayer||[]).push({event:'trackSPAPageview',pagePath:location.pathname,pageTitle:document.title})})})();",
  },
];
const consentUi: HeadEntry[] = consentHost
  ? [
      { tag: 'link', attrs: { rel: 'stylesheet', href: `${consentHost}/assets/consent/consent.css` } },
      { tag: 'script', attrs: { src: `${consentHost}/assets/consent/consent-banner.js`, defer: true } },
      // The footer's Cookie Settings button ships inert in a <template>; show it (§6 of the guide).
      { tag: 'script', content: "(function(){function u(){document.querySelectorAll('template[data-ig-chrome-optional=\"cookie-settings\"]').forEach(function(t){t.replaceWith(t.content.cloneNode(true))})}document.addEventListener('DOMContentLoaded',u);document.addEventListener('astro:page-load',u)})();" },
    ]
  : [];

// As igniteui-documentation does: the IG header scrolls away so it doesn't cover the
// sticky docs bar, and an open header dropdown closes on scroll.
const chromeHead: HeadEntry[] = [
  {
    tag: 'style',
    content: '[data-astro-transition-persist="global-nav-bar"]{position:relative!important}.igd-chrome header.nv{position:relative;top:auto}',
  },
  {
    tag: 'script',
    content: 'if(!window.__igdNavScrollClose){window.__igdNavScrollClose=1;addEventListener("scroll",function(){if(document.querySelector(\'.nv [data-nav-trigger][aria-expanded="true"]\'))document.body.dispatchEvent(new MouseEvent("click",{bubbles:true}))},{passive:true})}',
  },
];

// buildSidebarFromToc (1.8.1) sets a single `badge`, but the sidebar renders `badges`
// with the flag as the variant (as igniteui-documentation's own converter does).
type Entry = { badge?: { text: string }; badges?: { text: string; variant: string }[]; items?: Entry[] };
const withBadges = (entries: Entry[]): Entry[] =>
  entries.map(({ badge, ...e }) => ({
    ...e,
    ...(badge ? { badges: [{ text: badge.text, variant: badge.text.toLowerCase() }] } : {}),
    ...(e.items ? { items: withBadges(e.items) } : {}),
  }));
const sidebar = withBadges(buildSidebarFromToc({ tocPath: path.join(docsDir, 'toc.json'), docsDir }) as Entry[]);

export default defineConfig({
  site,
  base: BASE,
  trailingSlash: 'never',
  // S3 layout, as the main site: /x is served from /x/index.html by the CloudFront index rewrite.
  build: { format: 'directory' },
  compressHTML: true,
  // Default sharp service: the pages' <Image> imports are written as WebP at 1x and 2x.
  markdown: {
    processor: satteri({
      // The package's plugin is typed against an older satteri; it runs fine (createDocsSite does the same).
      mdastPlugins: [remarkMdLinks as never],
      hastPlugins: [rehypeTableWrapper, rehypeHeadingAnchors, rehypePagefindIgnore],
    }),
  },
  integrations: [
    // First, so its build step sets <html lang> before siteMetaIntegration's runs Pagefind,
    // which picks the search language (and Japanese word splitting) from that attribute.
    indigoSite({
      imageRoots: (lang === 'jp' ? ['jp', 'shared'] : ['shared']).map((d) => path.join(ROOT, 'src', 'images', d)),
      base: BASE,
      htmlLang: lang === 'jp' ? 'ja' : 'en',
      gtmId,
      // The Japanese DocFX template added this banner to every page with 3+ h2 headings.
      ...(lang === 'jp'
        ? { ctaBanner: { image: 'https://static.infragistics.com/marketing/Blog-in-content-ads/jp/indigo-design-transofrm-sketch-xd-01.gif', href: 'https://www.infragistics.com/products/indigo-design' } }
        : {}),
    }),
    withoutInjectedRoutes(
      siteMetaIntegration({
        title: lang === 'jp' ? 'Indigo.Design ヘルプ' : 'Indigo.Design Help',
        description: lang === 'jp' ? 'Indigo.Design のデザイン システム、プロトタイプ、コード生成のヘルプ。' : 'Help for the Indigo.Design design system, prototyping and code generation.',
        docsDir,
        sidebar,
        // Always 'en': for 'jp' DocsLayout skips the exported chrome and fetches the legacy
        // jp.infragistics.com/navigation, which is gone. Japanese pages use the English
        // header and footer. The page language comes from DOCS_LANG, not from this.
        navLang: 'en',
        mode,
        productLinks: siteConfig.links.map((l: { label: string; href: string }) => ({ label: l.label, href: l.href })),
        head: [
          ...consentHead,
          ...gtmHead,
          ...consentUi,
          ...chromeHead,
          { tag: 'link', attrs: { rel: 'icon', href: `${BASE}/favicon.ico`, type: 'image/x-icon' } },
        ],
      }),
    ),
    mdx(),
    // The marketing site's exported header and footer, for both languages.
    igChrome({ snapshot: path.join(ROOT, 'ig-chrome', mode === 'production' ? 'production' : 'staging') }),
  ],
  vite: {
    server: { fs: { strict: false } },
    // The package imports igniteui-webcomponents from raw .astro/.ts files, which Vite doesn't
    // scan at startup, so dev served it as ~1,100 separate modules and the sidebar, search and
    // contents stayed empty for seconds. Pre-bundled, it is one file. Dev only; builds bundle anyway.
    // Astro's page-transition modules are found only on the first request, which made Vite
    // re-bundle and reload the page; listing them avoids that reload. With everything listed,
    // Vite needn't scan the project first: the scan held the first page for ~3 seconds.
    optimizeDeps: {
      noDiscovery: true,
      include: [
        'igniteui-webcomponents',
        'astro/virtual-modules/transitions-events.js',
        'astro/virtual-modules/transitions-router.js',
        'astro/virtual-modules/transitions-swap-functions.js',
        'astro/virtual-modules/transitions-types.js',
      ],
    },
  },
});
