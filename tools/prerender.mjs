import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createServer, loadEnv } from "vite";
import { WORKSPACE_SHELL, redirectRules, resolveSeoConfig, robotsHeaders, robotsTxt, shellFiles, sitemapXml, withMetadata } from "./seo-build.mjs";
import { verifySeoArtifacts } from "./verify-seo.mjs";

const config = resolveSeoConfig({ ...loadEnv("production", process.cwd(), ["PUBLIC_", "VITE_SOCIAL_"]), ...process.env });
const outputDir = resolve(process.argv[2] || "dist");
const template = await readFile(resolve(outputDir, "index.html"), "utf8");
const server = await createServer({ mode: "production", server: { middlewareMode: true, hmr: false }, appType: "custom" });
try {
  const { publicPaths, privatePaths: appPaths, dynamicPaths, demoShellPaths, isAppPath, render, renderWorkspaceLoading } = await server.ssrLoadModule("/src/seo/render.jsx");
  // Demo steps share the SPA shell rules (200 rewrite + noindex header) of private routes.
  const privatePaths = [...appPaths, ...demoShellPaths];
  for (const path of [...publicPaths, "/404"]) {
    const body = render(path);
    if (!body.includes("<h1")) throw new Error(`No visible h1 in prerendered page ${path}`);
    const html = withMetadata(template, path, config).replace('<div id="root"></div>', () => `<div id="root" data-prerendered="true" data-prerender-path="${path}">${body}</div>`);
    // HTML files use Netlify Pretty URLs, including nested public guide paths.
    const file = path === "/" ? "index.html" : `${path.slice(1)}.html`;
    await mkdir(dirname(resolve(outputDir, file)), { recursive: true });
    await writeFile(resolve(outputDir, file), html);
  }
  for (const [file, path] of shellFiles()) {
    const html = withMetadata(template, path, config);
    const shell = file === WORKSPACE_SHELL
      ? html.replace('<div id="root"></div>', () => `<div id="root">${renderWorkspaceLoading()}</div>`)
      : html;
    await writeFile(resolve(outputDir, file), shell);
  }
  await writeFile(resolve(outputDir, "sitemap.xml"), sitemapXml(config));
  await writeFile(resolve(outputDir, "robots.txt"), robotsTxt(config));
  await writeFile(resolve(outputDir, "_redirects"), redirectRules(privatePaths, dynamicPaths, isAppPath));
  await writeFile(resolve(outputDir, "_headers"), robotsHeaders(config, privatePaths, dynamicPaths));
  await verifySeoArtifacts(outputDir, { config, publicPaths, privatePaths, dynamicPaths, isAppPath });
  console.log(`SEO: ${publicPaths.length} pages rendered and verified, true 404, noindex private routes, sitemap and robots (${config.noindex ? "noindex preview" : "production"}).`);
} finally {
  await server.close();
}
