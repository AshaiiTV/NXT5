import React from "react";
import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyDocumentMetadata, getMetadata, PUBLIC_METADATA, renderMetadata, serializeStructuredData, SITE_ORIGIN } from "../seo/metadata.js";
import { createSeoDocument } from "./helpers/seo-document.js";
import { dynamicPaths, privatePaths, publicPaths, render } from "../seo/render.jsx";
import { NAV } from "../app/constants.jsx";
import { isAppPath, isKnownPath } from "../app/routing.js";
import { redirectRules, resolveSeoConfig, robotsHeaders, robotsTxt, shellFiles, sitemapXml, withMetadata } from "../../tools/seo-build.mjs";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("public SEO and real component rendering", () => {
  it("renders the real homepage and features in the public shell, with crawlable links", () => {
    expect(render("/")).toContain('<h1 id="home-title">Comprends tes parties.');
    expect(render("/fonctionnalites")).toContain("<h1>Ton équipe League of Legends, en clair.</h1>");
    expect(render("/")).toContain('href="/fonctionnalites"');
    expect(render("/fonctionnalites")).toContain('href="/creer-un-compte"');
    expect(isKnownPath("/fonctionnalites")).toBe(true);
    expect(isAppPath("/fonctionnalites")).toBe(false);
  });

  it.each(publicPaths)("provides a distinct, populated public page at %s", path => {
    const markup = render(path);
    expect(markup.match(/<h1(?:\s|>)/g)).toHaveLength(1);
    const metadata = getMetadata(path);
    expect(metadata.canonical).toBe(`${SITE_ORIGIN}${path}`);
    expect(metadata.robots).toContain("index, follow");
    expect(metadata.description.length).toBeGreaterThan(80);
    expect(metadata.structuredData["@graph"].some(item => ["WebPage", "ContactPage"].includes(item["@type"]) && item.url === metadata.canonical)).toBe(true);
  });

  it("identifies the official community accounts in organization metadata", () => {
    const metadata = getMetadata("/reseaux");
    expect(metadata.description).toContain("Discord");
    expect(metadata.description).toContain("YouTube");
    expect(metadata.description).toContain("Instagram");
    expect(metadata.description).toContain("LinkedIn");
    const organization = metadata.structuredData["@graph"].find(item => item["@type"] === "Organization");
    expect(organization.sameAs).toEqual([
      "https://discord.gg/esPcQAeNWu",
      "https://www.instagram.com/nxt5org/",
      "https://www.youtube.com/channel/UC_C-OnOepIO05qfqlcUrMRA",
      "https://www.linkedin.com/in/nxt5org/",
    ]);
    for (const href of organization.sameAs) expect(render("/reseaux")).toContain(`href="${href}"`);
    expect(renderMetadata(metadata)).toContain(JSON.stringify(organization.sameAs));
  });

  it("keeps configured community profiles identical in rendered pages, browser metadata and build metadata", () => {
    const env = {
      VITE_SOCIAL_YOUTUBE_URL: "https://www.youtube.com/@NXT5-ORG",
      VITE_SOCIAL_INSTAGRAM_URL: "https://www.instagram.com/configured-team/",
      VITE_SOCIAL_LINKEDIN_URL: "https://www.linkedin.com/company/configured-team/",
      VITE_SOCIAL_TWITCH_URL: "https://untrusted.example/nxt5org",
    };
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    const browser = getMetadata("/reseaux").structuredData["@graph"][0].sameAs;
    const config = resolveSeoConfig({ CONTEXT: "production", ...env, SESSION_SECRET: "not-a-public-setting" });
    const built = getMetadata("/reseaux", config).structuredData["@graph"][0].sameAs;
    expect(built).toEqual(browser);
    expect(browser).toEqual(["https://discord.gg/esPcQAeNWu", env.VITE_SOCIAL_INSTAGRAM_URL, env.VITE_SOCIAL_YOUTUBE_URL, env.VITE_SOCIAL_LINKEDIN_URL]);
    for (const href of browser) expect(render("/reseaux")).toContain(`href="${href}"`);
    expect(JSON.stringify(config)).not.toContain("not-a-public-setting");
  });

  it("prefers the scalable browser favicon and retains versioned raster alternatives", () => {
    const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    const icons = html.match(/<link\b[^>]*\brel="(?:shortcut icon|icon)"[^>]*>/g);
    expect(icons.map(tag => tag.match(/\bhref="([^"]+)"/)[1])).toEqual([
      "/favicon.ico?v=lueur-douce-1",
      "/favicon-16x16.png?v=lueur-douce-1",
      "/favicon-32x32.png?v=lueur-douce-1",
      "/favicon.svg?v=lueur-douce-1",
    ]);
    expect(icons.at(-1)).toContain('sizes="any"');
    expect(icons.at(-1)).toContain('type="image/svg+xml"');
  });

  it("serves the brand favicon and its historic URLs from the root SVG", () => {
    const redirects = redirectRules(privatePaths, dynamicPaths, isAppPath).split("\n");
    for (const filename of ["favicon.svg", "cristal-favicon.svg", "lueur-douce-favicon.svg"]) {
      const path = `/assets/brand/prisme/${filename}`;
      expect(redirects).toContain(`${path} /favicon.svg 200`);
      expect(existsSync(new URL(`../../public${path}`, import.meta.url))).toBe(false);
    }
  });

  it("keeps the French manifest aligned with the homepage and existing install icons", () => {
    const manifest = JSON.parse(readFileSync(new URL("../../public/manifest.webmanifest", import.meta.url), "utf8"));
    expect(manifest.description).toBe(PUBLIC_METADATA["/"].description);
    expect(manifest.lang).toBe("fr");
    for (const size of [192, 512]) {
      const src = `/assets/brand/prisme/lueur-douce-icon-${size}.png`;
      expect(manifest.icons).toContainEqual({ src, sizes: `${size}x${size}`, type: "image/png" });
      const bytes = readFileSync(new URL(`../../public${src}`, import.meta.url));
      expect(bytes.readUInt32BE(16)).toBe(size);
      expect(bytes.readUInt32BE(20)).toBe(size);
    }
  });

  it("strips query, fragment and trailing slash from canonical URLs", () => {
    expect(getMetadata("/fonctionnalites/?utm_source=discord#draft").canonical).toBe(`${SITE_ORIGIN}/fonctionnalites`);
    expect(getMetadata("/?invite=private-token").canonical).toBe(`${SITE_ORIGIN}/`);
  });

  it("replaces metadata on public, private and public navigation without leaking or duplicating it", () => {
    const document = createSeoDocument();
    vi.stubGlobal("document", document);
    vi.stubGlobal("window", { location: new URL(SITE_ORIGIN) });
    const unrelatedMeta = document.createElement("meta");
    unrelatedMeta.setAttribute("name", "theme-color");
    document.head.append(unrelatedMeta);

    const managed = () => document.head.querySelectorAll("[data-nxt5-seo]");
    const canonical = () => managed().filter(element => element.rel === "canonical");
    const structuredData = () => managed().filter(element => element.type === "application/ld+json");
    const meta = name => managed().filter(element => element.getAttribute("name") === name || element.getAttribute("property") === name);

    applyDocumentMetadata("/");
    expect(canonical()).toHaveLength(1);
    expect(canonical()[0].href).toBe(`${SITE_ORIGIN}/`);
    expect(structuredData()).toHaveLength(1);

    applyDocumentMetadata("/profil/champions?invite=private-token");
    expect(document.title).toBe("Espace équipe — NXT5");
    expect(meta("robots")[0].getAttribute("content")).toBe("noindex, follow");
    expect(canonical()).toHaveLength(0);
    expect(structuredData()).toHaveLength(0);
    expect(meta("og:url")).toHaveLength(0);

    applyDocumentMetadata("/fonctionnalites/?utm_source=discord#draft");
    applyDocumentMetadata("/fonctionnalites");
    const expected = getMetadata("/fonctionnalites", { noindex: Boolean(import.meta.env.NXT5_NOINDEX) });
    expect(document.title).toBe(expected.title);
    expect(meta("description")).toHaveLength(1);
    expect(meta("description")[0].getAttribute("content")).toBe(expected.description);
    expect(meta("robots")[0].getAttribute("content")).toBe(expected.robots);
    expect(meta("og:url")).toHaveLength(1);
    expect(meta("og:url")[0].getAttribute("content")).toBe(expected.canonical);
    expect(canonical()).toHaveLength(1);
    expect(canonical()[0].href).toBe(expected.canonical);
    expect(structuredData()).toHaveLength(1);
    expect(JSON.parse(structuredData()[0].textContent)).toEqual(expected.structuredData);
    const keys = managed().map(element => `${element.tagName}:${element.getAttribute("name") || element.getAttribute("property") || element.rel || element.type}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(document.head.children).toContain(unrelatedMeta);
  });

  it.each([...privatePaths, "/profil/champions", "/does-not-exist", "/404"])("keeps private and unknown URLs out of indexing: %s", path => {
    const metadata = getMetadata(path);
    expect(metadata.robots).toBe("noindex, follow");
    expect(metadata.canonical).toBeNull();
    expect(metadata.structuredData).toBeNull();
    expect(renderMetadata(metadata)).not.toContain('property="og:url"');
    expect(sitemapXml({ noindex: false })).not.toContain(`<loc>${SITE_ORIGIN}${path}</loc>`);
  });

  it("keeps previews noindex without changing canonical production URLs", () => {
    for (const CONTEXT of ["deploy-preview", "branch-deploy", "dev"]) {
      const config = resolveSeoConfig({ CONTEXT, URL: "https://preview.netlify.app", DEPLOY_PRIME_URL: "https://preview.netlify.app" });
      const metadata = getMetadata("/fonctionnalites", config);
      expect(metadata.robots).toBe("noindex, follow");
      expect(metadata.canonical).toBe(`${SITE_ORIGIN}/fonctionnalites`);
      expect(sitemapXml(config)).not.toContain("<loc>");
      expect(robotsTxt(config)).not.toContain("Sitemap:");
      expect(robotsHeaders(config, privatePaths, dynamicPaths)).toBe("/*\n  X-Robots-Tag: noindex, follow\n");
    }
    expect(resolveSeoConfig({ CONTEXT: "production" }).noindex).toBe(false);
    expect(() => resolveSeoConfig({ PUBLIC_SITE_URL: "https://preview.netlify.app" })).toThrow("canonical production origin");
  });

  it("derives the private team route from navigation and keeps both slash variants noindex", () => {
    const teamPath = NAV.find(item => item.id === "teams")?.path;
    expect(teamPath).toBe("/mon-equipe");
    expect(privatePaths).toContain(teamPath);
    expect(privatePaths).not.toContain("/equipes");
    expect(publicPaths).not.toContain(teamPath);

    const headers = robotsHeaders({ noindex: false }, privatePaths, dynamicPaths);
    const rules = redirectRules(privatePaths, dynamicPaths, isAppPath).split("\n");
    for (const path of [teamPath, `${teamPath}/`]) {
      expect(rules).toContain(`${path} /workspace-shell.html 200`);
      expect(headers).toContain(`${path}\n  X-Robots-Tag: noindex, follow\n`);
      expect(getMetadata(`${path}?invite=private-token`)).toMatchObject({ robots: "noindex, follow", canonical: null, structuredData: null });
      expect(sitemapXml({ noindex: false })).not.toContain(`<loc>${SITE_ORIGIN}${path}</loc>`);
    }
  });

  it("serves account creation from a shell titled for it, never the sign-in title", () => {
    const rules = redirectRules(privatePaths, dynamicPaths, isAppPath).split("\n");
    for (const path of ["/creer-un-compte", "/creer-un-compte/"]) expect(rules).toContain(`${path} /app-shell-register.html 200`);
    expect(rules).toContain("/connexion /app-shell.html 200");
    expect(rules).toContain("/inscription /creer-un-compte 301!");
    const shells = Object.fromEntries(shellFiles());
    expect(shells).toEqual({ "app-shell.html": "/connexion", "workspace-shell.html": "/mon-equipe", "app-shell-register.html": "/creer-un-compte", "app-shell-draft-room.html": "/salle-de-draft" });
    const html = withMetadata("<head><!--seo:start--><!--seo:end--></head>", shells["app-shell-register.html"], { noindex: false, socialLinks: [] });
    expect(html).toContain("<title>Créer un compte — NXT5</title>");
    expect(html).not.toContain("Connexion — NXT5");
    expect(robotsHeaders({ noindex: false }, privatePaths, dynamicPaths)).toContain("/app-shell-register.html\n  X-Robots-Tag: noindex, follow\n");
  });

  it("previews draft room invitations without asking guests to sign in", () => {
    const rules = redirectRules(privatePaths, dynamicPaths, isAppPath).split("\n");
    for (const path of ["/salle-de-draft", "/salle-de-draft/"]) expect(rules).toContain(`${path} /app-shell-draft-room.html 200`);
    const html = withMetadata("<head><!--seo:start--><!--seo:end--></head>", "/salle-de-draft", { noindex: false, socialLinks: [] });
    expect(html).toContain("<title>Salle de draft — NXT5</title>");
    expect(html).toContain("Aucun compte n’est nécessaire.");
    expect(html).not.toMatch(/Connexion|Connecte-toi/);
    expect(robotsHeaders({ noindex: false }, privatePaths, dynamicPaths)).toContain("/app-shell-draft-room.html\n  X-Robots-Tag: noindex, follow\n");
  });

  it("serves the guest-capable Nexus portal directly through the app shell", () => {
    const rules = redirectRules(privatePaths, dynamicPaths, isAppPath).split("\n");
    const headers = robotsHeaders({ noindex: false }, privatePaths, dynamicPaths);
    for (const path of ["/nexus-rising", "/nexus-rising/"]) {
      expect(rules).toContain(`${path} /app-shell.html 200`);
      expect(headers).toContain(`${path}\n  X-Robots-Tag: noindex, follow\n`);
    }
    expect(sitemapXml({ noindex: false })).not.toContain("/nexus-rising");
  });

  it("redirects exact legacy team URLs before rewrites without overriding query parameters", () => {
    const rules = redirectRules(privatePaths, dynamicPaths, isAppPath).split("\n").filter(line => line && !line.startsWith("#"));
    const legacyRules = rules.filter(line => ["/equipes", "/equipes/"].includes(line.split(/\s+/)[0]));
    expect(legacyRules).toEqual([
      "/equipes /mon-equipe 301!",
      "/equipes/ /mon-equipe 301!",
    ]);
    const firstRewrite = rules.findIndex(line => / 200!?$/.test(line));
    expect(firstRewrite).toBeGreaterThan(-1);
    for (const rule of legacyRules) {
      expect(rules.indexOf(rule)).toBeLessThan(firstRewrite);
      expect(rules.indexOf(rule)).toBeLessThan(rules.indexOf("/* /404.html 404"));
      // With neither a query matcher nor a query target, Netlify passes through
      // invitation/auth parameters unchanged to the canonical route.
      expect(rule.split(/\s+/)).toHaveLength(3);
      expect(rule).not.toContain("?");
    }
    expect(rules).not.toContain("/equipes/* /mon-equipe 301!");
  });

  it("has a sitemap consistent with real pages and safe private deep links", () => {
    expect(publicPaths).toEqual(Object.keys(PUBLIC_METADATA));
    const rules = redirectRules(privatePaths, dynamicPaths, isAppPath);
    expect(rules).toContain("/integration /workspace-shell.html 200");
    expect(rules).toContain("/tendances/draft/compositions /workspace-shell.html 200");
    expect(rules).toContain("/admin/stats-globales /workspace-shell.html 200");
    expect(rules).toContain("/profil/* /workspace-shell.html 200");
    expect(rules).toContain("/* /404.html 404\n");
    expect(rules).not.toContain("/* /index.html 200");
    expect(rules).not.toContain("/.netlify/functions/");
    expect(rules).toContain("/guides/importer-premier-scrim.html /guides/importer-premier-scrim 301!");
    expect(rules).not.toContain("/guides/* /app-shell.html");
    expect(isKnownPath("/guides/nonexistent")).toBe(false);
    expect(getMetadata("/guides/nonexistent").robots).toBe("noindex, follow");
    expect(robotsTxt({ noindex: false })).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
  });

  it("redirects only the exact production Netlify host before any page rule", () => {
    const rules = redirectRules(privatePaths, dynamicPaths, isAppPath).split("\n").filter(line => line && !line.startsWith("#"));
    const domainRules = rules.filter(line => /^https?:\/\//.test(line));
    expect(domainRules).toEqual([
      "https://nxt5.netlify.app/* https://nxt5.org/:splat 301!",
      "http://nxt5.netlify.app/* https://nxt5.org/:splat 301!",
    ]);
    expect(rules.slice(0, 2)).toEqual(domainRules);
    // A bare splat target leaves all query parameters to Netlify's documented
    // pass-through; no wildcard hostname can capture branch/deploy previews.
    for (const rule of domainRules) {
      const [source, target, status, ...conditions] = rule.split(/\s+/);
      expect(new URL(source).hostname).toBe("nxt5.netlify.app");
      expect(new URL(target).search).toBe("");
      expect(new URL(target).pathname).toBe("/:splat");
      expect(status).toBe("301!");
      expect(conditions).toEqual([]);
    }
    expect(robotsHeaders({ noindex: true }, privatePaths, dynamicPaths)).toBe("/*\n  X-Robots-Tag: noindex, follow\n");
  });

  it("escapes metadata and inert structured data without weakening CSP", () => {
    const metadata = getMetadata("/fonctionnalites");
    const html = renderMetadata({ ...metadata, title: 'Title <&"' });
    expect(html).toContain("Title &lt;&amp;&quot;");
    expect(serializeStructuredData({ text: "</script><script>bad()</script>" })).not.toContain("<");
    expect(() => withMetadata("no marker", "/", {})).toThrow("Missing SEO metadata marker");
    expect(withMetadata("<!--seo:start-->old<!--seo:end-->", "/fonctionnalites", {})).toContain(metadata.description);
  });
});


it.each(["/calendrier","/tarifs","/admin/achats","/admin/abonnements","/admin/tarifs","/admin/preparer-vente","/admin/demandes-acces"])("removes retired route %s while retaining Planning", path=>{
  expect(isKnownPath(path)).toBe(false);
  expect(privatePaths).not.toContain(path);
  expect(isKnownPath("/planning")).toBe(true);
  expect(privatePaths).toContain("/planning");
});
