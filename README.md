# barynt-homepage

Start page and documentation ([Starlight](https://starlight.astro.build)) for [Barynt](https://github.com/barynt-dev/barynt-web),
the open-source issue tracker you host yourself. English and German.

The site is built for one Barynt release at a time. Everything that depends on
it comes from that release: the version in the header, footer and commands,
the "Latest release" widget and the release notes page (read from
`releases/<version>.md` and `.de.md` at the tag, the same files the app shows).

## How a release reaches the site

```
Barynt: Actions → Release (publish)
  → GitHub release vX.Y.Z, Docker image, Helm chart
  → repository_dispatch "barynt-release" { version: "X.Y.Z" } to this repo
barynt-homepage: "Build and deploy"
  → bun run build with BARYNT_VERSION=X.Y.Z: notes and docs/guide/ at vX.Y.Z → dist/
  → GitHub Pages
```

The dispatch is the last job of Barynt's `release.yml`. It needs the secret
`SITE_DISPATCH_TOKEN` in the Barynt repository: a fine-grained token for
`barynt-dev/barynt-homepage` with **Contents: read and write** (that's what
`repository_dispatch` requires). Without the secret the release still runs and
only skips this step.

## Setup (once)

1. Settings → Pages → Source: **GitHub Actions**.
2. Optional: a custom domain as the repository variable `SITE_CNAME`
   (Settings → Secrets and variables → Actions → Variables), e.g. `barynt.dev`.
3. In the Barynt repository: the secret `SITE_DISPATCH_TOKEN` (see above).

## Local

```sh
bun install
bun run build                        # newest Barynt release → dist/
BARYNT_VERSION=1.0.2 bun run build   # a given one
bun run preview                      # serve dist/ on port 4322
```

For a quick look while working (dev server with hot reload on port 4321,
docs from a local Barynt clone next to this repository, `../barynt-web`):

```sh
bun run dev:local                    # BARYNT_DOCS_DIR overrides the clone's path
bunx astro dev status | logs | stop  # the dev server runs in the background
```

Both servers listen on every interface, so they can be opened from another
machine by hostname (`http://devserver:4321`). Vite only answers known hosts:
`localhost` and `devserver`; add others with `DEV_ALLOWED_HOSTS=name1,name2`.

`scripts/build.ts` prepares the release (start page → `public/index.html`,
`/.well-known/security.txt` (RFC 9116) with a fresh `Expires`,
release images, Barynt's `docs/guide/` and `docs/dev/` at the tag → `.barynt/`), then
`astro build` builds everything into `dist/`. Set `GITHUB_TOKEN` if you hit
the API's rate limit.

Writing docs: they live in the Barynt repository (`docs/guide/`, see its
README). The developer docs (`docs/dev/`, English) become the **Development**
section: `scripts/build.ts` gives each page a title and lead and rewrites its
links (`prepareDevDocs`). To see your changes while you write, point the site at your clone:

```sh
BARYNT_DOCS_DIR=../Barynt/docs/guide bun run dev   # http://localhost:4321/docs/
```

## Where things are

| Path                           | What                                                                                                              |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `src/template.html`            | The start page and release notes: widgets, German dictionary. `__VERSION__` and the release data are filled in by the build |
| `scripts/build.ts`             | Picks the release, reads its notes, fills the template, fetches the docs                                          |
| `astro.config.mjs`             | Starlight for `/docs/` (and `/de/docs/`), from Barynt's `docs/guide/`                                             |
| `src/components/`              | Starlight overrides: the start page's top bar, the lead under the title, the edit link                            |
| `src/footer.mjs`               | The site's footer (start page, legal pages), styles in `src/styles/footer.css`; the docs show only the legal links |
| `src/plugins/`                 | GitHub alerts → callouts, `.md` links, image fallback between languages, `{{version}}`; the sidebar from `_groups.json` |
| `src/styles/barynt.css`        | Barynt's colours and type on Starlight                                                                            |
| `src/legal.mjs`, `src/pages/`  | Legal notice and privacy policy (`/impressum/`, `/privacy/`, German under `/de/`), layout in `src/layouts/Legal.astro` |
| `.github/workflows/deploy.yml` | Build and deploy on dispatch, by hand or on push                                                                  |
| `public/media/`                | Screenshots and videos of the app, copied into `dist/` as they are                                                |
| `scripts/capture/`             | Records `public/media/` from a running Barynt                                                                     |

The docs are read at the release tag. A tag from before `docs/guide/` existed
falls back to the branch in the repository variable `DOCS_REF` (default
`main`).

Search is one Pagefind index for the whole site, used by the docs' search and
by the start page's (⌘K / Ctrl K, or `/`; the same dialog as Starlight's). It
holds the docs plus one record per release (`barynt-site-search` in
`astro.config.mjs`, from `public/release.json`): a release is found by its
version only and leads to `/?lang=<en|de>#release-<version>`. The index exists
only in a build — `bun run build && bun run preview` to try it; `bun run dev`
has none.

### Translations

The docs are translated in Barynt (`docs/guide/de/`; English in `docs/guide/en/`). For the start page, English is the source. German lives in the `DE` dictionary at the end of
`src/template.html`, keyed by the English text. A new or changed English sentence
needs its German entry too, otherwise it stays English on the German page.
Commands and code (`curl …`, `barynt …`) are never translated. Release notes
aren't in the dictionary: they come in both languages from Barynt.

### Screenshots and videos

Real recordings of Barynt, in English and German, under `public/media/<lang>/`
(`.webp` screenshots, `.mp4` loops with a `.webp` poster). The page picks the
folder for the language it shows. They're recorded with Playwright from a
running Barynt with seed data, see `scripts/capture/README.md`; record again
when the app's look changes.

## Legal notice and privacy policy

`/impressum/` and `/privacy/` (German, the binding version, under `/de/`) are
pages of their own, not part of the docs: `src/pages/` with the start page's
top bar and footer (`src/layouts/Legal.astro`; the colours come from
`src/styles/tokens.css`, which the build also inlines into the start page).
They are linked from the site's footer, and under every docs page (`src/components/Footer.astro`). Name, address and e-mail come from `src/legal.mjs`; a build
with `SITE_CNAME` set (the deploy) **fails while one of them is empty**, so the
site never goes out without them. The privacy policy describes what the site
does: change it with the site (new third-party resources, analytics, a contact
form …) and bump `PRIVACY_UPDATED`.

The fonts (Hanken Grotesk, JetBrains Mono) are served from the site itself:
`scripts/build.ts` copies them from `@fontsource-variable/*` to
`public/fonts/`. Nothing on the site loads from another server; keep it that
way, or the privacy policy has to say so.

## Icons and link preview

`public/favicon.svg`, `favicon-32.png`, `apple-touch-icon.png` and `og.png`
(the 1200×630 picture shown when the link is shared) are made from Barynt's logo
and a screenshot by `scripts/brand-assets.mjs`; run it when either changes and
commit the result. The canonical address and the Open Graph tags appear when
`SITE_CNAME` is set (`barynt.dev`).
