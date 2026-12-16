// The site's footer: the start page (scripts/build.ts puts it into
// src/template.html) and the legal pages (src/layouts/Legal.astro) render it
// from here, so it reads the same on both. The docs only carry the legal
// links (src/components/Footer.astro). Styles: src/styles/footer.css.
//
// On the start page it is written in English and translated in the browser
// by the page's DE dictionary (the German below matches it); its links are
// the page's own (#start, #releases), and /docs/… links get /de in front
// when the page is German. Elsewhere it is rendered in the page's language.

const DE = {
  "The open-source issue tracker you host yourself.": "Der Open-Source-Issue-Tracker, den du selbst hostest.",
  "MIT License": "MIT-Lizenz",
  Product: "Produkt",
  Overview: "Überblick",
  Docs: "Doku",
  "MCP server": "MCP-Server",
  "REST API": "REST-API",
  Project: "Projekt",
  License: "Lizenz",
  "Legal notice": "Impressum",
  Privacy: "Datenschutz",
  "Product names and logos are trademarks of their respective owners. Naming them implies no affiliation or endorsement.":
    "Produktnamen und Logos sind Marken ihrer jeweiligen Inhaber. Ihre Nennung bedeutet keine Verbindung und keine Billigung.",
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * @param {{ version: string, de?: boolean, start?: boolean }} opts
 *   `start`: for the start page (English, its own links, translated there).
 */
export function siteFooter({ version, de = false, start = false }) {
  const t = (s) => (de && !start ? (DE[s] ?? s) : s);
  const home = start ? "#start" : de ? "/?lang=de" : "/?lang=en";
  const releases = start ? "#releases" : `${home}#releases`;
  // The start page prefixes /de itself (click handler); elsewhere it is done here.
  const loc = (path) => (de && !start ? `/de${path}` : path);
  const ext = (href, label) => `<li><a href="${href}" target="_blank" rel="noopener">${esc(t(label))}</a></li>`;
  const link = (href, label) => `<li><a href="${href}">${esc(t(label))}</a></li>`;
  const col = (title, items) => `<div><h4>${esc(t(title))}</h4><ul>${items.join("")}</ul></div>`;
  return `<footer class="site-footer">
  <div class="wrap">
    <div class="about">
      <a class="brand" href="${home}"><svg><use href="#logo"/></svg>Barynt</a>
      <span>${esc(t("The open-source issue tracker you host yourself."))}</span>
      <span class="small">${esc(start ? `MIT License · v${version}` : `${t("MIT License")} · v${version}`)}</span>
      <span class="small">${esc(t("Product names and logos are trademarks of their respective owners. Naming them implies no affiliation or endorsement."))}</span>
    </div>
    ${col("Product", [link(home, "Overview"), link(loc("/docs/using-barynt/dashboards/"), "Dashboards"), link(loc("/docs/using-barynt/shortcuts/"), "Shortcuts"), link(releases, "Changelog")])}
    ${col("Docs", [link(loc("/docs/getting-started/install/"), "Installer"), link(loc("/docs/getting-started/compose/"), "Docker Compose"), link(loc("/docs/getting-started/helm/"), "Kubernetes"), link(loc("/docs/integrations/mcp/"), "MCP server"), link(loc("/docs/integrations/api/"), "REST API")])}
    ${col("Project", [ext("https://github.com/barynt-dev/barynt-web", "GitHub"), ext("https://github.com/barynt-dev/barynt-web/issues", "Issues"), ext("https://github.com/barynt-dev/barynt-web/blob/main/LICENSE", "License"), link(loc("/impressum/"), "Legal notice"), link(loc("/privacy/"), "Privacy")])}
  </div>
</footer>`;
}
