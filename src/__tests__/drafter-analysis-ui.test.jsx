import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "../api/client.js";
import DrafterAnalysis, { DraftChronology } from "../components/trends/DrafterAnalysis.jsx";
import { readTrendsRoute, trendsPath } from "../app/trends-navigation.js";
import { setLanguage } from "../i18n/locale.js";

vi.mock("../api/client.js", () => ({ apiFetch: vi.fn() }));
vi.mock("../pages/workspace/workspace-shared.jsx", () => ({
  ChampionPortrait: ({ champion }) => <img alt={champion} />,
  championDisplayName: (champion) => champion,
}));

const snapshot = {
  source: "drafter.lol", status: "completed", sourceId: "series01", sourceDraftId: "draft001", gameNumber: 2,
  sourceUrl: "https://drafter.lol/draft/series01?game=2", blueName: "NXT5", redName: "OPIF", firstPick: "blue",
  bluePicks: ["Aatrox", "Zeri", "Braum", "DrMundo", "Ahri"], redPicks: ["Yunara", "Lulu", "Anivia", "Kennen", "Maokai"],
  blueBans: ["Jhin", "Khazix", "JarvanIV", "Gnar", "Sylas"], redBans: ["MonkeyKing", "Poppy", "Thresh", "Syndra", "Diana"],
  orderEvidence: { version: 1, basis: "reconstructed-public-slots", format: "standard-20", firstPick: "blue", reason: "public-slot-fields-v1" }, warnings: [],
};
const row = { id: "d1", sourceId: "series01", gameNumber: 2, opponentId: "opif", matchId: "m1", allySide: "blue", snapshot };
const payload = { opponents: [{ id: "opif", name: "OPIF" }, { id: "other", name: "Autre équipe" }], drafts: [row] };
function anotherDraft(id, changes = {}, snapshotChanges = {}) {
  return { ...row, id, sourceId: `series-${id}`, matchId: `match-${id}`, ...changes,
    snapshot: { ...snapshot, sourceId: `series-${id}`, sourceDraftId: `source-${id}`,
      sourceUrl: `https://drafter.lol/draft/series-${id}?game=2`, ...snapshotChanges } };
}
let renderer;
function content(node) { return node.children.map((child) => typeof child === "string" ? child : content(child)).join(""); }
function text() { return content(renderer.root); }
async function mount(props = {}) { await act(async () => { renderer = TestRenderer.create(<DrafterAnalysis teamId="team1" {...props} />); }); }
function field(label) {
  const field = renderer.root.findAllByType("label").find((node) => node.findAllByType("span").some((child) => content(child) === label));
  expect(field, `Field “${label}” should be available`).toBeDefined();
  return field;
}
function segmented(label) { return renderer.root.findAllByType("fieldset").find((node) => node.findAllByType("legend").some((legend) => content(legend) === label)); }
function choose(label, value) {
  const group = segmented(label);
  if (group) { const radio = group.findAllByType("input").find((input) => input.props.value === value); expect(radio, `Option “${value}” of “${label}”`).toBeDefined(); act(() => radio.props.onChange({ target: { value } })); return; }
  act(() => field(label).findByType("select").props.onChange({ target: { value } }));
}
function chosen(label) {
  const group = segmented(label);
  if (group) return group.findAllByType("input").find((input) => input.props.checked)?.props.value;
  return field(label).findByType("select").props.value;
}
function search(value, label = "Rechercher un champion banni") { act(() => field(label).findByType("input").props.onChange({ target: { value } })); }
function banButtons() { return renderer.root.findAllByType("button").filter((node) => node.props.className === "draft-ban-row"); }
function banNames() { return banButtons().map((node) => node.findAllByType("strong")[0].children.join("")); }
function selectBan(champion) {
  const button = renderer.root.findByProps({ "aria-label": `Analyser les bans de ${champion}` });
  act(() => button.props.onClick());
}
function banDetail() { return renderer.root.findByProps({ className: "draft-ban-detail" }); }
function sourceButtons(node = renderer.root) { return node.findAllByType("button").filter((button) => button.props.className === "draft-source-button"); }
function draftCount() {
  return content(renderer.root.findByProps({ className: "drafter-sample" }).findByType("strong"));
}
function coverageValue(label) {
  const labelNode = renderer.root.findAllByType("dt").find((node) => content(node) === label);
  expect(labelNode, `Coverage “${label}” should be available`).toBeDefined();
  return content(labelNode.parent.findByType("dd"));
}
afterEach(() => { act(() => renderer?.unmount()); renderer = undefined; setLanguage("fr", { persist: false }); vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("Drafter analysis interface", () => {
  it("does not request data without a team", async () => {
    await mount({ teamId: "" }); expect(apiFetch).not.toHaveBeenCalled(); expect(text()).toContain("Choisis une équipe");
  });
  it("shows import guidance independently from played games", async () => {
    apiFetch.mockResolvedValue({ opponents: [], drafts: [] }); await mount();
    expect(text()).toContain("Les drafts importées commencent l’analyse");
    expect(renderer.root.findAllByType("button").some((button) => content(button) === "Ouvrir les parties")).toBe(true);
  });
  it("analyses the enemy by default and switches the selected camp", async () => {
    apiFetch.mockResolvedValue(payload); await mount();
    const frequencyText = () => renderer.root.findAllByType("section").filter((node) => node.props.className === "drafter-frequency").map(content);
    expect(frequencyText()[0]).toContain("Yunara"); expect(frequencyText()[0]).not.toContain("Aatrox");
    expect(frequencyText()[1]).toContain("0 drafts exploitables sur 1");
    choose("Bans à analyser", "ally");
    expect(frequencyText()[0]).toContain("Aatrox"); expect(frequencyText()[1]).toContain("Aatrox");
    expect(renderer.root.findAllByType("a").some((link) => link.props.href === "/games?match=m1")).toBe(true);
  });
  it("keeps a missing ban out of complete-ban statistics while preserving chronology", async () => {
    apiFetch.mockResolvedValue({ ...payload, drafts: [{ ...row, snapshot: { ...snapshot, redBans: ["MonkeyKing", "Poppy", "Thresh", null, "Diana"] } }] });
    await mount();
    expect(coverageValue("Bans complets")).toBe("0 / 1");
    search("Diana");
    expect(banNames()).toEqual(["Diana"]);
    expect(content(banButtons()[0])).toContain("Fréquence indisponible");
    expect(content(banDetail())).toContain("données trop incomplètes pour une fréquence");
    expect(sourceButtons(banDetail()).length).toBeGreaterThan(0);
    expect(text()).toContain("Non renseigné");
    const board = renderer.root.findByProps({ className: "draft-board" });
    expect(content(board)).toContain("Draft finale");
    expect(board.findAllByProps({ type: "range" })[0].props.value).toBe(20);
    expect(board.findAllByType("li").filter((node) => node.props["data-revealed"] === true)).toHaveLength(20);
  });
  it("keeps complete drafts, linked games and phase coverage distinct in the data details", async () => {
    const partial = anotherDraft("partial", { matchId: null }, { redBans: ["MonkeyKing", null, "Thresh", "Syndra", "Diana"] });
    const legacy = anotherDraft("legacy", { matchId: null }, { orderEvidence: undefined });
    const skipped = anotherDraft("skipped", {}, {
      redBans: ["MonkeyKing", "Poppy", "Thresh", "Syndra", null],
      banStates: { red: ["selected", "selected", "selected", "selected", "skipped"] },
    });
    apiFetch.mockResolvedValue({ ...payload, drafts: [row, partial, legacy, skipped] }); await mount();
    expect(draftCount()).toBe("4");
    expect(coverageValue("Ordre disponible")).toBe("3 / 4");
    expect(coverageValue("Liées à une partie")).toBe("2 / 4");
    expect(coverageValue("Bans complets")).toBe("3 / 4");
    expect(coverageValue("Retraits en phase 2")).toMatch(/^5\s*sur 3 drafts exploitables$/);
    search("Diana");
    expect(content(banButtons()[0])).toContain("2/3");
    expect(content(banButtons()[0])).toContain("P1 0/2");
    expect(content(banButtons()[0])).toContain("P2 2/3");
    expect(content(banDetail())).toContain("Sans phase vérifiée1");
    expect(sourceButtons(banDetail()).some((button) => content(button).includes("series-partial"))).toBe(true);
    choose("Bans à analyser", "ally");
    expect(coverageValue("Bans complets")).toBe("4 / 4");
    expect(coverageValue("Retraits en phase 2")).toMatch(/^6\s*sur 3 drafts exploitables$/);
  });
  it("filters opponent and linked status without carrying an invisible draft", async () => {
    apiFetch.mockResolvedValue(payload); await mount();
    choose("Équipe adverse liée", "other"); expect(text()).toContain("Aucune draft dans cette sélection");
    expect(renderer.root.findAllByType("a").some((link) => link.props.href === snapshot.sourceUrl)).toBe(false);
    choose("Équipe adverse liée", ""); choose("Drafts incluses", "unlinked"); expect(text()).toContain("Aucune draft dans cette sélection");
    choose("Drafts incluses", "linked"); expect(text()).toContain("Ordre des picks et des bans");
  });
  it("keeps the selected scope and ranking filters readable in the closed summaries", async () => {
    apiFetch.mockResolvedValue(payload); await mount();
    const summary = (label) => renderer.root.findAllByType("summary").find((node) => content(node).startsWith(label));
    expect(summary("Affiner le périmètre").parent.props.open).toBeFalsy();
    expect(summary("Filtrer le classement").parent.props.open).toBeFalsy();
    choose("Côté de notre équipe", "blue"); choose("Équipe adverse liée", "opif");
    choose("Phase des bans", "2"); choose("Rôle concerné", "SUP");
    expect(content(summary("Affiner le périmètre"))).toContain("Bleu · OPIF");
    expect(content(summary("Filtrer le classement"))).toContain("Phase 2 · SUP");
    choose("Phase des bans", "all"); choose("Rôle concerné", "");
    expect(content(summary("Filtrer le classement")).trim()).toBe("Filtrer le classement");
  });
  it("analyses a game draft without requiring or inferring an opponent dossier", async () => {
    apiFetch.mockResolvedValue({ ...payload, drafts: [{ ...row, opponentId: null }] }); await mount();
    expect(text()).toContain("Aucune équipe adverse liée. Les noms ci-dessous sont ceux du Drafter.");
    choose("Équipe adverse liée", "opif"); expect(text()).toContain("Aucune draft dans cette sélection");
    choose("Équipe adverse liée", "unassigned"); expect(text()).toContain("Ordre des picks et des bans");
    expect(renderer.root.findAllByType("a").some((link) => link.props.href === "/games?match=m1")).toBe(true);
  });
  it("ignores a late response from the previous team", async () => {
    let resolveFirst;
    apiFetch.mockImplementation((_path, options) => JSON.parse(options.body).teamId === "team1" ? new Promise((resolve) => { resolveFirst = resolve; }) : Promise.resolve({ opponents: [], drafts: [] }));
    await mount();
    await act(async () => renderer.update(<DrafterAnalysis teamId="team2" />));
    await act(async () => resolveFirst(payload));
    expect(text()).toContain("Les drafts importées commencent l’analyse"); expect(text()).not.toContain("OPIF");
  });
  it("offers retry after a load failure", async () => {
    apiFetch.mockRejectedValueOnce(new Error("Indisponible")).mockResolvedValueOnce(payload); await mount();
    expect(renderer.root.findByProps({ role: "alert" }).children).toContain("Indisponible");
    const retry = renderer.root.findAllByType("button").find((button) => content(button) === "Réessayer");
    await act(async () => retry.props.onClick()); expect(text()).toContain("Ordre des picks et des bans");
  });
  it("does not invent an order for a legacy snapshot", async () => {
    await act(async () => { renderer = TestRenderer.create(<DraftChronology snapshot={{ ...snapshot, orderEvidence: undefined }} allySide="blue" />); });
    expect(text()).toContain("Ordre non vérifié");
    expect(text()).toContain("Draft finale");
    expect(text()).toContain("Aatrox"); expect(text()).toContain("Yunara");
    expect(renderer.root.findAllByProps({ type: "range" })).toHaveLength(0);
    expect(renderer.root.findAllByType("li").filter((node) => node.props["data-revealed"] === true)).toHaveLength(20);
  });
  it("distinguishes a skipped ban from an unknown ban", async () => {
    await act(async () => { renderer = TestRenderer.create(<DraftChronology snapshot={{ ...snapshot, blueBans: [null, ...snapshot.blueBans.slice(1)], banStates: { blue: ["skipped", "selected", "selected", "selected", "selected"] } }} allySide="blue" />); });
    expect(text()).toContain("Ban non utilisé"); expect(text()).not.toContain("Non renseigné");
  });
  it("filters bans by phase and champion and shows the picks revealed at that phase", async () => {
    apiFetch.mockResolvedValue(payload); await mount();
    choose("Phase des bans", "1");
    expect(banNames()).toEqual(["MonkeyKing", "Poppy", "Thresh"]);
    selectBan("Poppy");
    expect(content(banDetail())).toContain("Aucun pick encore révélé.");
    choose("Phase des bans", "2");
    expect(banNames()).toEqual(["Diana", "Syndra"]);
    search("sYnDrA");
    expect(banNames()).toEqual(["Syndra"]);
    expect(content(banDetail().findByProps({ "aria-label": "Picks déjà révélés" }))).toBe("AatroxZeriBraum");
    expect(content(banDetail())).toContain("Exemple · ban 4, phase 2 · picks déjà révélés");
    search("aucun champion");
    expect(banNames()).toEqual([]);
    expect(text()).toContain("Aucun ban ne correspond à ces filtres.");
    expect(renderer.root.findAllByProps({ className: "draft-ban-detail" })).toHaveLength(0);
    search("");
    expect(banNames()).toEqual(["Diana", "Syndra"]);
  });
  it("changes the roles heading when inspecting our bans instead of bans against us", async () => {
    apiFetch.mockResolvedValue(payload); await mount();
    selectBan("Poppy");
    expect(renderer.root.findAllByType("h3").map(content)).toContain("Bans contre nous");
    expect(content(banDetail())).toContain("Qui peut être concerné ?");
    choose("Bans à analyser", "ally");
    expect(renderer.root.findAllByType("h3").map(content)).toContain("Nos bans");
    expect(banNames()).toContain("Jhin"); expect(banNames()).not.toContain("Poppy");
    selectBan("Jhin");
    expect(content(banDetail())).toContain("Quels rôles adverses sont concernés ?");
  });
  it("opens the exact source draft from a ban observation", async () => {
    const second = anotherDraft("d2", {}, { redBans: ["MonkeyKing", "Poppy", "Thresh", "Lux", "Diana"] });
    apiFetch.mockResolvedValue({ ...payload, drafts: [row, second] }); await mount();
    search("Lux");
    expect(banNames()).toEqual(["Lux"]);
    const sources = sourceButtons(banDetail());
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((button) => content(button).includes("series-d2"))).toBe(true);
    act(() => sources[0].props.onClick());
    expect(field("Draft à revoir").findByType("select").props.value).toBe("d2");
    const links = renderer.root.findByProps({ className: "drafter-source-links" }).findAllByType("a");
    expect(links.map((link) => link.props.href)).toContain(second.snapshot.sourceUrl);
    expect(links.map((link) => link.props.href)).toContain("/games?match=match-d2");
    expect(links.map((link) => link.props.href)).not.toContain(snapshot.sourceUrl);
  });
  it("opens a ban source in Relecture and retains ranking filters on return", async () => {
    const second = anotherDraft("d2", {}, { redBans: ["MonkeyKing", "Poppy", "Thresh", "Lux", "Diana"] });
    apiFetch.mockResolvedValue({ ...payload, drafts: [row, second] });
    const onSubsectionChange = vi.fn();
    const focus = vi.fn();
    const view = (subsection, draftId) => <DrafterAnalysis teamId="team1" subsection={subsection} draftId={draftId} onSubsectionChange={onSubsectionChange} />;
    await act(async () => {
      renderer = TestRenderer.create(view("bans"), { createNodeMock: ({ type }) => type === "h3" ? { focus } : { scrollIntoView() {} } });
    });
    search("Lux");
    expect(renderer.root.findAllByType(DraftChronology)).toHaveLength(0);
    expect(text()).not.toContain("Nos rotations de picks");
    act(() => sourceButtons(banDetail())[0].props.onClick());
    expect(onSubsectionChange).toHaveBeenCalledWith("relecture", "d2");
    act(() => renderer.update(view("relecture", "d2")));
    expect(chosen("Draft à revoir")).toBe("d2");
    expect(focus).toHaveBeenCalledOnce();
    expect(banButtons()).toHaveLength(0);
    act(() => renderer.update(view("relecture", "d1")));
    expect(chosen("Draft à revoir")).toBe("d1");
    act(() => renderer.update(view("rotations")));
    expect(text()).toContain("Nos rotations de picks");
    expect(renderer.root.findAllByType(DraftChronology)).toHaveLength(0);
    act(() => renderer.update(view("bans")));
    expect(banNames()).toEqual(["Lux"]);
  });
  it("combines side, patch and format filters and excludes unavailable source drafts", async () => {
    const blue = anotherDraft("blue", {}, { patch: "26.19" });
    const fearless = anotherDraft("fearless", { allySide: "red" }, { patch: "26.20", fearless: true });
    const ironman = anotherDraft("ironman", { allySide: "red" }, { ironman: true });
    apiFetch.mockResolvedValue({ ...payload, drafts: [blue, fearless, ironman] }); await mount();
    expect(draftCount()).toBe("3");
    choose("Côté de notre équipe", "red");
    expect(draftCount()).toBe("2");
    expect(field("Draft à revoir").findByType("select").props.value).toBe("fearless");
    choose("Patch de la draft", "26.20");
    expect(draftCount()).toBe("1");
    choose("Format de draft", "standard");
    expect(draftCount()).toBe("0");
    expect(text()).toContain("Aucune draft dans cette sélection");
    expect(sourceButtons()).toHaveLength(0);
    choose("Format de draft", "fearless");
    expect(draftCount()).toBe("1");
    expect(field("Draft à revoir").findByType("select").props.value).toBe("fearless");
    choose("Format de draft", ""); choose("Patch de la draft", "unknown");
    expect(draftCount()).toBe("1");
    expect(field("Draft à revoir").findByType("select").props.value).toBe("ironman");
    choose("Format de draft", "ironman");
    expect(draftCount()).toBe("1");
  });
  it("resets champion, phase and source selection when the scope changes", async () => {
    const second = anotherDraft("d2", { opponentId: "other" }, { redBans: ["Zed", "Lux", "Zyra", "Vi", "Ivern"] });
    apiFetch.mockResolvedValue({ ...payload, drafts: [row, second] }); await mount();
    choose("Phase des bans", "2"); search("Syndra");
    expect(banNames()).toEqual(["Syndra"]);
    choose("Équipe adverse liée", "other");
    expect(chosen("Phase des bans")).toBe("all");
    expect(field("Rechercher un champion banni").findByType("input").props.value).toBe("");
    expect(banNames()).not.toContain("Syndra");
    expect(sourceButtons().every((button) => content(button).includes("series-d2"))).toBe(true);
    expect(field("Draft à revoir").findByType("select").props.value).toBe("d2");
  });
  it("retains legacy ban observations without inventing their phase or rotations", async () => {
    apiFetch.mockResolvedValue({ ...payload, drafts: [{ ...row, snapshot: { ...snapshot, orderEvidence: undefined } }] }); await mount();
    search("Syndra");
    expect(banNames()).toEqual(["Syndra"]);
    expect(content(banDetail())).toContain("1/1 drafts");
    expect(content(banDetail())).toContain("Sans phase vérifiée1");
    expect(renderer.root.findAllByProps({ className: "draft-ban-slots" })).toHaveLength(0);
    expect(content(banDetail())).not.toContain("Exemple · ban");
    expect(renderer.root.findAllByProps({ className: "draft-rotation" })).toHaveLength(0);
    expect(text()).toContain("Aucune rotation vérifiée dans cette position.");
    choose("Phase des bans", "1");
    expect(banNames()).toEqual([]);
    choose("Phase des bans", "2");
    expect(banNames()).toEqual([]);
  });
  it("shows every declared player affected by a shared champion and supports role filtering", async () => {
    const players = [
      { id: "p1", team_id: "team1", name: "Nyx", role: "JGL" },
      { id: "p2", team_id: "team1", name: "Rune", role: "SUP" },
      { id: "outsider", team_id: "another-team", name: "Joueur extérieur", role: "SUP" },
    ];
    const championPool = [
      { id: "pool1", team_id: "team1", player_id: "p1", champion: "Poppy", role: "JGL", source: "manual", status: "lock" },
      { id: "pool2", team_id: "team1", player_id: "p2", champion: "Poppy", role: "SUP", source: "riot_manual", status: "pocket" },
      { id: "pool3", team_id: "team1", player_id: "p1", champion: "MonkeyKing", role: "JGL", source: "manual", status: "lock" },
      { id: "outside", team_id: "another-team", player_id: "outsider", champion: "Poppy", role: "SUP", source: "manual", status: "lock" },
    ];
    apiFetch.mockResolvedValue(payload); await mount({ players, championPool });
    const poolSummary = renderer.root.findAllByType("summary").find((node) => content(node).includes("Qui perd des options ?"));
    expect(content(poolSummary)).toContain("2 joueurs concernés");
    choose("Rôle concerné", "SUP");
    expect(banNames()).toEqual(["Poppy"]);
    expect(content(banDetail())).toContain("NyxJGL · Confiance");
    expect(content(banDetail())).toContain("RuneSUP · Situationnel");
    expect(content(banDetail())).not.toContain("Joueur extérieur");
    expect(content(banDetail())).toContain("Aucun rôle joué vérifiable");
    expect(content(banDetail())).toContain("le rapprochement ne prouve pas l’intention du ban.");
    choose("Bans à analyser", "ally");
    expect(renderer.root.findAllByProps({ className: "draft-pool-players" })).toHaveLength(0);
    expect(content(banDetail())).not.toContain("Nyx");
  });
  it("groups red-first ally picks in opening rotations instead of assuming blue always opens", async () => {
    const redFirst = anotherDraft("red-first", { allySide: "red" }, {
      firstPick: "red", orderEvidence: { ...snapshot.orderEvidence, firstPick: "red" },
    });
    apiFetch.mockResolvedValue({ ...payload, drafts: [redFirst] }); await mount();
    const opening = renderer.root.findAllByProps({ className: "draft-rotation" });
    expect(opening).toHaveLength(3);
    expect(content(opening[0])).toContain("Ouverture · premier pick");
    expect(content(opening[0])).toContain("Yunara");
    expect(content(opening[0])).not.toContain("Aatrox");
    choose("Notre position dans la sélection", "responding");
    expect(renderer.root.findAllByProps({ className: "draft-rotation" })).toHaveLength(0);
    expect(text()).toContain("Aucune rotation vérifiée dans cette position.");
  });
  it("translates the analysis while preserving the selected phase and champion search", async () => {
    apiFetch.mockResolvedValue(payload); await mount();
    choose("Phase des bans", "1"); search("Poppy");
    await act(async () => { await setLanguage("en", { persist: false }); });
    expect(renderer.root.findAllByType("h3").map(content)).toContain("Bans against us");
    expect(text()).toContain("Understand the data");
    expect(text()).toContain("Compare pick priorities");
    expect(text()).toContain("These lists describe opponents' picks.");
    expect(chosen("Bans to analyze")).toBe("enemy");
    expect(field("Search for a banned champion").findByType("input").props.value).toBe("Poppy");
    expect(banNames()).toEqual(["Poppy"]);
    expect(text()).not.toContain("Ce qu’on nous retire");
    expect(sourceButtons().some((button) => content(button).includes("OPIF"))).toBe(true);
    await act(async () => { await setLanguage("es", { persist: false }); });
    expect(text()).toContain("Entender los datos");
    expect(text()).toContain("Comparar las prioridades de selección");
    expect(text()).toContain("Estas listas describen las selecciones rivales.");
    expect(chosen("Fase de bloqueos")).toBe("1");
    expect(banNames()).toEqual(["Poppy"]);
    await act(async () => { await setLanguage("fr", { persist: false }); });
    expect(chosen("Phase des bans")).toBe("1");
    expect(banNames()).toEqual(["Poppy"]);
  });
  it("has a shareable analyses route", () => {
    expect(trendsPath({ panel: "drafts" })).toBe("/tendances?rubrique=drafts");
    expect(readTrendsRoute({ path: "/tendances", search: "?rubrique=drafts" }).panel).toBe("drafts");
  });
});
