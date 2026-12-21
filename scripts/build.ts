// Prepares the site for one Barynt release; `astro build` then builds it.
//
//   BARYNT_VERSION=1.0.2 bun run build     # a given release
//   bun run build                          # the newest published release
//
// Everything version-bound comes from that release:
// - the start page (src/template.html → public/index.html): the version in
//   the header, footer and commands, the "Latest release" widget and the
//   release notes page, read from releases/<version>.md (+ .de.md) at the tag
//   v<version> of the Barynt repository — the same files the app shows. Their
//   images are copied next to it (public/releases/assets/…), and a release
//   that ships the installer (install.sh as a release asset) gets its links.
// - the docs: Barynt's docs/guide/ at that tag → .barynt/docs/guide/, which
//   Starlight reads. A tag from before the docs moved there falls back to
//   DOCS_REF (default main). BARYNT_DOCS_DIR skips the download and uses a
//   local folder instead.

import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, posix } from "node:path";
import { marked } from "marked";
import { siteFooter } from "../src/footer.mjs";
import { missingOperator } from "../src/legal.mjs";

const REPO = process.env.BARYNT_REPO || "barynt-dev/barynt-web";
const NOTES_SHOWN = 5;
const SEMVER = /^\d+\.\d+\.\d+$/;

const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "barynt-homepage" };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

interface GhRelease { tag_name: string; draft: boolean; prerelease: boolean; published_at: string; html_url: string; assets: { name: string; browser_download_url: string }[] }
interface Installer { script: string; sums?: string; signature?: string }
interface Note { version: string; date: string; url: string; en: string; de: string; summaryEn: string; summaryDe: string; installer?: Installer }

async function gh<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${path}: ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

async function rawRes(tag: string, path: string): Promise<Response | null> {
  const res = await fetch(`https://raw.githubusercontent.com/${REPO}/${tag}/${path}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`raw ${tag}/${path}: ${res.status}`);
  return res;
}
const raw = async (tag: string, path: string) => (await rawRes(tag, path))?.text() ?? null;

/** The installer's download links, when the release ships one. */
function installerOf(r: GhRelease): Installer | undefined {
  const url = (name: string) => r.assets.find((a) => a.name === name)?.browser_download_url;
  const script = url("install.sh");
  return script ? { script, sums: url("SHA256SUMS"), signature: url("install.sh.sigstore.json") } : undefined;
}

const cmp = (a: string, b: string) => {
  const [x, y] = [a.split(".").map(Number), b.split(".").map(Number)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

/** The hand-written part of a notes file, like the app shows it: without the
 *  heading, HTML comments and the generated changes block. Images under
 *  releases/assets/ are served by the site itself (collected into `images`),
 *  other relative links point at the tag's files. */
function prepare(md: string, version: string, images: Set<string>): { html: string; summary: string } {
  const body = md
    .replace(/<!--\s*changes:start\s*-->[\s\S]*?<!--\s*changes:end\s*-->/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^#\s.*\n/m, "")
    .replace(/\]\((?!https?:|#|\/)(?:\.\/)?(assets\/[^)\s]+)/g, (_, path: string) => {
      if (path.includes("..")) return `](https://raw.githubusercontent.com/${REPO}/v${version}/releases/${path}`;
      images.add(path);
      return `](releases/${path}`;
    })
    .replace(/\]\((?!https?:|#|\/|releases\/assets\/)(\.\/)?/g, `](https://raw.githubusercontent.com/${REPO}/v${version}/releases/`)
    .trim();
  const summary = (body.match(/^\*\*(.+?)\*\*/m)?.[1] ?? "").replace(/\.$/, "");
  return { html: marked.parse(body, { async: false }) as string, summary };
}

async function main() {
  const releases = (await gh<GhRelease[]>(`/repos/${REPO}/releases?per_page=30`))
    .filter((r) => !r.draft && !r.prerelease && SEMVER.test(r.tag_name.replace(/^v/, "")));
  if (!releases.length) throw new Error(`No published releases in ${REPO}.`);

  const wanted = (process.env.BARYNT_VERSION || "").trim().replace(/^v/, "");
  const version = wanted || releases.map((r) => r.tag_name.replace(/^v/, "")).sort(cmp).at(-1)!;
  if (!SEMVER.test(version)) throw new Error(`Not a version: ${version}`);
  if (!releases.some((r) => r.tag_name === `v${version}`)) throw new Error(`v${version} isn't a published release of ${REPO}.`);

  // The release itself and the ones before it, newest first.
  const shown = releases
    .filter((r) => cmp(r.tag_name.slice(1), version) <= 0)
    .sort((a, b) => cmp(b.tag_name.slice(1), a.tag_name.slice(1)))
    .slice(0, NOTES_SHOWN);

  const notes: Note[] = [];
  const images: { tag: string; path: string }[] = [];
  for (const r of shown) {
    const v = r.tag_name.slice(1);
    const [en, de] = await Promise.all([raw(r.tag_name, `releases/${v}.md`), raw(r.tag_name, `releases/${v}.de.md`)]);
    if (!en) { console.warn(`! ${r.tag_name} has no releases/${v}.md — skipped`); continue; }
    const own = new Set<string>();
    const pe = prepare(en, v, own), pd = de ? prepare(de, v, own) : { html: "", summary: "" };
    for (const path of own) images.push({ tag: r.tag_name, path });
    notes.push({ version: v, date: r.published_at, url: r.html_url, en: pe.html, de: pd.html, summaryEn: pe.summary, summaryDe: pd.summary, installer: installerOf(r) });
  }

  const latest = notes.find((n) => n.version === version);
  const titleEn = latest?.summaryEn ? `${version}: ${latest.summaryEn}` : `Barynt ${version}`;
  const titleDe = latest?.summaryDe ? `${version}: ${latest.summaryDe}` : `Barynt ${version}`;
  const data = { version, title: { en: titleEn, de: titleDe }, dict: { [titleEn]: titleDe }, notes };

  // `<` escaped so nothing in the notes can close the surrounding <script>.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  let page = await readFile(new URL("../src/template.html", import.meta.url), "utf8");
  const tokens = await readFile(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
  const footerCss = await readFile(new URL("../src/styles/footer.css", import.meta.url), "utf8");
  page = page
    .replace("/*__TOKENS__*/", () => tokens)
    .replace("/*__FOOTER_CSS__*/", () => footerCss)
    .replace("<!--__FOOTER__-->", () => siteFooter({ version: "__VERSION__", start: true }))
    .replace(/\/\*__RELEASE_DATA__\*\/[\s\S]*?\/\*__END__\*\//, () => json)
    .replaceAll("__RELEASE_TITLE__", escapeHtml(titleEn))
    .replaceAll("__VERSION__", version);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="barynt-version" content="${version}">
${headTags()}
<style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
</head>
<body>
${page}
</body>
</html>
`;
  await writeFile("public/release.json", JSON.stringify({ version, title: data.title, notes: notes.map((n) => ({ version: n.version, date: n.date, url: n.url })) }, null, 2));
  await mkdir(".barynt", { recursive: true });
  await writeFile(".barynt/release.json", JSON.stringify({ version }));
  await rm("public/releases", { recursive: true, force: true });
  // The notes' images, from the tag that ships them.
  for (const { tag, path } of images) {
    const res = await rawRes(tag, `releases/${path}`);
    if (!res) { console.warn(`! ${tag} has no releases/${path}`); continue; }
    const out = `public/releases/${path}`;
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, new Uint8Array(await res.arrayBuffer()));
  }
  if (process.env.SITE_CNAME) await writeFile("public/CNAME", `${process.env.SITE_CNAME}\n`);
  await mkdir("public/.well-known", { recursive: true });
  await writeFile("public/.well-known/security.txt", securityTxt(new Date()));
  await copyFonts();

  let docs = "";
  let ref = "main";
  if (process.env.BARYNT_DOCS_DIR) {
    await rm(".barynt/docs", { recursive: true, force: true });
    await cp(process.env.BARYNT_DOCS_DIR, ".barynt/docs/guide", { recursive: true });
    if (existsSync(join(process.env.BARYNT_DOCS_DIR, "../dev"))) await cp(join(process.env.BARYNT_DOCS_DIR, "../dev"), ".barynt/docs/dev", { recursive: true });
    docs = `local ${process.env.BARYNT_DOCS_DIR}`;
  } else {
    const fallback = process.env.DOCS_REF || "main";
    if (await fetchDocs(`v${version}`)) docs = ref = `v${version}`;
    else if (await fetchDocs(fallback)) docs = ref = fallback;
    else throw new Error(`Neither v${version} nor ${fallback} has docs/guide/ in ${REPO}.`);
  }
  await fillMissingImages(".barynt/docs/guide");
  const dev = await prepareDevDocs(".barynt/docs/dev", ".barynt/docs/guide", ref);
  // Generated next to the committed media; Astro copies public/ into dist/.
  await writeFile("public/index.html", html);
  console.log(`Prepared Barynt ${version}: ${notes.length} release notes, ${images.length} images, docs from ${docs}${dev ? `, ${dev} developer pages` : ""}.`);
}

/** Extracts the paths matching `pattern` from .barynt/source.tar.gz. GNU tar
 *  (CI) needs --wildcards for a pattern; bsdtar (macOS) matches patterns by
 *  default and rejects the flag — so try GNU's form, then the plain one. */
function untar(pattern: string) {
  const args = ["tar", "-xzf", ".barynt/source.tar.gz", "-C", ".barynt", "--strip-components=1"];
  const gnu = Bun.spawnSync([...args, "--wildcards", pattern], { stderr: "pipe" });
  if (gnu.exitCode === 0) return gnu;
  return Bun.spawnSync([...args, pattern], { stderr: "pipe" });
}

/** docs/guide/ of the Barynt repository at `ref` → .barynt/docs/guide/. */
async function fetchDocs(ref: string): Promise<boolean> {
  const res = await fetch(`https://codeload.github.com/${REPO}/tar.gz/${ref}`, { headers });
  if (!res.ok) throw new Error(`Barynt at ${ref}: ${res.status}`);
  await rm(".barynt/docs", { recursive: true, force: true });
  await mkdir(".barynt", { recursive: true });
  await writeFile(".barynt/source.tar.gz", new Uint8Array(await res.arrayBuffer()));
  const tar = untar("*/docs/guide/*");
  // A tag from before docs/dev existed simply has none (tar's exit code says so).
  untar("*/docs/dev/*");
  await rm(".barynt/source.tar.gz");
  return tar.exitCode === 0 && existsSync(".barynt/docs/guide/_groups.json");
}

/** A picture missing from one language's folder (assets/en, assets/de) is
 *  copied over from the other one, so a forgotten translation never breaks a
 *  page. */
async function fillMissingImages(root: string) {
  const pages = (await readdir(root, { recursive: true })).filter((f) => /^(en|de)\//.test(f) && f.endsWith(".md"));
  for (const page of pages) {
    const text = await readFile(join(root, page), "utf8");
    for (const [, url] of text.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) {
      if (/^(https?:|\/)/.test(url) || !/assets\/(en|de)\//.test(url)) continue;
      const target = join(root, dirname(page), url);
      if (existsSync(target)) continue;
      const other = target.replace(/assets\/(en|de)\//, (_, l) => `assets/${l === "en" ? "de" : "en"}/`);
      if (!existsSync(other)) continue;
      await mkdir(dirname(target), { recursive: true });
      await cp(other, target);
      console.warn(`! ${page}: ${url} missing, using the other language's picture`);
    }
  }
}

/** The developer docs (docs/dev/, English only, plain Markdown for GitHub) →
 *  pages of the guide's collection: `en/development/<name>.md`, so they are
 *  served at /docs/development/<name>/ (and, as English with a notice, under
 *  /de/docs/development/). The title is the first heading, the description the
 *  first paragraph; links are rewritten (pages → site, everything else →
 *  GitHub at `ref`). Returns the number of pages. */
const DEV_ORDER = ["getting-started", "architecture", "data-model", "authentication", "permissions", "frontend", "backend-services", "api-and-mcp", "testing", "build-and-release", "contributing", "permissions-audit"];

async function prepareDevDocs(src: string, guide: string, ref: string): Promise<number> {
  if (!existsSync(src)) return 0;
  const out = join(guide, "en/development");
  await mkdir(out, { recursive: true });
  const github = `https://github.com/${REPO}/blob/${ref}/`;
  const rewrite = (url: string): string => {
    if (/^(https?:|mailto:|#|\/)/.test(url)) return url;
    const [path, hash] = url.split("#");
    const tail = hash ? `#${hash}` : "";
    if (!path.includes("/") && path.endsWith(".md")) return `/docs/development/${path === "README.md" ? "overview" : path.slice(0, -3)}/${tail}`;
    const target = posix.normalize(posix.join("docs/dev", decodeURIComponent(path)));
    const page = target.match(/^docs\/guide\/(en|de)\/(.+)\.md$/);
    if (page) return `${page[1] === "de" ? "/de" : ""}/docs/${page[2]}/${tail}`;
    if (target === "docs/guide" || target === "docs/guide/") return `/docs/${tail}`;
    return `${github}${target}${tail}`;
  };
  let count = 0;
  for (const file of (await readdir(src)).filter((f) => f.endsWith(".md"))) {
    const name = file === "README.md" ? "overview" : file.slice(0, -3);
    const lines = (await readFile(join(src, file), "utf8")).split("\n");
    const h1 = lines.findIndex((l) => l.startsWith("# "));
    const title = lines[h1].slice(2).trim();
    const rest = lines.slice(h1 + 1);
    // The first paragraph is the lead under the title (the site shows the
    // description there), so it leaves the body — unless it is too long for a
    // lead, then its first sentence stands in and the body keeps all of it.
    const start = rest.findIndex((l) => l.trim() !== "");
    const gap = rest.slice(start).findIndex((l) => l.trim() === "");
    const end = gap < 0 ? rest.length : start + gap;
    const plain = rest.slice(start, end).join(" ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[`*_]/g, "").replace(/\s+/g, " ").trim();
    const short = plain.length <= 300;
    const description = short ? plain : `${plain.split(/(?<=[.!?])\s/)[0]}`;
    const content = short ? [...rest.slice(0, start), ...rest.slice(end)] : rest;
    let fenced = false;
    const body = content.map((line) => {
      if (line.startsWith("```")) fenced = !fenced;
      return fenced || line.startsWith("```") ? line : line.replace(/\]\(([^)\s]+)\)/g, (_, url: string) => `](${rewrite(url)})`);
    }).join("\n");
    const order = name === "overview" ? 0 : DEV_ORDER.indexOf(name) + 1 || 99;
    await writeFile(join(out, `${name}.md`), `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description)}\nsidebar:\n  order: ${order}\n---\n${body}`);
    count++;
  }
  // The sidebar group: the guide's own _groups.json, plus this one before "project".
  const groupsFile = join(guide, "_groups.json");
  const groups = JSON.parse(await readFile(groupsFile, "utf8")) as Record<string, { en: string; de: string }>;
  const withDev: typeof groups = {};
  for (const [key, value] of Object.entries(groups)) {
    if (key === "project") withDev.development = { en: "Development", de: "Entwicklung" };
    withDev[key] = value;
  }
  if (!withDev.development) withDev.development = { en: "Development", de: "Entwicklung" };
  await writeFile(groupsFile, JSON.stringify(withDev, null, 2));
  return count;
}

/** `/.well-known/security.txt` (RFC 9116, BARY-276): where to report a
 *  vulnerability in Barynt: the same private GitHub form and policy every
 *  Barynt installation lists (`lib/security-txt.ts` in barynt-web). `Expires`
 *  is set from the build, 180 days ahead; the deploy workflow rebuilds once a
 *  month, so the file never runs out between releases. `Canonical` only
 *  with a custom domain (SITE_CNAME), the address the file is served at. */
function securityTxt(now: Date): string {
  const expires = new Date(now.getTime() + 180 * 86_400_000);
  expires.setUTCHours(0, 0, 0, 0);
  const lines = [
    `Contact: https://github.com/${REPO}/security/advisories/new`,
    `Expires: ${expires.toISOString().replace(".000Z", "Z")}`,
    `Policy: https://github.com/${REPO}/blob/main/SECURITY.md`,
    "Preferred-Languages: en, de",
  ];
  if (process.env.SITE_CNAME) lines.push(`Canonical: https://${process.env.SITE_CNAME}/.well-known/security.txt`);
  return `${lines.join("\n")}\n`;
}

/** Icons, canonical address and link-preview tags of the start page. The
 *  absolute ones (canonical, og:url, og:image) need the site's address, so
 *  they only appear when SITE_CNAME is set. */
function headTags(): string {
  const site = process.env.SITE_CNAME ? `https://${process.env.SITE_CNAME}` : "";
  const title = "Barynt: the issue tracker you host yourself";
  const description = "Boards, views, dashboards, roles, SSO, a REST API and an MCP server for AI assistants. One Docker image, open source, MIT.";
  return [
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
    '<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    '<meta name="theme-color" content="#0e1516">',
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Barynt">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    ...(site
      ? [
          `<link rel="canonical" href="${site}/">`,
          `<meta property="og:url" content="${site}/">`,
          `<meta property="og:image" content="${site}/og.png">`,
          `<meta property="og:image:width" content="1200">`,
          `<meta property="og:image:height" content="630">`,
          `<meta name="twitter:card" content="summary_large_image">`,
          `<meta name="twitter:image" content="${site}/og.png">`,
        ]
      : []),
  ].join("\n");
}

/** The site's two fonts, served from the site itself (no request to Google
 *  Fonts, see the privacy policy): Fontsource's variable fonts → public/fonts/,
 *  with fonts.css under the family names the styles use. The start page and
 *  the docs both link /fonts/fonts.css. Upright only, as before. */
async function copyFonts() {
  const fonts = [
    { pkg: "hanken-grotesk", family: "Hanken Grotesk" },
    { pkg: "jetbrains-mono", family: "JetBrains Mono" },
  ];
  await rm("public/fonts", { recursive: true, force: true });
  await mkdir("public/fonts", { recursive: true });
  let css = "/* Generated by scripts/build.ts from @fontsource-variable (SIL Open Font License). */\n";
  for (const { pkg, family } of fonts) {
    const dir = `node_modules/@fontsource-variable/${pkg}`;
    const source = await readFile(`${dir}/wght.css`, "utf8");
    css += source.replace(/font-family: '[^']+'/g, `font-family: '${family}'`).replace(/url\(\.\/files\//g, "url(./");
    for (const file of source.match(/[\w-]+\.woff2/g) ?? []) await cp(`${dir}/files/${file}`, `public/fonts/${file}`);
  }
  await writeFile("public/fonts/fonts.css", css);
}

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// The public site needs a complete legal notice (§ 5 DDG); stop before it goes out without one.
const missing = missingOperator();
if (missing.length) {
  if (process.env.SITE_CNAME) throw new Error(`src/legal.mjs: fill in ${missing.join(", ")} before publishing (legal notice, privacy policy).`);
  console.warn(`! src/legal.mjs: ${missing.join(", ")} still empty: the legal notice shows placeholders.`);
}

await main();
