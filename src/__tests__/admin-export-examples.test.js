import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { setLanguage } from "../i18n/locale.js";
import { t } from "../i18n/translate.js";
import { PNG_THEME, pngLoadImage } from "../utils/png-report.js";
import { createExportExample, EXPORT_TEMPLATES } from "../pages/admin/export-examples.js";
import { renderGamePublicationPng } from "../../shared/publications/game-publication-browser.js";
import { buildGamePublicationSnapshot } from "../../shared/publications/game-publication.js";
import { publicationFixture } from "../../shared/publications/fixtures.js";

vi.mock("../utils/png-report.js", async (importOriginal) => ({
  ...await importOriginal(),
  pngLoadImage: vi.fn(async () => null),
}));

import { championDisplayName } from "../../shared/champions.js";

let drawnText;

beforeEach(() => {
  drawnText = [];
  vi.stubGlobal("FontFace", class { async load() { return this; } });
  vi.stubGlobal("document", {
    fonts: { add: vi.fn() },
    createElement(tag) {
      if (tag !== "canvas") throw new Error(`Unexpected browser element: ${tag}`);
      const canvas = createCanvas(1, 1);
      const ctx = canvas.getContext("2d");
      const fillText = ctx.fillText.bind(ctx);
      vi.spyOn(ctx, "fillText").mockImplementation((...args) => {
        drawnText.push(String(args[0]));
        return fillText(...args);
      });
      canvas.toBlob = callback => callback(new Blob([canvas.toBuffer("image/png")], { type: "image/png" }));
      return canvas;
    },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("site export catalogue integration", () => {
  it("offers a single complete game model for downloads and Discord", async () => {
    expect(new Set(EXPORT_TEMPLATES.map(template => template.id)).size).toBe(EXPORT_TEMPLATES.length);
    expect(EXPORT_TEMPLATES.map(template => template.id)).toEqual(["game", "group", "trends", "profile", "pool", "team-pools", "audience"]);
    for (const id of ["discord-game", "discord-test"]) {
      await expect(createExportExample(id)).rejects.toThrow("Ce modèle d’export n’existe pas.");
    }
    expect(EXPORT_TEMPLATES.find(template => template.id === "game")).toMatchObject({ title: "Statistiques d’une partie", category: "site", format: "PNG" });
    const example = await createExportExample("game");
    const bytes = Buffer.from(await example.blob.arrayBuffer());
    expect(example.filename).toBe("nxt5-exemple-fictif-game.png");
    expect(example.width).toBe(1440);
    expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const image = await loadImage(bytes);
    expect([image.width, image.height]).toEqual([example.width, example.height]);
    expect(drawnText.join(" ")).toContain("données fictives");
    for (const role of ["TOP", "JGL", "MID", "ADC", "SUP"]) expect(drawnText).toContain(`Demo ${role}`);
    for (const role of ["TOP", "JGL", "MID", "ADC", "SUP"]) expect(drawnText).toContain(`Rival ${role}`);
  }, 20000);

  it("previews the full team pool PNG, including a player with an empty pool", async () => {
    const example = await createExportExample("team-pools");
    expect(example.filename).toBe("nxt5-exemple-fictif-team-pools.png");
    expect(example.blob.type).toBe("image/png");
    const image = await loadImage(Buffer.from(await example.blob.arrayBuffer()));
    expect([image.width, image.height]).toEqual([example.width, example.height]);
    const report = drawnText.join(" ");
    expect(report).toContain("données fictives");
    for (const role of ["TOP", "JGL", "MID", "ADC", "SUP"]) expect(report).toContain(`Demo ${role}`);
    for (const champion of ["Ornn", "Renekton", "Vi", "Sejuani", "Ahri", "Taliyah", "Jinx"]) expect(drawnText).toContain(champion);
    expect(report).toContain("Aucun champion déclaré");
  });

  it.each(["fr", "en", "es"])("aligns portraits by player under one heading per declared level in %s", async language => {
    const { renderTeamChampionPoolsPng } = await import("../pages/workspace/team-champion-pools-png.js");
    const pools = [
      { player: { name: "Silex", role: "TOP" }, rows: [{ champion: "Ornn", status: "lock" }, { champion: "Gnar", status: "danger" }] },
      { player: { name: "Nova", role: "MID", roster_status: "SUB" }, rows: [{ champion: "Ahri", status: "danger" }, { champion: "Azir", status: "lock" }] },
      { player: { name: "Écho", role: "SUP", roster_status: "INACTIVE" }, rows: [] },
    ];
    const colors = { Ornn: [80, 33, 110], Gnar: [112, 61, 25], Ahri: [120, 45, 75], Azir: [145, 120, 56] };
    const portraits = Object.entries(colors).map(([name, rgb]) => {
      const portrait = createCanvas(8, 8);
      const ctx = portrait.getContext("2d");
      ctx.fillStyle = `rgb(${rgb.join(",")})`;
      ctx.fillRect(0, 0, 8, 8);
      return { name, portrait };
    });
    const topIcon = createCanvas(24, 24);
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(tag => {
      const canvas = createElement(tag);
      vi.spyOn(canvas.getContext("2d"), "drawImage");
      return canvas;
    });
    await setLanguage(language, { persist: false });
    try {
      await vi.mocked(pngLoadImage).withImplementation(
        async url => url.endsWith("position-top.svg") ? topIcon : portraits.find(p => url.includes(p.name))?.portrait || null,
        async () => {
          const [page] = await renderTeamChampionPoolsPng({ teamName: "Orage", pools });
          const ctx = page.getContext("2d");
          const labels = ctx.fillText.mock.calls;
          const report = drawnText.join(" ");
          expect(report).toContain(t("Aucun champion déclaré"));
          expect(ctx.drawImage.mock.calls.some(([image]) => image === topIcon)).toBe(true);
          for (const detail of ["Mid", "Support", "Remplaçant", "Hors effectif actif"]) expect(report).toContain(t(detail));
          expect(report).not.toContain(t("Titulaire"));
          for (const unused of ["Situationnel", "En validation"]) expect(report).not.toContain(t(unused));
          for (const used of ["Confiance", "En entraînement"]) expect(drawnText.filter(text => text === t(used))).toHaveLength(1);

          const labelPoint = name => {
            const label = labels.find(([text]) => text === name);
            expect(label, name).toBeDefined();
            return { x: label[1], y: label[2] };
          };
          const lock = labelPoint(t("Confiance"));
          const danger = labelPoint(t("En entraînement"));
          expect(lock.x).toBeLessThan(danger.x);
          const ornn = labelPoint("Ornn"), gnar = labelPoint("Gnar");
          const azir = labelPoint("Azir"), ahri = labelPoint("Ahri");
          for (const pick of [ornn, azir]) {
            expect(pick.x).toBeGreaterThanOrEqual(lock.x);
            expect(pick.x).toBeLessThan(danger.x);
          }
          for (const pick of [gnar, ahri]) expect(pick.x).toBeGreaterThanOrEqual(danger.x);
          expect(ornn.y).toBeGreaterThan(lock.y);
          expect(gnar.y).toBeGreaterThan(danger.y);
          expect(Math.max(ornn.y, gnar.y)).toBeLessThan(Math.min(azir.y, ahri.y));

          for (const { name, portrait } of portraits) {
            const draw = ctx.drawImage.mock.calls.find(([image]) => image === portrait);
            expect(draw, name).toBeDefined();
            const [left, top, width, height] = draw.slice(-4);
            const pixel = ctx.getImageData(Math.floor(left + width / 2), Math.floor(top + height / 2), 1, 1).data;
            expect([...pixel].slice(0, 3), name).toEqual(colors[name]);
            const outline = ctx.getImageData(Math.floor(left) + 1, Math.floor(top + height / 2), 1, 1).data;
            const expectedColor = ["Ornn", "Azir"].includes(name) ? PNG_THEME.green : PNG_THEME.red;
            expect("#" + Buffer.from(outline.subarray(0, 3)).toString("hex"), name).toBe(expectedColor);
            const label = labelPoint(name);
            expect(label.x).toBeGreaterThanOrEqual(left - 1);
            expect(label.x).toBeLessThanOrEqual(left + width + 1);
          }
        },
      );
    } finally {
      await setLanguage("fr", { persist: false });
    }
  });

  it("always uses the full browser export", async () => {
    const snapshot = buildGamePublicationSnapshot(publicationFixture());
    const full = await renderGamePublicationPng(snapshot);
    expect(full.width).toBe(1440);
    for (const participant of snapshot.participants.filter(row => row.teamKey === "ENEMY")) expect(drawnText.join(" ")).toContain(participant.name);
  });
});

describe("continuous PNG reports", () => {
  const champions = ["Aatrox", "Ahri", "Akali", "Alistar", "Amumu", "Anivia", "Annie", "Aphelios", "Ashe", "AurelionSol", "Azir", "Bard", "Blitzcrank", "Brand", "Braum", "Caitlyn", "Camille", "Cassiopeia", "Chogath", "Corki", "Darius", "Diana", "DrMundo", "Draven", "Ekko", "Elise", "Evelynn", "Ezreal"];
  const player = { name: "Joueur export continu", role: "MID" };

  it("joins a long team roster without cropping names or dropping its last champion", async () => {
    const { renderTeamChampionPoolsPng } = await import("../pages/workspace/team-champion-pools-png.js");
    const { pngPagesBlob } = await import("../utils/png-report.js");
    const teamName = "Équipe de démonstration ".repeat(6) + "DernierMotÉquipe";
    const longPlayer = "PseudoSansEspaces".repeat(8) + "FinDuPseudo";
    const pools = Array.from({ length: 6 }, (_, index) => ({
      player: { name: index === 5 ? longPlayer : `Joueur ${index + 1}`, role: "MID" },
      rows: champions.map((champion, i) => ({ champion, status: ["lock", "pocket", "work", "danger"][i % 4] })),
    }));
    pools.at(-1).rows.push({ champion: "Zyra", status: "danger" });
    const pages = await renderTeamChampionPoolsPng({ teamName, pools });
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.every(page => page.width === 1440 && page.height <= 2048)).toBe(true);
    const report = drawnText.join("").replaceAll(" ", "");
    expect(report).toContain(teamName.replaceAll(" ", ""));
    expect(report).toContain(longPlayer);
    expect(drawnText).toContain("Zyra");
    for (const champion of champions) {
      const name = championDisplayName(champion).replaceAll(" ", "");
      expect(report.split(name).length - 1, name).toBeGreaterThanOrEqual(pools.length);
    }
    const captions = drawnText.join(" ");
    for (const level of ["Confiance", "Situationnel", "En validation", "En entraînement"]) expect(captions).toContain(level);
    const image = await loadImage(Buffer.from(await (await pngPagesBlob(pages)).arrayBuffer()));
    expect([image.width, image.height]).toEqual([1440, pages.reduce((total, page) => total + page.height, 0)]);
    const seam = createCanvas(image.width, 2).getContext("2d");
    let top = 0;
    for (let i = 1; i < pages.length; i++) {
      const previous = pages[i - 1];
      top += previous.height;
      seam.drawImage(image, 0, top - 1, image.width, 2, 0, 0, image.width, 2);
      const lastRow = previous.getContext("2d").getImageData(0, previous.height - 1, image.width, 1).data;
      const firstRow = pages[i].getContext("2d").getImageData(0, 0, image.width, 1).data;
      expect(Buffer.from(seam.getImageData(0, 0, image.width, 2).data)).toEqual(Buffer.concat([Buffer.from(lastRow), Buffer.from(firstRow)]));
    }
  }, 20000);

  it("keeps a large champion pool together without performance stats or page markers", async () => {
    const { renderChampionTierListPng } = await import("../pages/workspace/workspace-shared.jsx");
    const rows = champions.map(champion => ({ champion, status: "lock", games: 10, knownResults: 10, winrate: 80, stats_available: true }));
    const canvas = await renderChampionTierListPng({ player, rows });
    expect(canvas.height).toBeGreaterThan(1800);
    for (const champion of champions) expect(drawnText).toContain(championDisplayName(champion));
    expect(drawnText.filter(text => text === player.name)).toHaveLength(1);
    expect(drawnText.filter(text => text.startsWith("Exporté le "))).toHaveLength(1);
    expect(drawnText.join(" ")).not.toMatch(/victoires|games|winrate|%|sur cette page|Pool déclaré · \d+\/\d+/i);
  });

  it("keeps every played champion in the same profile below a single summary", async () => {
    const { renderPlayerProfilePng } = await import("../pages/workspace/PlayerUltimateProfile.jsx");
    const rows = champions.map(champion => ({ champion, match: { result: "Victoire" } }));
    const canvas = await renderPlayerProfilePng({ player, rows });
    expect(canvas.height).toBeGreaterThan(3000);
    for (const champion of champions) expect(drawnText).toContain(championDisplayName(champion));
    for (const label of [player.name, "Moyennes par game", "Champions joués"]) expect(drawnText.filter(text => text === label)).toHaveLength(1);
    expect(drawnText.filter(text => text.startsWith("Exporté le "))).toHaveLength(1);
    expect(drawnText.join(" ")).not.toMatch(/Profil joueur · \d+\/\d+/);
  });

  it("grows a group report to keep all games and champions under one header", async () => {
    const { renderStatsPng } = await import("../pages/workspace/GameWorkspace.jsx");
    const matches = champions.map((champion, index) => ({
      game_id: `CONTINUOUS_${index + 1}`, opponent: `Adversaire ${index + 1}`,
      participants: [{ team_key: "ALLY", champion }],
    }));
    const canvases = await renderStatsPng({ title: "Groupe export continu", matches, group: true });
    expect(canvases).toHaveLength(1);
    expect(canvases[0].height).toBeGreaterThan(4000);
    for (const match of matches) expect(drawnText).toContain(match.game_id);
    for (const champion of champions) expect(drawnText).toContain(championDisplayName(champion));
    for (const label of ["Groupe export continu", "Moyennes par game", "Games · 28", "Champions joués · nombre de picks"]) expect(drawnText.filter(text => text === label)).toHaveLength(1);
    expect(drawnText.filter(text => text.startsWith("Exporté le "))).toHaveLength(1);
    expect(drawnText.join(" ")).not.toMatch(/Groupe de games · \d+\/\d+/);
  });

  it("expands the group image for a game name taller than the old page limit", async () => {
    const { renderStatsPng } = await import("../pages/workspace/GameWorkspace.jsx");
    const canvases = await renderStatsPng({ matches: [{
      game_id: "VERY_LONG_GAME", opponent: "Adversaires de démonstration ".repeat(180), participants: [],
    }], group: true });
    expect(canvases).toHaveLength(1);
    expect(canvases[0].height).toBeGreaterThan(3000);
    expect(drawnText).toContain("VERY_LONG_GAME");
    expect(drawnText.filter(text => text.startsWith("Exporté le "))).toHaveLength(1);
  });
});

it('E6: uses current navigation names and public routes in the synthetic audience export', async () => {
  expect(EXPORT_TEMPLATES.find(item => item.id === 'game').source).toBe('Parties · Statistiques');
  expect(EXPORT_TEMPLATES.find(item => item.id === 'trends').source).toContain('Analyses ·');
  for (const id of ['profile', 'pool']) expect(EXPORT_TEMPLATES.find(item => item.id === id).source).toContain('Mon profil ·');
  const example = await createExportExample('audience');
  const csv = await example.blob.text();
  expect(csv).toContain('/demo');
  expect(csv).toContain('/soutenir');
  expect(csv).not.toMatch(/\/decouverte|\/tarifs|Tarifs consultés|Demande d’accès envoyée/);
});
