# Indigo.Design help

The help at **www.infragistics.com/products/indigo-design/help** (English) and
**jp.infragistics.com/products/indigo-design/help** (Japanese), built with Astro and
[`igniteui-astro-components`](https://www.npmjs.com/package/igniteui-astro-components),
the same package as the Ignite UI docs and the API docs. Page addresses are unchanged.

This repository was `IgniteUI/indigo-design-docfx`, the DocFX build of the same help; the move to
Astro replaced it, and the repository is renamed `IgniteUI/indigo-design-documentation`. The DocFX
history stays in git.

The page shell (sidebar, contents, search, breadcrumb, callouts) comes from the package. The
Infragistics header and footer come from the marketing site's export, kept as a snapshot in
`ig-chrome/`.

## Run it

```bash
npm ci
npm run dev                  # English, http://localhost:4321/products/indigo-design/help/getting-started
npm run dev:jp               # Japanese
npm run build:staging:en     # or build:production:en, build:staging:jp, build:production:jp → dist/<lang>
npm run preview              # serves dist/en the way S3 + CloudFront will (preview:jp for Japanese)
npm run check:built          # every internal and relative link and image resolves, with exact case
```

## Where things are

| Path | What |
|---|---|
| `src/content/en/`, `src/content/jp/` | The pages, one `.mdx` per page. The URL is the file path: `components/combo.mdx` → `/products/indigo-design/help/components/combo` |
| `src/content/<lang>/toc.json` | The sidebar: `header: true` items are the sections, `new` / `updated` add a badge |
| `src/config/site.<lang>.json` | The three docs-bar links (How to Buy, Sign In, Sign Up For Free) and the GTM container per environment |
| `src/images/shared/` | The image sources, used by both languages (1,117 files, 54 MB). Paths are lower-case (S3 is case-sensitive) |
| `src/images/jp/` | The Japanese screenshots that differ from the English ones; they win in the Japanese build |
| `src/pages/` | The page route, the sitemap, the help root (redirects to getting-started) and the 404 page |
| `src/components/` | The docs bar and the per-page head (canonical, hreflang, JSON-LD) |
| `integrations/indigo-site.ts` | Resolves `@images/…` (Japanese override first), sets `<html lang>`, puts the GTM `<noscript>` right after `<body>`, adds the Japanese banner, and works around the package gaps below |
| `ig-chrome/` | The header/footer snapshot (`staging/`, `production/`) |
| `scripts/` | The preview server, the built-site check, the chrome sync, the deploy's prune plan |

### Writing a page

Front matter is `title`, `description` and `keywords`. Links to other pages are
`/components/combo` (no base path, no `.md`).

Images are Astro `<Image>` imports, as in the Ignite UI docs. The build writes them as WebP at 1x
and 2x; keep only the high-resolution (`@2x`) source in `src/images/shared/`, lower-case:

```mdx
import { Image } from 'astro:assets';
import img1 from '@images/combo_demo@2x.png';

<Image src={img1} densities={[1, 2]} width={Math.round(img1.width / 2)} alt="The combo's dropdown open" class="responsive-img" />
```

An animated GIF stays a plain `<img src={gif.src} width={…} height={…} />` (Astro doesn't convert
animated GIFs). A callout:

```mdx
import DocsAside from 'igniteui-astro-components/components/mdx/DocsAside.astro';

<DocsAside type="note">
Make sure the Size variant matches the Grid.
</DocsAside>
```

`type` is `note`, `info` or `warning`. MDX needs `<br />` (not `<br>`), `style={{ textAlign: "center" }}`
(not `style="…"`), and `\{` for a literal brace in text.

### Known content issues

- 2,218 images have no `alt` text (`alt=""` now), as on the DocFX site; they need a writer.
- `sync-themes-plugin` exists only in Japanese, so it has no `hreflang` alternates
  (`src/components/PageHead.astro` adds them only for pages in both languages).

Use inline links to other pages (`[text](/prototyping/workspaces)`): the link plugin doesn't
rewrite reference-style definitions (`[id]: page.md`), and `check:built` reports any link to a
`.md` file.

### Dev server speed

The sidebar, search and "On this page" are web components. The package hides them until their
script has run (`:not(:defined) { opacity: 0 }`), so until then a page shows only its header, docs
bar and text. Three things made that wait long in dev, all fixed in `astro.config.ts`:

- `igniteui-webcomponents` was served as ~1,100 separate files (the package imports it from raw
  `.astro` files, which Vite doesn't scan): it is pre-bundled (`optimizeDeps.include`).
- Astro's page-transition modules were found only on the first request, so Vite re-bundled and
  reloaded the page: they are pre-bundled too.
- Vite held the first request ~3 seconds while it scanned the project: `optimizeDeps.noDiscovery`.
  A new client-side dependency must now be added to `optimizeDeps.include` by hand.

A page now appears complete in under a second. The first page after `npm run dev` still takes
about 4 seconds (the package's Sass theme compiles once per server start). Built pages show the
sidebar in about 0.5 seconds.

## Hosting: S3 and CloudFront

`build.format: 'directory'` and `trailingSlash: 'never'`, as the main site:
`getting-started/index.html` is served at `/products/indigo-design/help/getting-started` by the
CloudFront index-rewrite function.

`.github/workflows/deploy.yml` builds both languages and syncs each to
`s3://<bucket>/products/indigo-design/help/`: `vNext` → staging, `master` → production. **The
help must not share a bucket root with the marketing site**: that site's deploy runs
`aws s3 sync dist/ s3://<bucket> --delete` over the whole bucket and would delete this prefix.
It needs its own bucket or origin, and a CloudFront behaviour for `/products/indigo-design/help*`
(today that path goes to the old IIS server). The secrets it needs are listed at the top of the
workflow; until they are set, it builds without deploying. Each language deploys only to its own
bucket. Fingerprinted files (`_astro/`, `_ig-chrome/`, Pagefind's index, fragments and
`.pf_meta`) go up first, HTML last, so a deploy never removes a file that a cached page or search
index still uses. Fingerprinted files a build no longer uses are deleted a week after that build (`scripts/prune-plan.mjs`, state in `s3://<bucket>/_deploy-state/`). Only `master` and `vNext` deploy, one deploy per environment at a time.

### Redirects

Redirects live only in CloudFront, never in this repo. The pages have no `.html` addresses, and
App Builder's old help pages are redirected by App Builder's own rules (to www.appbuilder.dev). Two
rules, 301, on www and jp.infragistics.com alike:

| From | To |
|---|---|
| `/products/indigo-design/help`, `…/help/`, `…/help/index` | `/products/indigo-design/help/getting-started` |
| `/indigo-docfx/<page>` (the old physical folder, which also served every page) | `/products/indigo-design/help/<page>` |

The help root also has a page of its own, `src/pages/index.astro`, so that `npm run dev` and
`npm run preview` open Getting Started without CloudFront.

## The header and footer

`igChrome()` renders `ig-chrome/production` for production builds and `ig-chrome/staging`
otherwise. `ig-chrome/staging` starts as a copy of production; astro-staging is reachable only
from the office.

To keep them current, the marketing site's deploy has to open the sync pull requests here.
That means adding this repository to the `sync-chrome` matrix in Marketing-Infragistics
`.github/workflows/deploy.yml`, and installing the chrome-sync GitHub App on it:

```yaml
          - owner: IgniteUI
            repo: indigo-design-documentation
            base: vNext
```

By hand: `npm run chrome:sync:production` (and `chrome:sync:staging` from the office network).

**Japanese pages use the English header and footer.** For Japanese builds the package would skip
the export and fetch `jp.infragistics.com/navigation`, which now returns 404 (the live Japanese
Ignite UI docs have no header because of it). So `astro.config.ts` passes `navLang: 'en'` to the
package for both languages; the page language (`<html lang="ja">`, labels, banner) comes from
`DOCS_LANG`.

Cookie consent (English): the deny-all default, `consent-bootstrap.js`, GTM, then the banner,
as Marketing-Infragistics `docs/CONSENT-EMBEDDING.md` describes, loaded from www in every build,
local ones included (astro-staging answers only on the office network). The footer's Cookie Settings
button is enabled. **Japanese pages load GTM (the Japanese container) with no consent engine,** as
the DocFX site did. Its tags fire, the Twitter pixel among them, and the footer's Cookie Settings
link stays hidden. Whether Japanese should load the www consent engine too is open.

Analytics: moving between pages doesn't reload the page (Astro's ClientRouter), so each one is
reported to GTM as `{ event: 'trackSPAPageview', pagePath, pageTitle }`, the event the DocFX site
sent for the same case; the containers' existing triggers keep working.

## Security

- `npm audit` is clean. `igniteui-theming` 29 depends on a `zod` with a known memory-exhaustion
  bug (GHSA-mrhx-c7xc-m3w5), used only by its MCP server, which this site never runs; an
  `overrides` entry in `package.json` puts it on a fixed `zod` 4. Drop it once
  `igniteui-astro-components` allows a newer `igniteui-theming`.
- Third-party actions are pinned to a commit (`aws-actions/configure-aws-credentials`).
- CodeQL flags `scripts/chrome-sync.mjs` for writing fetched data to files
  (`js/http-to-file-access`). That is its job: it writes the marketing site's header and footer
  after validating them with the package's `parseFragment()`. The same alerts are dismissed as
  "won't fix" in `api-docs` and `igniteui-documentation`.

## Gaps in igniteui-astro-components 1.8.1 this project works around

Each workaround is in `integrations/indigo-site.ts` or `src/styles/indigo.css`. Each can go once
the package is fixed.

1. `createDocsSite()` / `siteMetaIntegration()` inject `/[...slug]` and `/sitemap.xml` from a
   `routes/` folder the package doesn't ship, so a standalone site fails to build. Here the routes
   are in `src/pages/`, and `withoutInjectedRoutes()` drops the injected ones.
2. The virtual `site-meta` module lacks the `packages` and `selectedPackage` exports that
   `DocsSubHeader` imports. `withoutInjectedRoutes()` adds them.
3. `pagefind` and `gray-matter` are imported but not declared as dependencies. They are listed
   in this project's `package.json`.
4. `DocsLayout` always writes `<html lang="en">`. The build sets `ja` for Japanese.
5. `DocsLayout` shows the Ignite UI logo on every page unless the platform is WinUI or Uno. It is
   hidden with CSS.
6. The docs bar is 24px wider than a phone screen (width 100% plus padding). Fixed with
   `box-sizing` in CSS.
7. The docs-bar product links are commented out in `DocsSubHeader`. `IndigoSubHeader` uses the
   `search` slot to add them.
8. The divider and image-path rewrites in `remark-html-transforms` only reach `.md` HTML, not MDX,
   and the base-path rewrite isn't exported. Not needed here: images are `<Image>` imports and the
   divider is styled in `src/styles/indigo.css`.
9. The search, filter and "On this page" labels are English in Japanese builds, as on the live
   Japanese docs.
10. `buildSidebarFromToc()` sets a single `badge`, but the sidebar renders `badges`, so no
    New/Updated badge showed. `astro.config.ts` converts them. Section headings (Styling,
    Components, Patterns) get no badge: the sidebar only draws them on pages.
11. `navLang: 'jp'` makes `DocsLayout` fetch the legacy Japanese header from
    `jp.infragistics.com/navigation` (now 404) instead of rendering the export. Here `navLang` is
    always `'en'`. In the package, dropping the `navLang !== 'jp'` check in `DocsLayout.astro`
    (and the `navLang === 'jp'` in `createDocsSite`'s `legacyChrome`) would fix every Japanese docs site.
12. The package doesn't reset `<body>`: the browser's 8px margin left a white band around the
    header, docs bar and footer, and the default font is Times New Roman. `src/styles/indigo.css`
    sets `margin: 0` and the package font.
13. In dev, `igniteui-webcomponents` isn't pre-bundled (it's imported from raw `.astro` files),
    so a page loads ~1,100 modules. `optimizeDeps.include` in `astro.config.ts` fixes it; the
    package could add it in `createDocsSite()`.

Also carried over from the DocFX template: the Japanese promo banner before the third `h2` of a
page (`ctaBanner` in `astro.config.ts`), and Japanese callout titles (情報, 警告).
