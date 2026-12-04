import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import HomeMatchPreview from "../pages/home/HomeMatchPreview.jsx";
import { DEMO_MATCHES } from "../pages/public/demo-data.js";
import AverseBackdrop from "../components/brand/AverseBackdrop.jsx";
import HomeMotion from "../pages/home/HomeMotion.jsx";
import ProductStory from "../pages/home/ProductStory.jsx";
import { HomeScreen } from "../pages/public/HomePage.jsx";

let renderer;

afterEach(() => {
  if (renderer) act(() => renderer.unmount());
  renderer = undefined;
  vi.unstubAllGlobals();
});

function mount(component = <ProductStory />) {
  act(() => { renderer = TestRenderer.create(component); });
  return renderer.root;
}

function content(node) {
  return typeof node === "string" ? node : node.children.map(content).join("");
}

function normalizedContent(node) {
  return content(node).replace(/\s+/g, " ").trim();
}

function changeTime(root, seconds) {
  act(() => root.findByProps({ "aria-label": "Moment de la partie" }).props.onChange({ target: { value: String(seconds) } }));
}

function click(node, overrides = {}) {
  const event = { button: 0, detail: 0, preventDefault: vi.fn(), ...overrides };
  act(() => node.props.onClick(event));
  return event;
}

function assertMoment(root, time, gold, caption) {
  const stats = root.findByProps({ id: "demo-selected-gold" });
  expect(normalizedContent(stats.findByType("strong"))).toBe(`${gold} or`);
  expect(content(stats.findByType("time"))).toBe(time);
  expect(content(stats)).toContain(caption);
  expect(root.findByProps({ "aria-label": "Moment de la partie" }).props["aria-valuetext"].replace(/\s+/g, " "))
    .toContain(`${time}, ${gold} or`);
}

describe("published immersive home", () => {
  it("renders the real homepage without browser APIs, with crawlable routes and the Lueur Douce photograph before animation", () => {
    for (const name of ["window", "document", "matchMedia", "MutationObserver", "IntersectionObserver", "ResizeObserver"])
      vi.stubGlobal(name, undefined);

    const html = renderToStaticMarkup(<HomeScreen />);
    expect(html.match(/<h1(?:\s|>)/g)).toHaveLength(1);
    expect(html).toContain("Comprends tes parties.");
    expect(html).toContain("/assets/brand/prisme/lueur-douce-1600.webp");
    expect(html).not.toContain(".mp4");
    expect(html).not.toContain("/assets/brand/prisme/monolithe-cristal-960.webp");
    // The closing invitation uses the isolated photographic 5.
    expect(html).toContain("/assets/brand/prisme/lueur-douce-cinq-lisere-fin-729.webp");
    expect(html).toContain("<canvas");
    expect(html).toContain("Réduire les animations");
    expect(html).toContain('aria-label="Bilan de la partie"');
    for (const href of ["/connexion", "/creer-un-compte", "/demo", "/fonctionnalites", "/mentions-legales", "/confidentialite", "/contact"])
      expect(html).toContain(`href="${href}"`);
    expect(html).not.toMatch(/d[ée]brief/i);
    expect(html).not.toContain("Maquette d’accueil");
    expect(html).not.toContain('href="https://nxt5.org/');
  });

  it("groups the closing invitation, navigation and preferences in one page footer", () => {
    const root = mount(<HomeScreen />);
    const footer = root.findByType("footer");
    expect(root.findByType("main").findAllByType("footer")).toHaveLength(0);
    expect(footer.findByType(AverseBackdrop).props.motionEnabled).toBe(false);
    expect(content(footer.findByType("h2"))).toContain("Entrez à cinq.");
    const actions = footer.findAllByType("a").map(link => [normalizedContent(link), link.props.href]);
    expect(actions).toEqual(expect.arrayContaining([
      ["Créer mon espace", "/creer-un-compte"],
      ["Commencer par la démo", "/demo"],
      ["Cadre légal", "/mentions-legales"],
      ["Données & cookies", "/confidentialite"],
      ["Réseaux & contact", "/reseaux"],
    ]));
    expect(content(footer.findByType("summary"))).toContain("Découvrir NXT5");
    expect(footer.findByType("select").props["aria-label"]).toBe("Langue du site");
    expect(content(footer.findByProps({ "aria-haspopup": "dialog" }))).toBe("Gérer mes cookies");
    expect(content(footer)).toContain("NXT5 n’est pas affilié à Riot Games.");
  });

  it("goes straight from the hero to the corresponding public demo views", () => {
    const root = mount();
    expect(root.findAllByType("img").some(({ props }) => props.src?.endsWith("/lueur-douce-768.webp"))).toBe(false);
    for (const [chapter, href] of [["analyse", "/demo/partie/DEMO_3"], ["draft", "/demo/draft"], ["planning", "/demo/planning"]]) {
      click(root.findByProps({ id: `ps-choice-${chapter}` }));
      const views = root.findByProps({ id: "ps-chapter-panel" }).findAllByProps({ className: "ps-chapter-view" });
      expect(views).toHaveLength(3);
      const visible = views.filter(view => !view.props.inert);
      expect(visible).toHaveLength(1);
      expect(visible[0].findByType("a").props.href).toBe(href);
    }
    expect(root.findAllByType("a").some(({ props }) => props.href === "/demo/joueurs")).toBe(true);
  });

  it("presents the two teams’ recorded totals without inferring opponent kills from ally deaths", () => {
    const match = DEMO_MATCHES[2];
    const participants = match.participants.map(row =>
      row.team_key === "ENEMY" && row.role === "TOP" ? { ...row, kills: 9 } : row,
    );
    const root = mount(<HomeMatchPreview match={{ ...match, participants }} />);
    const rows = root.findByType("tbody").findAllByType("tr");
    expect(rows.map(row => row.findAllByType("td").map(normalizedContent))).toEqual([
      ["21", "19"], ["64 000", "60 000"], ["160", "140"],
    ]);
    expect(content(root.findByType("thead"))).toContain("Côté bleuHorizonVictoire");
    expect(content(root.findByType("thead"))).toContain("Côté rougeAurore");
    const lineups = root.findAllByProps({ className: "ps-report-lineup" });
    expect(lineups.map(group => group.findAllByType("img").map(img => img.props.alt))).toEqual([
      ["TOP · Gnar", "JGL · Sejuani", "MID · Orianna", "ADC · Jinx", "SUP · Lulu"],
      ["TOP · Renekton", "JGL · Viego", "MID · Ahri", "ADC · Ezreal", "SUP · Braum"],
    ]);
    expect(content(root.findByType("time"))).toBe("33:45");
  });

  it("explores the same gold timeline and objective ownership as the selected public demo match", () => {
    const root = mount();
    const timeline = root.findByProps({ className: "ps-report-timeline" });
    act(() => timeline.props.onToggle({ currentTarget: { open: true } }));
    assertMoment(root, "33:45", "+4 000", "Écart final avec l’adversaire");
    changeTime(root, 840);
    assertMoment(root, "14:00", "−400", "Écart avec l’adversaire à cet instant");
    const dragon = root.findByProps({ "aria-label": "Dragon à 20:00" });
    click(dragon);
    assertMoment(root, "20:00", "+900", "Dragon pris par Horizon");
    expect(dragon.props["aria-pressed"]).toBe(true);
    changeTime(root, 0);
    assertMoment(root, "0:00", "0", "Écart avec l’adversaire à cet instant");
    expect(dragon.props["aria-pressed"]).toBe(false);
  });

  it("compares the actual demo compositions, sides and results for the selected scrim", () => {
    const root = mount();
    click(root.findByProps({ id: "ps-choice-draft" }));
    const preview = root.findByProps({ className: "ps-draft-preview" });
    expect(content(preview)).toContain("Équipe Horizon côté bleu");
    expect(content(preview.findByType("table"))).toContain("Sejuani");
    act(() => preview.findByType("select").props.onChange({ target: { value: "demo-2" } }));
    expect(content(preview)).toContain("Équipe Horizon côté rouge");
    expect(content(preview.findByType("table"))).toContain("Lee Sin");
    expect(content(preview.findByType("table"))).not.toContain("Sejuani");
    act(() => preview.findByType("select").props.onChange({ target: { value: "demo-1" } }));
    expect(content(preview)).toContain("Défaite");
  });

  it("shows the five demo availabilities for the actual slot of the selected session", () => {
    const root = mount();
    click(root.findByProps({ id: "ps-choice-planning" }));
    const sessions = root.findByProps({ "aria-label": "Choisir une séance" }).findAllByType("button");
    const availabilities = root.findByProps({ id: "ps-session-availability" });
    expect(content(availabilities)).toContain("Mardi · 19:30");
    expect(content(availabilities)).toContain("MIDÀ confirmer");
    click(sessions[2]);
    expect(sessions.map(node => node.props["aria-pressed"])).toEqual([false, false, true]);
    expect(content(sessions[2])).toContain("Préparation de draft");
    expect(content(availabilities)).toContain("Vendredi · 19:00");
    expect(content(availabilities)).toContain("ADCAbsent");
    expect(content(availabilities)).toContain("TOPÀ confirmer");
    click(sessions[1]);
    expect(content(availabilities)).toContain("Mercredi · 20:00");
    expect(availabilities.findAllByType("li").map(content).every(row => row.endsWith("Disponible"))).toBe(true);
  });

  it("uses application navigation for ordinary homepage links while preserving modified browser clicks", () => {
    const navigate = vi.fn();
    const root = mount(<HomeMotion navigate={navigate} />);
    const links = root.findAllByType("a").filter(node => ["/connexion", "/creer-un-compte", "/demo", "/demo/partie/DEMO_3"].includes(node.props.href));
    expect(links.length).toBeGreaterThanOrEqual(6);
    for (const link of links) {
      navigate.mockClear();
      const ordinary = click(link);
      expect(ordinary.preventDefault).toHaveBeenCalledOnce();
      expect(navigate).toHaveBeenCalledWith(link.props.href);
      for (const modified of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { defaultPrevented: true }]) {
        navigate.mockClear();
        const event = click(link, modified);
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
      }
    }
  });
});
