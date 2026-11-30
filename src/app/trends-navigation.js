export const TREND_PANELS = [
  { id: "coach", label: "Synthèse", sections: [
    { id: "priorite", label: "Priorité" }, { id: "plan", label: "Plan de jeu" }, { id: "debrief", label: "Débrief" },
  ] },
  { id: "evolution", label: "Évolution", sections: [
    { id: "courbe", label: "Courbe" }, { id: "parties", label: "Parties" },
  ] },
  { id: "comparison", label: "Comparer", sections: [
    { id: "equipe", label: "Équipe" }, { id: "roles", label: "Par rôle" }, { id: "cotes", label: "Par côté" },
  ] },
  { id: "statistics", label: "Statistiques", sections: [
    { id: "vision", label: "Vision" }, { id: "combat", label: "Combat" }, { id: "farm", label: "Farm (CS)" }, { id: "economy", label: "Économie" },
  ] },
  { id: "draft", label: "Champions", sections: [
    { id: "apercu", label: "Aperçu" }, { id: "compositions", label: "Compos et duos" }, { id: "champions", label: "Picks" },
  ] },
  { id: "drafts", label: "Drafts & bans", sections: [
    { id: "bans", label: "Bans" }, { id: "rotations", label: "Rotations" }, { id: "relecture", label: "Relecture" },
  ] },
  { id: "playstyle", label: "Style de jeu", sections: [
    { id: "collectif", label: "Collectif" }, { id: "roles", label: "Rôles" }, { id: "entrainement", label: "Entraînement" },
  ] },
];
export const TREND_PANEL_IDS = TREND_PANELS.map(({ id }) => id);
export const DRAFT_DETAIL_IDS = ["pick-repere", "confort", "profil", "compositions", "duos", "a-revoir", "roles"];

function canonicalTrendPanel(panel) {
  const canonical = panel === "ai-objectives" ? "playstyle" : panel;
  return TREND_PANEL_IDS.includes(canonical) ? canonical : "coach";
}

export function detailSubsection(detail) {
  return ["profil", "compositions", "duos"].includes(detail) ? "compositions" : "champions";
}

function panelSections(panel) {
  return TREND_PANELS.find(({ id }) => id === canonicalTrendPanel(panel)).sections;
}

function resolveSubsection(panel, requested) {
  const sections = panelSections(panel);
  return sections.find(({ id }) => id === requested)?.id
    || (panel === "ai-objectives" ? "entrainement" : sections[0].id);
}

export function isTrendDetailPath(path = "") {
  return DRAFT_DETAIL_IDS.some((id) => path.replace(/\/+$/, "") === `/tendances/draft/${id}`);
}

export function readTrendsRoute(route = {}) {
  const params = new URLSearchParams(route.search || "");
  const detail = isTrendDetailPath(route.path) ? route.path.replace(/\/+$/, "").split("/").at(-1) : "";
  const requestedPanel = params.get("rubrique");
  const panel = detail ? "draft" : canonicalTrendPanel(requestedPanel);
  const draftId = panel === "drafts" ? params.get("draft") : "";
  const subsection = detail ? detailSubsection(detail) : draftId ? "relecture"
    : resolveSubsection(requestedPanel, params.get("vue"));
  return {
    detail, panel, subsection,
    ...(draftId ? { draftId } : {}),
    category: params.get("contexte") || "",
    period: ["5", "10", "20"].includes(params.get("periode")) ? params.get("periode") : "all",
  };
}

export function trendsPath({ detail = "", panel = "coach", category = "", period = "all", subsection = "", draftId = "" } = {}) {
  const hasDetail = DRAFT_DETAIL_IDS.includes(detail);
  const canonicalPanel = canonicalTrendPanel(panel);
  const params = new URLSearchParams();
  if (!hasDetail && canonicalPanel !== "coach") params.set("rubrique", canonicalPanel);
  if (!hasDetail) {
    const activeSubsection = resolveSubsection(panel, subsection);
    if (canonicalPanel === "drafts" && activeSubsection === "relecture" && draftId) params.set("draft", draftId);
    else if (activeSubsection !== panelSections(panel)[0].id) params.set("vue", activeSubsection);
  }
  if (category) params.set("contexte", category);
  if (["5", "10", "20"].includes(period)) params.set("periode", period);
  const query = params.toString();
  return `${hasDetail ? `/tendances/draft/${detail}` : "/tendances"}${query ? `?${query}` : ""}`;
}
