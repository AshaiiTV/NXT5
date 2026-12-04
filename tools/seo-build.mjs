import { escapeHtml, getMetadata, PUBLIC_METADATA, renderMetadata, SITE_ORIGIN } from "../src/seo/metadata.js";
import { getSocialLinks } from "../src/app/social-links.js";

export function resolveSeoConfig(env = process.env) {
  // Deployment URLs are never canonical. Fail rather than accidentally index a preview.
  if (env.PUBLIC_SITE_URL && env.PUBLIC_SITE_URL.replace(/\/$/, "") !== SITE_ORIGIN) {
    throw new Error(`PUBLIC_SITE_URL must be the canonical production origin ${SITE_ORIGIN}.`);
  }
  return { noindex: Boolean(env.CONTEXT && env.CONTEXT !== "production"), socialLinks: getSocialLinks(env) };
}

export function withMetadata(html, path, config) {
  if (!html.includes("<!--seo:start-->")) throw new Error("Missing SEO metadata marker in HTML template.");
  return html.replace(/<!--seo:start-->[\s\S]*?<!--seo:end-->/, () => `<!--seo:start-->\n    ${renderMetadata(getMetadata(path, config))}\n    <!--seo:end-->`);
}

export function sitemapXml(config) {
  const paths = config.noindex ? [] : Object.keys(PUBLIC_METADATA);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map(path => `  <url><loc>${escapeHtml(`${SITE_ORIGIN}${path}`)}</loc></url>`).join("\n")}\n</urlset>\n`;
}

export function robotsTxt(config) {
  // Do not Disallow private HTML: crawlers must be able to read its noindex.
  return `User-agent: *\nAllow: /\nDisallow: /.netlify/functions/\nDisallow: /api/\n${config.noindex ? "" : `\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`}`;
}

// Private routes share a static shell. A route whose own title differs from the
// sign-in shell gets a dedicated one, so the tab never flashes another page's title.
export const APP_SHELL = "app-shell.html";
export const WORKSPACE_SHELL = "workspace-shell.html";
export const ROUTE_SHELLS = { "/creer-un-compte": "app-shell-register.html", "/salle-de-draft": "app-shell-draft-room.html" };
export const shellFiles = () => [[APP_SHELL, "/connexion"], [WORKSPACE_SHELL, "/mon-equipe"], ...Object.entries(ROUTE_SHELLS).map(([path, file]) => [file, path])];
export const shellFor = (path, isAppPath) => ROUTE_SHELLS[path] || (isAppPath(path) ? WORKSPACE_SHELL : APP_SHELL);

// Keep existing CDN URLs usable by installed apps, historic emails and open tabs.
const BRAND = "/assets/brand/prisme";
const logoWidths = [320, 640, 1280];
const iconSizes = [16, 32, 48, 64, 128, 180, 192, 256, 512, 1024];
const brandAlias = (from, to) => [`${BRAND}/${from}`, `${BRAND}/${to}`];
export const RETIRED_BRAND_ASSETS = [
  ...["nxt5-neon-mono-640.png", "nxt5-prisme-mono-640.png", "nxt5-unified-mono-640.png"]
    .map(file => brandAlias(file, "nxt5-lueur-douce-interface-640.png")),
  ...["nxt5-neon", "nxt5-soude", "nxt5-cristal"].flatMap(prefix => [
    brandAlias(`${prefix}-source.png`, "nxt5-lueur-douce-source.png"),
    brandAlias(`${prefix}-interface-640.png`, "nxt5-lueur-douce-interface-640.png"),
    ...logoWidths.map(width => brandAlias(`${prefix}-${width}.webp`, `nxt5-lueur-douce-${width}.webp`)),
    ...[320, 640].map(width => brandAlias(`${prefix}-interface-${width}.webp`, `nxt5-lueur-douce-interface-${width}.webp`)),
  ]),
  ...["nxt5-soude", "nxt5-cristal"].flatMap(prefix =>
    ["", "-interface", "-clair", "-mono-nuit", "-mono-blanc"].map(suffix =>
      brandAlias(`${prefix}${suffix}.svg`, `nxt5-lueur-douce${suffix}.svg`))),
  ...["unified-icon", "soude-icon", "cristal-icon"].flatMap(prefix => [
    ...iconSizes.map(size => brandAlias(`${prefix}-${size}.png`, `lueur-douce-icon-${size}.png`)),
    brandAlias(`${prefix}-maskable-512.png`, "lueur-douce-icon-maskable-512.png"),
  ]),
  ...["favicon.svg", "cristal-favicon.svg", "lueur-douce-favicon.svg"].map(file => [`${BRAND}/${file}`, "/favicon.svg"]),
  ...["nxt5-unified-5", "cristal-cinq"].map(prefix =>
    brandAlias(`${prefix}-2048.png`, "lueur-douce-cinq-2048.png")),
  ...["nxt5-unified-5", "cristal-cinq", "lueur-douce-cinq"].flatMap(prefix =>
    [256, 512].map(size => brandAlias(`${prefix}-${size}.webp`, `lueur-douce-cinq-lisere-fin-${size}.webp`))),
  ...[[729, ""], [1458, "@2x"], [2187, "@3x"]].flatMap(([size, suffix]) => [
    brandAlias(`classic-poster${suffix}.webp`, `lueur-douce-cinq-lisere-fin-${size}.webp`),
    brandAlias(`cristal-cinq-${size}.webp`, `lueur-douce-cinq-lisere-fin-${size}.webp`),
    brandAlias(`lueur-douce-cinq-${size}.webp`, `lueur-douce-cinq-lisere-fin-${size}.webp`),
  ]),
  ...["monolithe-signature-3d", "monolithe-cristal"].flatMap(prefix =>
    [[960, 640], [1920, 1280]].map(([former, current]) =>
      brandAlias(`${prefix}-${former}.webp`, `nxt5-lueur-douce-${current}.webp`))),
  ...["monolithe", "monolithe-cristal-campagne"].flatMap(prefix =>
    [768, 1600].map(width => brandAlias(`${prefix}-${width}.webp`, `lueur-douce-${width}.webp`))),
  ["/assets/brand/nxt5-icone-3d-512.png", `${BRAND}/lueur-douce-icon-512.png`],
  ["/assets/brand/nxt5-icone-3d-256.webp", `${BRAND}/lueur-douce-cinq-lisere-fin-256.webp`],
  ["/assets/brand/nxt5-logo-3d.png", `${BRAND}/nxt5-lueur-douce-source.png`],
  ...[320, 640].map(width => [`/assets/brand/nxt5-logo-3d-${width}.webp`, `${BRAND}/nxt5-lueur-douce-${width}.webp`]),
];


export function redirectRules(privatePaths, dynamicPaths, isAppPath) {
  return [
    "# Generated by tools/prerender.mjs from public metadata and application routes.",
    // Exact production alias only: previews keep their own URLs and noindex.
    // With no query matcher/target, Netlify passes the original query through.
    `https://nxt5.netlify.app/* ${SITE_ORIGIN}/:splat 301!`,
    `http://nxt5.netlify.app/* ${SITE_ORIGIN}/:splat 301!`,
    "/index.html / 301!",
    "/inscription /creer-un-compte 301!",
    // Keep old team bookmarks and invitation queries on the canonical app route.
    "/equipes /mon-equipe 301!",
    "/equipes/ /mon-equipe 301!",
    ...Object.keys(PUBLIC_METADATA).filter(path => path !== "/").map(path => `${path}.html ${path} 301!`),
    ...privatePaths.filter(path => path !== "/inscription").flatMap(path => [`${path} /${shellFor(path, isAppPath)} 200`, `${path}/ /${shellFor(path, isAppPath)} 200`]),
    ...dynamicPaths.map(path => `${path}/* /${shellFor(path, isAppPath)} 200`),
    ...RETIRED_BRAND_ASSETS.map(([from, to]) => `${from} ${to} 200`),
    // Existing CDN assets and Netlify Functions are not shadowed (no force flag).
    "/* /404.html 404",
    "",
  ].join("\n");
}

export function robotsHeaders(config, privatePaths, dynamicPaths) {
  if (config.noindex) return "/*\n  X-Robots-Tag: noindex, follow\n";
  return [...new Set([...shellFiles().map(([file]) => `/${file}`), "/404.html", "/404", ...privatePaths.flatMap(path => [path, `${path}/`]), ...dynamicPaths.map(path => `${path}/*`)])]
    .map(path => `${path}\n  X-Robots-Tag: noindex, follow\n`).join("\n");
}
