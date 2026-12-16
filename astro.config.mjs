// @ts-check
// The start page is plain HTML (src/template.html → public/index.html by
// scripts/build.ts); the docs under /docs/ are Starlight, read from Barynt's
// docs/guide/ at the release tag.
import { unified } from "@astrojs/markdown-remark";
import starlight from "@astrojs/starlight";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import * as pagefind from "pagefind";
import { githubAlerts, mdLinks, version } from "./src/plugins/markdown.mjs";
import { sidebarFrom } from "./src/plugins/sidebar.mjs";
import { DOCS_DIR, VERSION } from "./src/site.mjs";

/**
 * One search index for the whole site: the docs (as Starlight indexes them)
 * plus one record per release, so the search on the start page and in the
 * docs finds both. A release is found by its version only — its record holds
 * the number, not the notes — and leads to its page on the start page
 * (`/?lang=en#release-1-0-2`). Runs after Starlight's own indexing and writes over it.
 */
const siteSearch = {
  name: "barynt-site-search",
  hooks: {
    "astro:build:done": async ({ dir, logger }) => {
      const { notes = [] } = JSON.parse(await readFile("public/release.json", "utf8").catch(() => "{}"));
      const check = (r) => {
        if (r.errors.length) throw new Error(`Pagefind: ${r.errors.join(", ")}`);
        return r;
      };
      try {
        const { index } = check(await pagefind.createIndex());
        check(await index.addDirectory({ path: fileURLToPath(dir) }));
        for (const n of notes) {
          const day = n.date.slice(0, 10);
          for (const [language, label] of [["en", "Release notes"], ["de", "Release Notes"]]) {
            check(
              await index.addCustomRecord({
                // Pagefind keeps one record per URL, so the languages differ by `?lang=`.
                url: `/?lang=${language}#release-${n.version.replace(/\./g, "-")}`,
                content: `${label} ${n.version} (v${n.version}), ${day}`,
                language,
                meta: { title: `Changelog · ${n.version}` },
              }),
            );
          }
        }
        check(await index.writeFiles({ outputPath: fileURLToPath(new URL("./pagefind/", dir)) }));
        logger.info(`Search index: docs plus ${notes.length} releases.`);
      } finally {
        await pagefind.close();
      }
    },
  },
};

const SITE = process.env.SITE_CNAME ? `https://${process.env.SITE_CNAME}` : undefined;

export default defineConfig({
  site: SITE,
  // GitHub Pages leaves `_`-folders alone only with .nojekyll; a plain name is simpler.
  build: { assets: "astro" },
  // `dev` and `preview` listen on every interface, so the site can be opened from other machines
  // on the network (e.g. a dev server reached by its hostname). Extra names via DEV_ALLOWED_HOSTS.
  server: {
    host: true,
    allowedHosts: ["localhost", "devserver", ...(process.env.DEV_ALLOWED_HOSTS || "").split(",").filter(Boolean)],
  },
  redirects: { "/docs": "/docs/getting-started/intro/", "/de/docs": "/de/docs/getting-started/intro/" },
  markdown: { processor: unified({ remarkPlugins: [githubAlerts, mdLinks(DOCS_DIR), version(VERSION)] }) },
  vite: {
    plugins: [
      {
        // GitHub Pages serves public/index.html at `/`; `astro dev` doesn't.
        name: "barynt-start-page",
        configureServer(server) {
          server.middlewares.use((req, _res, next) => {
            if (req.url === "/" || req.url?.startsWith("/?")) req.url = `/index.html${req.url.slice(1)}`;
            next();
          });
        },
      },
    ],
  },
  integrations: [
    starlight({
      title: "Barynt Docs",
      favicon: "/favicon.svg",
      defaultLocale: "root",
      locales: { root: { label: "English", lang: "en" }, de: { label: "Deutsch", lang: "de" } },
      editLink: { baseUrl: "https://github.com/barynt-dev/barynt-web/edit/main/docs/guide/" },
      sidebar: sidebarFrom(DOCS_DIR),
      components: {
        Header: "./src/components/Header.astro",
        Sidebar: "./src/components/Sidebar.astro",
        MobileMenuFooter: "./src/components/MobileMenuFooter.astro",
        PageTitle: "./src/components/PageTitle.astro",
        EditLink: "./src/components/EditLink.astro",
        PageFrame: "./src/components/PageFrame.astro",
      },
      customCss: ["./src/styles/barynt.css"],
      head: [
        { tag: "link", attrs: { rel: "icon", href: "/favicon-32.png", sizes: "32x32", type: "image/png" } },
        { tag: "link", attrs: { rel: "apple-touch-icon", href: "/apple-touch-icon.png" } },
        { tag: "meta", attrs: { name: "theme-color", content: "#0e1516" } },
        ...(SITE
          ? [
              { tag: "meta", attrs: { property: "og:image", content: `${SITE}/og.png` } },
              { tag: "meta", attrs: { name: "twitter:image", content: `${SITE}/og.png` } },
              { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" } },
            ]
          : []),
        // Served from the site itself (scripts/build.ts → public/fonts/), not from Google Fonts.
        { tag: "link", attrs: { rel: "stylesheet", href: "/fonts/fonts.css" } },
      ],
    }),
    siteSearch,
  ],
});
