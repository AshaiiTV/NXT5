import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { AlertTriangle } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlayerUltimateProfile, ProfileHistoryView } from "../pages/workspace/PlayerUltimateProfile.jsx";
import { ProfileShowcase } from "../components/profile/ProfileShowcase.jsx";
import { ProfileNavigation } from "../pages/workspace/ProfileNavigation.jsx";
import { TrendsOverview } from "../components/trends/TrendsOverview.jsx";
import { ProgressionObjectives } from "../components/trends/ProgressionObjectives.jsx";
import { SelectInput } from "../components/ui/Core.jsx";
import { analysisCopy } from "../components/trends/analysis-copy.js";

vi.mock("../utils/profile-showcase-canvas.js", () => ({ drawProfileShowcase: vi.fn(), loadProfileShowcaseAssets: vi.fn(async () => ({ art: null, logo: null, mark: null })) }));

let renderer;
afterEach(() => { act(() => renderer?.unmount()); renderer = null; vi.unstubAllGlobals(); });
const text = (node) => typeof node === "string" ? node : (node?.children || []).map(text).join("");
const mount = (element) => { act(() => { renderer = TestRenderer.create(element); }); return renderer; };

describe("profile and analyses reading order", () => {
  it("paginates the filtered history at the selected size and returns to page one when it changes", () => {
    const rows = Array.from({ length: 105 }, (_, index) => ({
      champion: index < 51 ? "Ahri" : "Jinx",
      match: { id: String(index), game_date: "2026-11-22", result: "Victoire" },
    }));
    mount(<ProfileHistoryView rows={rows} />);
    const select = (label, value) => act(() => renderer.root.findAllByType(SelectInput).find((field) => field.props.label === label).props.onChange(value));
    const next = () => act(() => renderer.root.findAllByType("button").find((button) => text(button) === "Suivante").props.onClick());
    const matches = () => renderer.root.findAllByType("article");
    expect(matches()).toHaveLength(10);
    select("Parties par page", "20");
    expect(matches()).toHaveLength(20);
    select("Champion", "Ahri");
    next();
    expect(text(renderer.root.findByType("nav"))).toContain("Page 2 sur 3");
    select("Parties par page", "50");
    expect(text(renderer.root.findByType("nav"))).toContain("Page 1 sur 2");
    expect(matches()).toHaveLength(50);
    next();
    expect(matches()).toHaveLength(1);
    select("Parties par page", "100");
    expect(matches()).toHaveLength(51);
    expect(renderer.root.findAllByType("nav")).toHaveLength(0);
    select("Champion", "");
    expect(matches()).toHaveLength(100);
  });

  it("shows the Wrapped without a review prompt, keeps explanations folded, and retains scoped navigation", async () => {
    vi.stubGlobal("document", { fonts: { ready: Promise.resolve() } });
    vi.stubGlobal("window", { location: new URL("https://nxt5.test/mon-profil?player=p1") });
    const navigate = vi.fn();
    const player = { id: "p1", team_id: "t1", name: "Joueur test", role: "MID" };
    const match = { id: "source-1", team_id: "t1", result: "Victoire", game_date: "2026-09-20", participants: [{ id: "row", player_id: "p1", team_key: "ALLY", role: "MID", champion: "Ahri", kills: 4, deaths: 2, assists: 6, kill_participation: 60 }] };
    await act(async () => { mount(<PlayerUltimateProfile data={{ players: [player], matches: [match], teams: [{ id: "t1" }] }} selectedTeamId="t1" user={{ id: "reader" }} route={{ path: "/mon-profil", search: "?player=p1" }} navigate={navigate} />); });
    await act(async () => { await import("../components/profile/ProfileShowcase.jsx"); });
    expect(renderer.root.findByType(ProfileShowcase).props.embedded).toBe(true);
    const panel = renderer.root.findByProps({ id: "profile-panel" });
    const content = text(panel);
    expect(content.indexOf("Ton Wrapped")).toBeGreaterThanOrEqual(0);
    expect(content.indexOf("Ton Wrapped")).toBeLessThan(content.indexOf("Données et méthode de cette édition"));
    expect(content).not.toContain("À vérifier en débrief");
    expect(renderer.root.findAllByProps({ className: "profile-showcase-card-facts" })).toHaveLength(1);
    expect(content).toContain("Part des éliminations de l’équipe");
    expect(content).toContain("Les CS comptent les sbires et monstres tués");
    expect(panel.findAllByType("details").every((detail) => !detail.props.open)).toBe(true);
    act(() => renderer.root.findByType(ProfileNavigation).props.onChange("history"));
    expect(navigate).toHaveBeenCalledWith("/mon-profil/historique?player=p1");
    expect(renderer.root.findByProps({ id: "profile-panel" }).props["aria-label"]).toBe("Historique");
  });

  it("keeps the profile mobile selector on the same route keys as the tabs", () => {
    const onChange = vi.fn();
    mount(<ProfileNavigation activeId="pool" onChange={onChange} />);
    expect(renderer.root.findByProps({ id: "profile-tab-pool" }).props["aria-selected"]).toBe(true);
    const select = renderer.root.findByType(SelectInput);
    expect(select.props.value).toBe("pool");
    act(() => select.props.onChange("coaching"));
    expect(onChange).toHaveBeenCalledWith("coaching");
  });

  it("discloses secondary analyses while preserving exact source objects and the playstyle action", () => {
    const sourceGames = Object.freeze([{ id: "source-1", title: "Game personnelle" }]);
    const objective = Object.freeze({ title: "Réduire les morts gratuites", why: "Les deaths montent trop haut pour transformer les bons plans en games contrôlées.", sourceGames });
    const plan = Object.freeze({ title: "Engage", value: "3 games", text: "Un pattern à revoir dans la review.", sourceGames, toneName: "cyan" });
    const onOpenSources = vi.fn();
    const onPlaystyle = vi.fn();
    const overview = (subsection) => <TrendsOverview subsection={subsection} objective={objective} plan={plan} roles={[]} briefs={[{ label: "Objectifs", title: "Premier objectif", text: "3 games", sourceGames }]} alerts={[{ title: "Vision", text: "À vérifier", action: "Ouvrir la VOD", icon: AlertTriangle }]} onOpenSources={onOpenSources} onPlaystyle={onPlaystyle} />;
    mount(overview("priorite"));
    expect(text(renderer.toJSON())).toContain("Revoir les situations de mort");
    expect(renderer.root.findAllByType("details").every((detail) => !detail.props.open)).toBe(true);
    const button = (label) => renderer.root.findAllByType("button").find((node) => text(node).includes(label));
    act(() => button("Vérifier les parties concernées").props.onClick());
    expect(onOpenSources.mock.calls[0][0].games).toBe(sourceGames);
    expect(button("Examiner les parties de ce plan")).toBeUndefined();
    act(() => button("Comprendre notre style de jeu").props.onClick());
    expect(onPlaystyle).toHaveBeenCalledOnce();
    act(() => renderer.update(overview("plan")));
    act(() => button("Examiner les parties de ce plan").props.onClick());
    expect(onOpenSources.mock.calls[1][0].games).toBe(sourceGames);
    expect(button("Vérifier les parties concernées")).toBeUndefined();
    act(() => renderer.update(overview("debrief")));
    expect(text(renderer.toJSON())).toContain("Premier objectif");
    expect(text(renderer.toJSON())).toContain("Autres points de vigilance");
    expect(button("Examiner les parties de ce plan")).toBeUndefined();
    expect(objective.title).toBe("Réduire les morts gratuites");
    expect(sourceGames[0].title).toBe("Game personnelle");
  });

  it("explains proposed objectives without changing targets or source selection", () => {
    const sourceGames = [{ id: "one" }];
    const onOpenSources = vi.fn();
    const onOpenContracts = vi.fn();
    mount(<ProgressionObjectives teamObjective={{ title: "Vision", why: "À vérifier", target: "<= 16 morts équipe par game", current: "18 morts/G", sourceGames }} roleObjectives={[]} gamesCount={3} onOpenSources={onOpenSources} onOpenContracts={onOpenContracts} />);
    expect(text(renderer.toJSON())).toContain("≤ 16 morts équipe par partie");
    expect(text(renderer.toJSON())).toContain("18 morts par partie");
    expect(text(renderer.toJSON())).toContain("Cibles proposées à partir de cette sélection");
    const buttons = renderer.root.findAllByType("button");
    act(() => buttons[0].props.onClick());
    expect(onOpenSources.mock.calls[0][0].games).toBe(sourceGames);
    act(() => buttons[1].props.onClick());
    expect(onOpenContracts).toHaveBeenCalledOnce();
  });

  it("distinguishes lane differences from individual CS counts and keeps French agreements", () => {
    const roleObjective = Object.freeze({ role: "MID", title: "Stabiliser la lane", target: "CS10 >= -3 pendant 3 games", current: "CS10 -8.0", why: "Les reviews doivent vérifier la lane." });
    mount(<ProgressionObjectives teamObjective={{ title: "Vision", why: "À vérifier", target: "Vision diff positive sur le prochain bloc", current: "-5", sourceGames: [] }} roleObjectives={[roleObjective]} gamesCount={3} />);
    const content = text(renderer.toJSON());
    expect(content).toContain("Écart de vision positif sur la prochaine session");
    expect(content).toContain("Les débriefs doivent vérifier la lane.");
    expect(content).toContain("écart de sbires à 10 min face au rôle adverse (CS10) ≥ -3 pendant 3 parties");
    expect(content).toContain("écart de sbires à 10 min face au rôle adverse (CS10) -8.0");
    expect(analysisCopy("CS10 >= 72 sur 2/3 games")).toBe("sbires à 10 min (CS10) >= 72 sur 2/3 parties");
    expect(analysisCopy("CS10 >= 70 sur 2/3 games")).toBe("sbires à 10 min (CS10) >= 70 sur 2/3 parties");
    expect(roleObjective.target).toBe("CS10 >= -3 pendant 3 games");
  });
});
