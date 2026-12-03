// The docs collection from igniteui-astro-components, over src/content/<lang>/
// (astro.config.ts sets DOCS_SOURCE_PATH for the build's language).
import { createDocsCollection } from 'igniteui-astro-components/content';

export const collections = {
  docs: createDocsCollection(process.env.DOCS_SOURCE_PATH),
};
