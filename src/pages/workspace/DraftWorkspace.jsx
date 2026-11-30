import { useLanguage } from "../../i18n/useLanguage.js";
import { t } from "../../i18n/translate.js";
import "../../styles/champion-pool.css";
import "../../styles/compositions.css";
import { Swords, Crown, Sparkles, Download, Search, Users, Trash2, BookOpen, Check, ChevronDown, Loader2, Plus, X, Clipboard, RefreshCw } from "lucide-react";
import { DRAFT_VIEW_ROUTES } from "../../app/constants.jsx";
import { draftPathFromView, draftViewFromPath, openAppPath } from "../../app/routing.js";
import { TabNav, Badge, Button, EmptyState, PageHeader, SelectInput, Surface, TextAreaInput, TextInput } from "../../components/ui/Core.jsx";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "../../api/client.js";
import { RoleIcon } from "../../components/brand/BrandAssets.jsx";
import { cx } from "../../app/helpers.js";
import { compositionSlots, emptyCompositionSlots, jsonList, resolveCompositionPick } from "../../utils/planning.js";
import { CHAMPION_IDS, knownChampionId } from "../../../shared/champion-catalog.js";
import { POOL_TIER_LABELS, championKey, championAssetId, championDisplayName, championPoolRowsByTier, exportChampionTierListPng, canStaffManage, isGameplayRole, championPoolStatus, CHAMPION_TIERS, championTierColumnFrame, championTierColumnGlow, ChampionTierMark, championMatchesLane, ALL_CHAMPION_STYLE_TAGS, championPoolStatusLabel, ChampionPortrait, compositionIdentity, championStyleTone, tagLabel, COMP_ROLES, championPoolStatusTone, championStyleTags } from "./workspace-shared.jsx";
import { exportTeamChampionPoolsPng } from "./team-champion-pools-png.js";
import { roleLabel } from "./shell-shared.jsx";
import { DraftRoomWorkspace } from "../../components/draft/LiveDraftRoom.jsx";
import DraftAssistance from "../../components/draft/DraftAssistance.jsx";
import { playerRosterStatus, rosterStatusMeta } from "../../utils/roster.js";

function championOptions() {
  return [...CHAMPION_IDS].sort((a, b) => championDisplayName(a).localeCompare(championDisplayName(b)));
}
const COMPOSITION_CHAMPIONS = championOptions();

const CHAMPION_TAG_DEFINITIONS = [
  ["engage", "Ouvre les combats avec une initiation claire."],
  ["dive", "Atteint rapidement les champions fragiles à l’arrière de l’équipe adverse."],
  ["front-to-back", "Combat de l’avant vers l’arrière, en protégeant les champions qui infligent les dégâts."],
  ["teamfight", "Fort quand les cinq joueurs combattent ensemble."],
  ["pick", "Cherche à isoler une cible avant un objectif ou une rotation."],
  ["poke", "Réduit les points de vie adverses à distance avant de lancer le combat."],
  ["siege", "Met la pression sur les tours et les objectifs fixes."],
  ["side", "Crée de la pression sur une voie latérale, en haut ou en bas de la carte."],
  ["duel", "Fort en 1v1 ou dans les escarmouches isolées."],
  ["scaling", "Devient plus puissant avec le temps, les niveaux ou les objets."],
  ["early", "Peut prendre l’avantage dès le début de partie."],
  ["tempo", "Aide l’équipe à agir avant l’adversaire, par ses déplacements ou autour des objectifs."],
  ["snowball", "Devient plus menaçant avec une avance en début de partie."],
  ["assassin", "Menace explosive sur les cibles fragiles."],
  ["burst", "Inflige beaucoup de dégâts sur une fenêtre courte."],
  ["control", "Limite les déplacements adverses et défend une zone grâce à ses sorts."],
  ["frontline", "Peut tenir l'espace devant l'équipe."],
  ["peel", "Protège un allié fragile contre les champions qui l’attaquent."],
  ["utility", "Aide ses alliés avec de la vision, des contrôles ou des améliorations temporaires."],
  ["objective", "Aide à prendre les dragons, le Baron Nashor, le Héraut ou les tours."],
  ["roam", "Peut quitter sa voie pour aider dans les autres zones de la carte."],
  ["skirmish", "Fort dans les combats courts à 2v2 ou 3v3."],
  ["reset", "Peut enchaîner les actions après une élimination."],
  ["disengage", "Permet d’interrompre l’attaque adverse et de se retirer."],
  ["lockdown", "Peut immobiliser une cible de manière fiable."],
  ["sustain", "Apporte du soin ou de la régénération pour durer dans les combats."],
  ["safe", "Peut jouer avec peu de ressources ou limiter les risques."],
  ["lane", "Peut prendre l’avantage sur sa voie et libérer du temps pour agir ailleurs."],
  ["farm", "A besoin d’or et d’expérience, obtenus sur les sbires et monstres, pour devenir efficace."],
  ["cover", "Protège une action alliée ou accompagne une prise de risque."],
  ["gank", "Aide à surprendre un adversaire sur sa voie avec le renfort d’un allié."],
  ["disrupt", "Dérange le plan adverse et casse les formations."],
  ["anti-dive", "Répond bien aux compositions qui veulent rentrer dans l'équipe."],
  ["self-peel", "Dispose d'outils personnels pour survivre à une menace."],
  ["attach", "Renforce un allié auquel il est lié."],
  ["flank", "Menace forte quand il arrive sur le côté ou dans le dos."],
  ["simple", "Plan de jeu direct, facile à exécuter."],
  ["playmaker", "Peut créer une action décisive grâce à sa précision ou au moment choisi."],
  ["standard", "Profil équilibré sans identité dominante détectée."],
];

const COUNTER_TAG_RULES = {
  engage: [["disengage", 20, "Disengage"], ["peel", 14, "Peel carry"], ["control", 10, "Contrôle zone"], ["poke", 8, "Punition avant go"]],
  dive: [["peel", 22, "Anti-dive"], ["disengage", 18, "Stop entrée"], ["lockdown", 12, "Lockdown cible"], ["frontline", 8, "Frontline solide"]],
  poke: [["engage", 18, "Engage rapide"], ["sustain", 16, "Sustain poke"], ["dive", 10, "Dive backline"], ["safe", 8, "Tenue longue distance"]],
  siege: [["engage", 16, "Force sous pression"], ["waveclear", 14, "Waveclear"], ["dive", 10, "Casse siège"], ["flank", 8, "Angle de flank"]],
  scaling: [["early", 18, "Punition early"], ["snowball", 14, "Snowball"], ["pick", 10, "Catch avant spikes"], ["objective", 8, "Objectifs rapides"]],
  "front-to-back": [["dive", 16, "Menace carry"], ["flank", 14, "Angle latéral"], ["assassin", 12, "Pression backline"], ["poke", 8, "Désorganise frontline"]],
  side: [["engage", 14, "Force mid"], ["duel", 12, "Réponse side"], ["pick", 10, "Punition rotation"], ["waveclear", 8, "Stabilise mid"]],
  pick: [["frontline", 12, "Absorbe pick"], ["disengage", 12, "Annule ouverture"], ["safe", 10, "Réduit catches"], ["vision", 8, "Contrôle vision"]],
  assassin: [["peel", 18, "Protège cible"], ["lockdown", 14, "Contrôle assassin"], ["frontline", 10, "Réduit accès"], ["exhaust", 8, "Réponse burst"]],
  early: [["safe", 12, "Stabilise early"], ["scaling", 8, "Survit puis dépasse"], ["waveclear", 8, "Limite tempo"], ["vision", 8, "Sécurise lanes"]],
  teamfight: [["split", 14, "Étire map"], ["poke", 12, "Affaiblit fight"], ["disengage", 10, "Refuse 5v5"], ["flank", 8, "Casse formation"]],
  control: [["dive", 14, "Traverse zone"], ["poke", 10, "Conteste distance"], ["flank", 10, "Hors angle"], ["tempo", 8, "Setup avant zone"]],
  frontline: [["poke", 12, "Use frontline"], ["scaling", 10, "Outscale tanks"], ["duel", 8, "Pression side"], ["dps", 8, "DPS continu"]],
  peel: [["poke", 12, "Force backline"], ["side", 10, "Évite front-to-back"], ["engage", 8, "Multi angles"], ["objective", 8, "Force déplacement"]],
  utility: [["pick", 12, "Punition rotations"], ["burst", 10, "Supprime value"], ["assassin", 8, "Menace enchanteur"], ["dive", 8, "Accès backline"]],
  objective: [["tempo", 14, "Setup avant"], ["pick", 12, "Isoler setup"], ["control", 8, "Bloque rivière"], ["poke", 8, "Conteste objectif"]],
  tempo: [["waveclear", 10, "Ralentit tempo"], ["scaling", 8, "Absorbe puis dépasse"], ["safe", 8, "Limite ouvertures"], ["control", 8, "Casse rotations"]],
  burst: [["frontline", 12, "Absorbe burst"], ["sustain", 10, "Récupère trade"], ["peel", 8, "Protège cible"], ["safe", 8, "Évite fenêtre"]],
  snowball: [["safe", 12, "Coupe accélération"], ["control", 10, "Stabilise zones"], ["scaling", 8, "Joue temps"], ["waveclear", 8, "Freine push"]],
  sustain: [["burst", 12, "Tue avant sustain"], ["pick", 10, "Cible isolée"], ["objective", 8, "Convertit fenêtres"], ["poke", 6, "Force ressources"]],
  roam: [["vision", 12, "Track roam"], ["waveclear", 10, "Punition wave"], ["tempo", 8, "Match rotations"]],
  skirmish: [["frontline", 10, "Stabilise skirmish"], ["control", 10, "Zone fight court"], ["scaling", 8, "Refuse trade tôt"]],
  reset: [["lockdown", 12, "Stop reset"], ["peel", 10, "Protège exécution"], ["burst", 8, "Tue avant reset"]],
  disengage: [["poke", 10, "Force reculs"], ["siege", 8, "Pression structures"], ["side", 8, "Déplace fight"]],
  lockdown: [["poke", 8, "Joue hors portée"], ["frontline", 8, "Absorbe CC"], ["utility", 6, "Nettoie fenêtre"]],
  lane: [["safe", 10, "Stabilise lane"], ["roam", 8, "Évite duel lane"], ["waveclear", 8, "Casse prio"]],
  farm: [["early", 10, "Punition PvE"], ["invade", 8, "Pression jungle"], ["tempo", 8, "Accélère carte"]],
};

const DIRECT_COUNTERS = {
  Aatrox: ["Fiora", "Irelia", "Malphite", "Poppy"],
  Ahri: ["Galio", "Lissandra", "Naafiri", "Vex"],
  Akali: ["Galio", "Lissandra", "Malzahar", "Vex"],
  Aphelios: ["Caitlyn", "Draven", "Nautilus", "Varus"],
  Ashe: ["Blitzcrank", "Draven", "Nautilus", "Samira"],
  Caitlyn: ["Jhin", "Sivir", "Varus", "Ziggs"],
  Darius: ["Gnar", "Jayce", "Quinn", "Vayne"],
  Draven: ["Ashe", "Caitlyn", "Nautilus", "Varus"],
  Ezreal: ["Caitlyn", "Draven", "Kalista", "Varus"],
  Fiora: ["Malphite", "Poppy", "Quinn", "Renekton"],
  Galio: ["Azir", "Cassiopeia", "Tristana", "Vladimir"],
  Gwen: ["Fiora", "Jax", "Renekton", "Tryndamere"],
  Hwei: ["Fizz", "Naafiri", "Talon", "Zed"],
  Jax: ["Gragas", "Kennen", "Malphite", "Poppy"],
  Jinx: ["Draven", "Nautilus", "Twitch", "Varus"],
  Kaisa: ["Caitlyn", "Draven", "Varus", "Xayah"],
  Kalista: ["Ashe", "Caitlyn", "Varus", "Vayne"],
  Karma: ["Blitzcrank", "Nautilus", "Pyke", "Rakan"],
  Leblanc: ["Galio", "Lissandra", "Malzahar", "Vex"],
  LeeSin: ["Ivern", "Poppy", "Rammus", "Sejuani"],
  Lissandra: ["Anivia", "Cassiopeia", "Orianna", "Viktor"],
  Locke: ["Galio", "Lissandra", "Malzahar", "Vex"],
  Lucian: ["Caitlyn", "Draven", "Varus", "Vayne"],
  Lux: ["Blitzcrank", "Nautilus", "Pyke", "Zyra"],
  Malphite: ["Gwen", "Mordekaiser", "Sylas", "Vladimir"],
  Milio: ["Blitzcrank", "Nautilus", "Pyke", "Rakan"],
  Nautilus: ["Janna", "Morgana", "Rakan", "Taric"],
  Nocturne: ["Ivern", "Lulu", "Poppy", "Rammus"],
  Orianna: ["Fizz", "Syndra", "Talon", "Zed"],
  Rakan: ["Janna", "Morgana", "Poppy", "Thresh"],
  Renekton: ["Gnar", "Kennen", "Quinn", "Vayne"],
  Sejuani: ["Ivern", "Lillia", "Olaf", "Trundle"],
  Seraphine: ["Blitzcrank", "Nautilus", "Pyke", "Zyra"],
  Tristana: ["Caitlyn", "Draven", "Syndra", "Varus"],
  Varus: ["Draven", "Nautilus", "Samira", "Sivir"],
  Viego: ["Ivern", "Poppy", "Rammus", "Sejuani"],
  Xayah: ["Caitlyn", "Jinx", "Seraphine", "Sivir"],
  Yunara: ["Caitlyn", "Draven", "Nautilus", "Varus"],
  Zeri: ["Caitlyn", "Draven", "Nautilus", "Varus"],
};

const COMPOSITION_TAG_DEFINITIONS = [
  ["blue side", "Composition prévue pour jouer du côté bleu de la carte."],
  ["red side", "Composition prévue pour jouer du côté rouge de la carte."],
  ["scrim", "Étiquette libre pour retrouver les compositions travaillées en entraînement."],
  ["BO", "Étiquette libre pour préparer une série de plusieurs matchs."],
];

function championTierByStatus(status) {
  return CHAMPION_TIERS.find((tier) => tier.id === status) || CHAMPION_TIERS.find((tier) => tier.id === "work") || CHAMPION_TIERS[0];
}

function ChampionMasteryPortrait({ row, champion, alt, className = "h-12 w-12 rounded-xl" }) {
  useLanguage();
  return <span className={cx("relative inline-flex shrink-0 overflow-visible", className)}>
    <ChampionPortrait row={row} champion={champion || row?.champion} alt={alt || champion || row?.champion} className="h-full w-full rounded-[inherit] object-cover" />
  </span>;
}

function ChampionTierCard({ row, canManage, saving, onDragStart, onDelete, onMove }) {
  useLanguage();
  const name = championDisplayName(row.champion);
  return <div draggable={canManage && !saving} onDragStart={(event) => onDragStart(event, row)} className="nxt5-pool-pick">
    <ChampionMasteryPortrait row={row} alt={name} className="h-9 w-9 rounded-lg" />
    <span className="nxt5-pool-pick-name" title={name}>{name}</span>
    {canManage && <>
      <span className="nxt5-pool-move">
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        <select aria-label={t("Déplacer {0}", [name])} title={t("Déplacer {0}", [name])} value={championPoolStatus(row)} disabled={saving} onChange={(event) => onMove(row.champion, event.target.value, row.id)}>
          {CHAMPION_TIERS.map((tier) => <option key={tier.id} value={tier.id}>{t(POOL_TIER_LABELS[tier.id])}</option>)}
        </select>
      </span>
      <button type="button" className="nxt5-pool-remove" aria-label={t("Retirer {0} de la liste", [name])} title={t("Retirer {0}", [name])} onClick={() => onDelete(row)} disabled={saving}><X className="h-3.5 w-3.5" /></button>
    </>}
  </div>;
}

function ChampionSearchTile({ champion, active, existingRow, canManage, saving, onDragStart, onQuickPick }) {
  useLanguage();
  const source = existingRow && ["manual", "riot_manual"].includes(String(existingRow.source || "")) ? existingRow : { champion };
  const name = championDisplayName(champion);
  return <div draggable={canManage && !saving} onDragStart={(event) => onDragStart(event, source)} className={cx("nxt5-pool-search-row", active && "is-in-pool")}>
    <ChampionPortrait champion={champion} alt={name} className="h-10 w-10 shrink-0 rounded-lg object-cover" />
    <div className="nxt5-pool-search-name">
      <span title={name}>{name}</span>
      {active && <small><Check className="h-3 w-3" aria-hidden="true" />{t(" Déjà ajouté")}</small>}
    </div>
    {canManage && <select className="nxt5-pool-classify" aria-label={t("Classer {0}", [name])} value={active ? championPoolStatus(existingRow) : ""} disabled={saving} onChange={(event) => onQuickPick(champion, event.target.value, source.id || null)}>
      <option value="" disabled>{t("Ajouter à…")}</option>
      {CHAMPION_TIERS.map((tier) => <option key={tier.id} value={tier.id}>{t(POOL_TIER_LABELS[tier.id])}</option>)}
    </select>}
  </div>;
}

function ChampionPoolPlayer({ player, selected, count, userId, showStatus = false, onSelect }) {
  useLanguage();
  return <button type="button" className="nxt5-pool-player" aria-pressed={selected} onClick={() => onSelect(player.id)} title={`${player.name}${player.riot_id ? ` · ${player.riot_id}` : ""}`}>
    <RoleIcon role={player.role} />
    <span className="min-w-0">
      <span className="nxt5-pool-player-name">{player.name}</span>
      <span className="nxt5-pool-player-role">{player.role}{showStatus ? ` · ${t(rosterStatusMeta(player).label)}` : ""}{player.user_id && String(player.user_id) === String(userId) ? ` · ${t("Mon profil")}` : ""}</span>
    </span>
    <span className="nxt5-pool-player-count" aria-label={t("{0} champions", [count])}>{count}</span>
  </button>;
}

function declaredPoolsByPlayer(players, rows, teamId) {
  const picksById = new Map(players.map((player) => [String(player.id), new Map()]));
  const playersByName = new Map();
  for (const player of players) {
    const matches = playersByName.get(player.name) || [];
    matches.push(player);
    playersByName.set(player.name, matches);
  }
  for (const row of rows) {
    if (!teamId || String(row.team_id) !== String(teamId) || !["manual", "riot_manual"].includes(row.source)) continue;
    let playerId = row.player_id;
    if (!playerId) {
      const namesakes = playersByName.get(row.player_name) || [];
      const matches = namesakes.length > 1 ? namesakes.filter((player) => player.role === row.role) : namesakes;
      if (matches.length !== 1) continue;
      playerId = matches[0].id;
    }
    const picks = picksById.get(String(playerId));
    const key = championKey(championAssetId(row.champion));
    if (!picks || !key) continue;
    const existing = picks.get(key);
    // A declaration linked to the profile takes precedence over a legacy name match.
    if (!existing || (!existing.player_id && row.player_id)) picks.set(key, row);
  }
  return new Map(players.map((player) => {
    const picks = [...picksById.get(String(player.id)).values()]
      .map((row) => ({ ...row, role: row.role || player.role, status: championPoolStatus(row) }))
      .sort((a, b) => championDisplayName(a.champion).localeCompare(championDisplayName(b.champion)));
    return [player.id, picks];
  }));
}

function Champions({ data, setData, selectedTeamId, pushToast, currentMember, user }) {
  useLanguage();
  const activeTeamId = selectedTeamId || data.teams[0]?.id || null;
  const canManageTeamPool = canStaffManage(currentMember?.role);
  const players = useMemo(() => (data.players || []).filter((player) =>
    activeTeamId && String(player.team_id) === String(activeTeamId) && isGameplayRole(player.role)
  ), [data.players, activeTeamId]);
  const mainPlayers = COMP_ROLES.map((role) => players.find((player) => player.role === role && playerRosterStatus(player) === "MAIN")).filter(Boolean);
  const mainPlayerIds = new Set(mainPlayers.map((player) => player.id));
  const otherPlayers = players.filter((player) => !mainPlayerIds.has(player.id));
  const linkedPlayer = user?.id ? players.find((player) => String(player.user_id || "") === String(user.id)) : null;
  const fallbackPlayer = (!canManageTeamPool && linkedPlayer) || mainPlayers[0] || players.find((player) => playerRosterStatus(player) !== "INACTIVE") || players[0];
  const laneOptions = ["ALL", "TOP", "JGL", "MID", "ADC", "SUP"];
  const [selectedPlayerId, setSelectedPlayerId] = useState("");
  const [query, setQuery] = useState("");
  const [laneFilter, setLaneFilter] = useState("ALL");
  const [saving, setSaving] = useState(false);
  const [localPool, setLocalPool] = useState(data.championPool || []);
  const [exportingTeam, setExportingTeam] = useState(false);
  const teamExportInProgress = useRef(false);
  const libraryRef = useRef(null);
  const otherPlayersRef = useRef(null);
  const selectedPlayer = players.find((player) => player.id === selectedPlayerId) || fallbackPlayer;
  const selectedOtherPlayer = otherPlayers.find((player) => player.id === selectedPlayer?.id);
  const canManageSelectedPool = canManageTeamPool || String(selectedPlayer?.user_id || "") === String(user?.id || "");
  const poolsByPlayer = useMemo(() => declaredPoolsByPlayer(players, localPool, activeTeamId), [players, localPool, activeTeamId]);
  const selectedRows = poolsByPlayer.get(selectedPlayer?.id) || [];
  const selectedChampionByKey = new Map(selectedRows.map((row) => [championKey(championAssetId(row.champion)), row]));
  const hasTeamPicks = players.some((player) => poolsByPlayer.get(player.id).length > 0);
  const visibleChampions = championOptions()
    .filter((champion) => championDisplayName(champion).toLowerCase().includes(query.toLowerCase()))
    .filter((champion) => championMatchesLane(champion, laneFilter));

  useEffect(() => {
    const fallbackPlayerId = fallbackPlayer?.id || "";
    if (!selectedPlayerId && fallbackPlayerId) setSelectedPlayerId(fallbackPlayerId);
    if (selectedPlayerId && !players.some((player) => player.id === selectedPlayerId)) setSelectedPlayerId(fallbackPlayerId);
  }, [activeTeamId, fallbackPlayer?.id, selectedPlayerId, players.map((player) => player.id).join("|")]);

  useEffect(() => {
    if (selectedOtherPlayer && otherPlayersRef.current) otherPlayersRef.current.open = true;
  }, [activeTeamId, selectedOtherPlayer?.id]);

  useEffect(() => {
    if (selectedPlayer?.role && laneOptions.includes(selectedPlayer.role)) setLaneFilter(selectedPlayer.role);
  }, [selectedPlayer?.id]);

  useEffect(() => {
    setLocalPool(data.championPool || []);
  }, [data.championPool]);

  function rowsForTier(status) {
    return selectedRows.filter((row) => row.status === status);
  }

  function exportSelectedTierList() {
    exportChampionTierListPng({ player: selectedPlayer, rowsByTier: championPoolRowsByTier(selectedRows), pushToast });
  }

  async function exportTeamPools() {
    if (teamExportInProgress.current || saving || !hasTeamPicks) return;
    teamExportInProgress.current = true;
    setExportingTeam(true);
    try {
      const team = data.teams.find((item) => String(item.id) === String(activeTeamId));
      const pools = [...mainPlayers, ...otherPlayers].map((player) => ({ player, rows: poolsByPlayer.get(player.id) }));
      await exportTeamChampionPoolsPng({ teamName: team?.name, pools, pushToast });
    } finally {
      teamExportInProgress.current = false;
      setExportingTeam(false);
    }
  }

  function dragPayload(event) {
    try {
      return JSON.parse(event.dataTransfer.getData("application/json") || "{}");
    } catch {
      return {};
    }
  }

  function onDragStart(event, row) {
    if (!canManageSelectedPool) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData("application/json", JSON.stringify({ champion: row.champion, poolId: row.id || null }));
    event.dataTransfer.effectAllowed = "move";
  }

  async function saveChampion(champion, status, poolId = null) {
    if (!canManageSelectedPool || !selectedPlayer || !champion) return;
    const championName = championAssetId(champion) || championDisplayName(champion);
    const championId = championAssetId(champion);
    const existing = poolId
      ? selectedRows.find((row) => String(row.id) === String(poolId))
      : selectedChampionByKey.get(championKey(championId));
    const keepStats = Boolean(existing);
    const optimistic = {
      ...(existing || {}),
      id: existing?.id || `optimistic-${selectedPlayer.id}-${championId}`,
      team_id: activeTeamId,
      player_id: selectedPlayer.id,
      player_name: selectedPlayer.name,
      role: selectedPlayer.role,
      champion: championName,
      status,
      source: existing?.source || "manual",
      games: keepStats ? existing?.games || 0 : 0,
      wins: keepStats ? existing?.wins || 0 : 0,
      losses: keepStats ? existing?.losses || 0 : 0,
      winrate: keepStats ? existing?.winrate || 0 : 0,
      kda: keepStats ? existing?.kda || 0 : 0,
      cs_per_min: keepStats ? existing?.cs_per_min || 0 : 0,
      impact_grade: existing?.impact_grade || "POOL",
    };
    setLocalPool((current) => existing
      ? current.map((row) => row.id === existing.id ? optimistic : row)
      : [...current, optimistic]);
    setSaving(true);
    try {
      const result = await apiFetch("champion-pool-manual", { method: "POST", body: JSON.stringify({ teamId: activeTeamId, playerId: selectedPlayer.id, champion: championName, status, poolId: existing && ["manual", "riot_manual"].includes(String(existing.source || "")) ? existing.id : null, notes: "" }) });
      if (!result?.pick) throw new Error("Confirmation du champion indisponible. Réessaie.");
      setLocalPool((current) => current.map((row) => row.id === optimistic.id ? result.pick : row));
      setData?.((current) => ({ ...current, championPool: [...(current.championPool || []).filter(row => row.id !== existing?.id && row.id !== result.pick.id), result.pick] }));
    } catch (err) {
      setLocalPool((current) => existing
        ? current.map((row) => row.id === existing.id ? existing : row)
        : current.filter((row) => row.id !== optimistic.id));
      pushToast({ type: "red", title: "Modification impossible", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function deletePick(row, options = {}) {
    if (!canManageSelectedPool || !row?.id) return;
    if (options.confirm !== false && !window.confirm(t("Retirer ce champion de la liste du joueur ?"))) return;
    if (String(row.id).startsWith("optimistic-")) {
      setLocalPool((current) => current.filter((item) => item.id !== row.id));
      return;
    }
    const previousPool = localPool;
    setLocalPool((current) => current.filter((item) => item.id !== row.id));
    setSaving(true);
    try {
      await apiFetch("champion-pool-manual", { method: "POST", body: JSON.stringify({ action: "delete", teamId: activeTeamId, poolId: row.id }) });
      setData?.((current) => ({ ...current, championPool: (current.championPool || []).filter(item => item.id !== row.id) }));
    } catch (err) {
      setLocalPool(previousPool);
      pushToast({ type: "red", title: "Suppression impossible", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  function dropOnTier(event, status) {
    event.preventDefault();
    const payload = dragPayload(event);
    if (payload.champion) saveChampion(payload.champion, status, payload.poolId);
  }

  function dropOnChampionBase(event) {
    event.preventDefault();
    const payload = dragPayload(event);
    if (!payload.poolId) return;
    const row = selectedRows.find((item) => String(item.id || "") === String(payload.poolId));
    if (row) deletePick(row, { confirm: false });
  }

  return (
    <div className="nxt5-pool-page">
      <PageHeader eyebrow={t("Draft · Choisir les champions")} title={t("Champions des joueurs")} subtitle={t("Choisis un joueur et classe ses champions par maîtrise.")}>
        {selectedPlayer && canManageSelectedPool && <Button type="button" icon={Plus} onClick={() => libraryRef.current?.querySelector("input")?.focus()}>{t("Ajouter un champion")}</Button>}
        <Button type="button" variant="secondary" icon={Download} onClick={exportTeamPools} loading={exportingTeam} disabled={saving || !hasTeamPicks}>{t("Exporter tous les pools en PNG")}</Button>
      </PageHeader>
      {players.length ? (<>
          <div className="nxt5-pool-player-picker">
            {mainPlayers.length > 0 && <div className="nxt5-pool-roster" role="group" aria-label={t("Choisir un joueur")}>
              {mainPlayers.map((player) => <ChampionPoolPlayer key={player.id} player={player} selected={selectedPlayer?.id === player.id} count={poolsByPlayer.get(player.id).length} userId={user?.id} onSelect={setSelectedPlayerId} />)}
            </div>}
            {otherPlayers.length > 0 && <details key={activeTeamId} ref={otherPlayersRef} className="nxt5-pool-other-players">
              <summary>
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                <span>{t("Remplaçants et autres joueurs")} <span className="nxt5-pool-other-count">({otherPlayers.length})</span>{selectedOtherPlayer && <span className="nxt5-pool-other-selected"> · {selectedOtherPlayer.name}</span>}</span>
              </summary>
              <div className="nxt5-pool-other-grid" role="group" aria-label={t("Remplaçants et autres joueurs")}>
                {otherPlayers.map((player) => <ChampionPoolPlayer key={player.id} player={player} selected={selectedPlayer?.id === player.id} count={poolsByPlayer.get(player.id).length} userId={user?.id} showStatus onSelect={setSelectedPlayerId} />)}
              </div>
            </details>}
          </div>

          {selectedPlayer && <div className="nxt5-pool-workspace">
            <div className="nxt5-pool-board">
              <div className="nxt5-pool-board-header">
                <div>
                  <h3>{t("Champions de ")}{selectedPlayer.name}</h3>
                  <p>{selectedRows.length}{t(selectedRows.length > 1 ? " champions" : " champion")} · {selectedRows.filter((row) => ["lock", "pocket"].includes(row.status)).length}{t(" de confiance ou situationnels")}</p>
                </div>
                <Button type="button" variant="ghost" icon={Download} onClick={exportSelectedTierList} disabled={saving || !selectedRows.length}>{t("Exporter la liste en PNG")}</Button>
                {!canManageSelectedPool && <Badge tone="neutral">{t("Lecture seule")}</Badge>}
                <span role="status" aria-live="polite" className="text-xs text-slate-400">{saving ? t("Enregistrement…") : ""}</span>
              </div>
              <div className="nxt5-pool-tiers">
                {CHAMPION_TIERS.map((tier) => {
                  const items = rowsForTier(tier.id);
                  return <section key={tier.id} className="nxt5-pool-tier" data-tier={tier.id} aria-labelledby={`pool-tier-${tier.id}`} onDragOver={(event) => canManageSelectedPool && !saving && event.preventDefault()} onDrop={(event) => canManageSelectedPool && !saving && dropOnTier(event, tier.id)}>
                    <div className="nxt5-pool-tier-heading">
                      <h4 id={`pool-tier-${tier.id}`}>{t(POOL_TIER_LABELS[tier.id])} <span>{items.length}</span></h4>
                      <p>{t(tier.hint)}</p>
                    </div>
                    <div className="nxt5-pool-tier-picks">
                      {items.length ? items.map((row) => <ChampionTierCard key={row.id} row={row} canManage={canManageSelectedPool} saving={saving} onDragStart={onDragStart} onDelete={deletePick} onMove={saveChampion} />) : <p className="nxt5-pool-tier-empty">{canManageSelectedPool ? t("Choisis un champion ou ajoute-le depuis le catalogue.") : t("Aucun champion dans cette catégorie.")}</p>}
                    </div>
                  </section>;
                })}
              </div>
            </div>

            <aside ref={libraryRef} className="nxt5-pool-library" aria-label={t("Catalogue de champions")}>
              <div className="nxt5-pool-library-header"><h3>{canManageSelectedPool ? t("Ajouter un champion") : t("Catalogue")}</h3><span>{visibleChampions.length}</span></div>
              <TextInput label={t("Rechercher un champion")} value={query} onChange={setQuery} placeholder={t("Nom du champion…")} icon={Search} />
              <div className="nxt5-pool-lanes" role="group" aria-label={t("Filtrer par rôle")}>
                {laneOptions.map((lane) => <button key={lane} type="button" aria-pressed={laneFilter === lane} onClick={() => setLaneFilter(lane)}>{lane === "ALL" ? t("Tous") : lane}</button>)}
              </div>
              <p className="nxt5-pool-library-help">{canManageSelectedPool ? t("Utilise « Ajouter à… » pour classer un champion. Les changements s’enregistrent automatiquement.") : t("Le joueur concerné et le staff autorisé peuvent modifier cette liste.")}</p>
              <div className="nxt5-pool-catalogue" key={selectedPlayer.id}>
                {visibleChampions.length ? visibleChampions.map((champion) => {
                  const key = championKey(championAssetId(champion));
                  return <ChampionSearchTile key={champion} champion={champion} active={selectedChampionByKey.has(key)} existingRow={selectedChampionByKey.get(key)} canManage={canManageSelectedPool} saving={saving} onDragStart={onDragStart} onQuickPick={saveChampion} />;
                }) : <div className="nxt5-pool-no-results"><Search className="h-5 w-5" aria-hidden="true" /><p>{t("Aucun champion trouvé.")}</p><button type="button" onClick={() => { setQuery(""); setLaneFilter("ALL"); }}>{t("Réinitialiser les filtres")}</button></div>}
              </div>
              {canManageSelectedPool && <div className="nxt5-pool-remove-zone" onDragOver={(event) => !saving && event.preventDefault()} onDrop={(event) => !saving && dropOnChampionBase(event)}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /><span>{t("Glisse un champion ici pour le retirer")}</span></div>}
            </aside>
          </div>}
        </>) : <Surface><EmptyState icon={Users} title={t("Ajoutez d’abord les joueurs")} text={t("Le responsable ou le staff doit créer les profils joueurs de l’équipe. Chacun pourra ensuite préparer sa liste de champions.")} /><div className="mt-4 flex justify-center"><Button type="button" variant="ghost" onClick={() => openAppPath("/mon-equipe")}>{t("Voir mon équipe")}</Button></div></Surface>}
    </div>
  );
}

function compositionMastery(slots, rows, players = []) {
  const picked = Object.entries(compositionSlots(slots)).map(([role, slot]) => resolveCompositionPick(slot, rows, players, role)).filter(Boolean);
  if (!picked.length) return { label: "À remplir", tone: "slate" };
  if (picked.some(pick => pick.outsidePool)) return { label: "Maîtrise non renseignée", tone: "slate" };
  const weights = { lock: 100, pocket: 78, work: 52, danger: 24 };
  const score = Math.round(picked.reduce((sum, row) => sum + (weights[championPoolStatus(row)] || 45), 0) / picked.length);
  return score >= 82 ? { label: "Très maîtrisée", tone: "green" } : score >= 65 ? { label: "Jouable", tone: "yellow" } : score >= 42 ? { label: "À valider", tone: "cyan" } : { label: "Trop fragile", tone: "red" };
}

function compositionPickList(slots, rows) {
  return COMP_ROLES.map((role) => {
    const pick = resolveCompositionPick(compositionSlots(slots)[role], rows, [], role);
    return pick ? { ...pick, role } : null;
  }).filter(Boolean);
}

function directCounterReasons(candidate, picks) {
  const candidateId = championAssetId(candidate);
  return picks.flatMap((pick) => {
    const direct = DIRECT_COUNTERS[championAssetId(pick.champion)] || [];
    return direct.map(championAssetId).includes(candidateId) ? [`Counter direct de ${championDisplayName(pick.champion)}`] : [];
  });
}

function tagCounterReasons(candidate, picks) {
  const candidateTags = championStyleTags(candidate);
  const reasons = [];
  for (const pick of picks) {
    for (const tag of championStyleTags(pick.champion)) {
      for (const [counterTag, points, reason] of COUNTER_TAG_RULES[tag] || []) {
        if (candidateTags.includes(counterTag)) reasons.push({ points, reason });
      }
    }
  }
  return reasons;
}

function compositionCounterRecommendations(slots, rows, limitPerRole = 3) {
  const picks = compositionPickList(slots, rows);
  const pickedIds = new Set(picks.map((pick) => championAssetId(pick.champion)));
  if (!picks.length) return [];
  return COMP_ROLES.map((role) => {
    const candidates = championOptions()
      .filter((champion) => championMatchesLane(champion, role))
      .filter((champion) => !pickedIds.has(championAssetId(champion)))
      .map((champion) => {
        const directReasons = directCounterReasons(champion, picks);
        const tagReasons = tagCounterReasons(champion, picks);
        const score = directReasons.length * 38 + tagReasons.reduce((sum, item) => sum + item.points, 0);
        const reasons = [...directReasons, ...tagReasons.sort((a, b) => b.points - a.points).map((item) => item.reason)];
        return { role, champion, score, reasons: [...new Set(reasons)].slice(0, 3) };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || championDisplayName(a.champion).localeCompare(championDisplayName(b.champion)))
      .slice(0, limitPerRole);
    return { role, counters: candidates };
  });
}

function CompositionChampionTile({ row, active, onPick, onDragStart }) {
  useLanguage();
  const status = championPoolStatus(row);
  const name = championDisplayName(row.champion);
  return <button type="button" draggable aria-pressed={active} onDragStart={(event) => onDragStart(event, row)} onClick={() => onPick(row)} title={`${name} · ${championPoolStatusLabel(status)}`} className="nxt5-composition-pick">
    <span className="nxt5-composition-pick-portrait">
      <ChampionPortrait row={row} champion={row.champion} alt="" className="h-full w-full object-cover" />
      {active && <span className="nxt5-composition-pick-check" aria-hidden="true"><Check size={16} /></span>}
    </span>
    <span className="nxt5-composition-pick-name">{name}</span>
  </button>;
}

function CompositionSlot({ role, slot, players, rows, onChange, active = false, onChoose }) {
  useLanguage();
  const rolePlayers = players.filter((player) => player.role === role);
  const player = players.find((item) => item.id === slot.playerId) || rolePlayers[0];
  const pick = resolveCompositionPick(slot, rows, players, role);
  const status = pick && !pick.outsidePool ? championPoolStatus(pick) : "";
  const availableRows = player ? rows.filter((row) => (row.player_id ? String(row.player_id) === String(player.id) : row.player_name === player.name) && String(row.role || role).toUpperCase() === role) : [];
  const poolChampions = new Set(availableRows.map(row => championAssetId(row.champion).toLowerCase()));
  const otherChampions = COMPOSITION_CHAMPIONS.filter(champion => !poolChampions.has(champion.toLowerCase()));
  const selectedFreeChampion = slot.champion ? knownChampionId(slot.champion) : "";
  const selectedValue = availableRows.find(row => row.id === pick?.id)?.id
    || (selectedFreeChampion ? `champion:${selectedFreeChampion}` : "");
  const Preview = onChoose ? "button" : "div";
  function drop(event) {
    event.preventDefault();
    try {
      const payload = JSON.parse(event.dataTransfer.getData("application/json") || "{}");
      const row = rows.find((item) => item.id === payload.poolId);
      if (row && String(payload.role || row.role || "").toUpperCase() === role) onChange(role, { playerId: row.player_id || player?.id || "", poolId: row.id });
    } catch {}
  }
  return <section className={cx("nxt5-composition-slot", active && "is-active")} aria-label={t(roleLabel(role))}>
    <div className="nxt5-composition-slot-heading">
      <span aria-hidden="true"><RoleIcon role={role} className="h-5 w-5" /></span>
      <h4>{role}</h4>
      {pick && <button type="button" className="nxt5-composition-remove" aria-label={t("Retirer le champion · {0}", [role])} title={t("Retirer le champion")} onClick={() => onChange(role, { playerId: player?.id || "", poolId: "" })}><X aria-hidden="true" size={16} /></button>}
    </div>
    <div className="nxt5-composition-slot-player">
      {rolePlayers.length > 1 ? <SelectInput label={t("Joueur · {0}", [role])} aria-label={t("Joueur · {0}", [role])} title={player?.name} value={player?.id || ""} onChange={(playerId) => onChange(role, { playerId, poolId: "" })}>
        {rolePlayers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </SelectInput> : <div><span className="nxt5-field-label">{t("Joueur · {0}", [role])}</span><p className="nxt5-composition-player-name">{player?.name || t("Profil manquant")}</p></div>}
    </div>
    <div onDragOver={(event) => event.preventDefault()} onDrop={drop} className={cx("nxt5-composition-selection", pick && "has-pick")}>
      <Preview className="nxt5-composition-selection-preview" {...(onChoose ? { type: "button", onClick: () => onChoose(role), "aria-pressed": active, "aria-controls": "composition-champion-bank", "aria-label": t("Choisir un champion · {0}", [role]) } : {})}>
        {pick ? <>
          <ChampionPortrait row={pick} champion={pick.champion} alt="" className="nxt5-composition-selection-portrait" />
          <div className="nxt5-composition-selection-copy"><p>{championDisplayName(pick.champion)}</p><span>{t(POOL_TIER_LABELS[status])}</span></div>
        </> : <>
          <span className="nxt5-composition-selection-placeholder" aria-hidden="true"><RoleIcon role={role} className="h-7 w-7" /></span>
          <p className="nxt5-composition-selection-empty">{t("À choisir")}</p>
        </>}
      </Preview>
      <SelectInput label={t("Champion · {0}", [role])} aria-label={t("Champion · {0}", [role])} value={selectedValue} onChange={(value) => {
        if (value.startsWith("champion:")) {
          const champion = knownChampionId(value.slice(9));
          if (champion) onChange(role, { playerId: player?.id || "", poolId: "", champion });
        } else {
          const row = availableRows.find(item => item.id === value);
          if (value && !row) return;
          onChange(role, { playerId: row?.player_id || player?.id || "", poolId: value });
        }
      }}>
        <option value="">{t("Choisir")}</option>
        {CHAMPION_TIERS.map((tier) => { const items = availableRows.filter((row) => championPoolStatus(row) === tier.id); return items.length ? <optgroup key={tier.id} label={t(POOL_TIER_LABELS[tier.id])}>{items.map((row) => <option key={row.id} value={row.id}>{championDisplayName(row.champion)}</option>)}</optgroup> : null; })}
        {otherChampions.length > 0 && <optgroup label={t("Autres champions")}>{otherChampions.map(champion => <option key={champion} value={`champion:${champion}`}>{championDisplayName(champion)}</option>)}</optgroup>}
      </SelectInput>
    </div>
  </section>;
}

function CompositionChampionBank({ players, rows, slots, onPick, activeRole }) {
  useLanguage();
  const [tierFilter, setTierFilter] = useState("all");
  const [search, setSearch] = useState("");
  const tierShortLabel = { lock: "Confiance", pocket: "Situationnel", work: "Validation", danger: "Entraînement" };
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const columns = COMP_ROLES.map((role) => {
    const slot = slots[role] || {};
    const player = players.find((item) => item.id === slot.playerId) || players.find((item) => item.role === role);
    const pool = player ? rows.filter((row) => (row.player_id ? String(row.player_id) === String(player.id) : row.player_name === player.name) && String(row.role || role).toUpperCase() === role) : [];
    const groups = CHAMPION_TIERS.map((tier) => ({
      tier,
      total: pool.filter((row) => championPoolStatus(row) === tier.id).length,
      items: pool.filter((row) => championPoolStatus(row) === tier.id && (tierFilter === "all" || tierFilter === tier.id) && championDisplayName(row.champion).toLocaleLowerCase().includes(normalizedSearch))
        .sort((a, b) => championDisplayName(a.champion).localeCompare(championDisplayName(b.champion))),
    }));
    return { role, slot, player, pool, groups };
  });
  const tiers = CHAMPION_TIERS.map((tier) => ({ tier, total: columns.reduce((sum, column) => sum + column.groups.find((group) => group.tier.id === tier.id).total, 0) }));
  const visibleTiers = tiers.filter(({ tier, total }) => total > 0 && (tierFilter === "all" || tierFilter === tier.id));
  const poolCount = columns.reduce((sum, column) => sum + column.pool.length, 0);
  const resultCount = columns.reduce((sum, column) => sum + column.groups.reduce((total, group) => total + group.items.length, 0), 0);
  function dragStart(event, row, role) {
    event.dataTransfer.setData("application/json", JSON.stringify({ role, playerId: row.player_id || "", poolId: row.id }));
    event.dataTransfer.effectAllowed = "copy";
  }
  return <section id="composition-champion-bank" className="nxt5-composition-bank" aria-label={t("Champions disponibles par joueur")}>
    <div className="nxt5-composition-bank-heading">
      <h4>{t("Champions disponibles par joueur")}</h4>
      <TextInput label={t("Rechercher un champion")} value={search} onChange={setSearch} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} icon={Search} type="search" placeholder={t("Nom du champion")} />
    </div>
    <div className="nxt5-composition-bank-filters" aria-label={t("Niveau de maîtrise")}>
      <button type="button" aria-pressed={tierFilter === "all"} onClick={() => setTierFilter("all")}>{t("Tous les niveaux")}<span>{poolCount}</span></button>
      {tiers.filter(({ tier, total }) => total > 0 || tier.id === tierFilter).map(({ tier, total }) => <button key={tier.id} type="button" aria-pressed={tierFilter === tier.id} title={t(tier.title)} onClick={() => setTierFilter(tier.id)}>
        <ChampionTierMark tier={tier} active className="h-6 w-6 [&_svg]:h-3.5 [&_svg]:w-3.5" />{t(tierShortLabel[tier.id])}<span>{total}</span>
      </button>)}
    </div>
    <p className="nxt5-composition-bank-result" role="status">{t("{0} champions disponibles", [resultCount])}</p>
    <div className="nxt5-composition-team-scroll" tabIndex={0} role="region" aria-label={t("Champions disponibles par joueur")}>
      <div className="nxt5-composition-team-pools" data-tier-count={visibleTiers.length}>
        {columns.map(({ role, player, slot, groups }) => <section key={role} data-role={role} className={cx("nxt5-composition-team-role", activeRole === role && "is-active")} aria-label={`${role} · ${player?.name || t("Profil manquant")}`}>
          <header className="nxt5-composition-team-heading"><h5><span aria-hidden="true"><RoleIcon role={role} className="h-5 w-5" /></span>{role}</h5><p>{player?.name || t("Profil manquant")}</p></header>
          {visibleTiers.map(({ tier }) => {
            const { items } = groups.find((group) => group.tier.id === tier.id);
            return <section key={tier.id} className="nxt5-composition-team-tier" data-tier={tier.id} aria-label={t(tier.title)}>
              <div className="nxt5-composition-team-tier-heading" title={t(tier.title)}><span aria-hidden="true"><ChampionTierMark tier={tier} active /></span><span className="nxt5-composition-team-tier-name">{t(POOL_TIER_LABELS[tier.id])}</span><span>{items.length}</span></div>
              {items.length ? <div className="nxt5-composition-pick-grid">{items.map((row) => <CompositionChampionTile key={row.id} row={row} active={row.id === slot.poolId} onPick={() => onPick(role, { playerId: row.player_id || player?.id || "", poolId: row.id })} onDragStart={(event) => dragStart(event, row, role)} />)}</div> : <p className="nxt5-composition-team-empty"><span aria-hidden="true">—</span><span className="sr-only">{t("Aucun champion.")}</span></p>}
            </section>;
          })}
        </section>)}
      </div>
    </div>
    {!resultCount && <div className="nxt5-composition-bank-empty"><p>{t(poolCount ? "Aucun champion ne correspond aux filtres." : "Aucun champion déclaré")}</p>{poolCount > 0 && <Button type="button" variant="ghost" onClick={() => { setTierFilter("all"); setSearch(""); }}>{t("Réinitialiser les filtres")}</Button>}</div>}
  </section>;
}

function CompositionCounterPanel({ slots, rows, compact = false }) {
  useLanguage();
  const groups = compositionCounterRecommendations(slots, rows, compact ? 1 : 3).filter((group) => group.counters.length);
  if (!groups.length) return <p className="nxt5-composition-section text-sm leading-6 text-slate-300">{t("Choisis des champions pour voir quelles réponses adverses préparer.")}</p>;
  const allCounters = groups.flatMap((group) => group.counters.map((counter) => ({ ...counter, role: group.role }))).sort((a, b) => b.score - a.score);
  if (compact) return <div className="nxt5-composition-section">
    <h4 className="text-sm font-semibold text-rose-100">{t("Champions adverses à surveiller")}</h4>
    <div className="mt-3 flex flex-wrap gap-x-6 gap-y-3">{allCounters.slice(0, 5).map((counter) => <div key={`${counter.role}-${counter.champion}`} className="flex min-w-0 items-center gap-2"><ChampionPortrait champion={counter.champion} alt={counter.champion} className="h-8 w-8 rounded-lg object-cover" /><span className="text-xs font-semibold text-white">{counter.role} · {championDisplayName(counter.champion)}</span></div>)}</div>
  </div>;
  return <section className="nxt5-composition-section">
    <h3 className="text-xl font-black text-white">{t("Champions adverses à surveiller")}</h3>
    <p className="mt-1 text-sm leading-6 text-slate-300">{t("Ces champions adverses, aussi appelés counters, peuvent gêner tes choix. Les suggestions reposent sur les rôles et les styles des champions : vérifie-les avec ton équipe.")}</p>
    <div className="nxt5-composition-counter-roles">
      {groups.map((group) => <div key={group.role} className="min-w-0">
        <div className="flex items-center gap-2"><RoleIcon role={group.role} className="h-5 w-5" /><h4 className="text-sm font-black text-white">{t(roleLabel(group.role))}</h4><span className="ml-auto text-xs tabular-nums text-slate-300">{group.counters.length}{t(" champions")}</span></div>
        <div className="mt-2 divide-y divide-white/10">{group.counters.map((counter) => <div key={counter.champion} className="py-3">
          <div className="flex min-w-0 items-center gap-2"><ChampionPortrait champion={counter.champion} alt={counter.champion} className="h-10 w-10 shrink-0 rounded-xl object-cover" /><div className="min-w-0 flex-1"><p className="break-words text-sm font-bold text-white">{championDisplayName(counter.champion)}</p><p className="text-xs text-rose-100">{t("Menace à vérifier")}</p></div></div>
          <p className="mt-2 text-xs leading-5 text-slate-300">{counter.reasons.map(reason => t(reason)).join(" · ")}</p>
        </div>)}</div>
      </div>)}
    </div>
  </section>;
}

function CompositionCard({ composition, rows, players = [], canManage, saving, onEdit, onDuplicate, onDelete }) {
  useLanguage();
  const slots = compositionSlots(composition.slots);
  const tags = jsonList(composition.tags);
  const mastery = compositionMastery(slots, rows, players);
  const slotPicks = COMP_ROLES.map((role) => ({ role, pick: resolveCompositionPick(slots[role], rows, players, role) }));
  const picks = slotPicks.map((slot) => slot.pick).filter(Boolean);
  const identity = compositionIdentity(picks);
  return <Surface variant="scene" className="nxt5-composition-card group relative overflow-hidden p-0">
        <div className="nxt5-composition-card-content relative z-10">
      <div className="nxt5-composition-card-heading">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><Badge tone={mastery.tone}>{t(mastery.label)}</Badge><span className="text-sm text-slate-300">{picks.length}{t("/5 champions")}{tags.length ? ` · ${tags.map(tagLabel).join(" · ")}` : ""}</span></div>
          <h3 className="mt-3 break-words text-2xl font-black text-white">{composition.title}</h3>
          <p className="mt-1 text-xs font-semibold text-cyan-100/72">{t("Créée par ")}{composition.created_by_name || t("un membre")}</p>
        </div>
        {canManage && <div className="nxt5-composition-card-actions flex shrink-0 flex-wrap gap-2">
          <Button type="button" variant="ghost" icon={Clipboard} onClick={() => onEdit(composition)} disabled={saving} aria-label={t("Modifier la composition")}>{t("Modifier")}</Button>
          <Button type="button" variant="ghost" icon={RefreshCw} onClick={() => onDuplicate(composition)} disabled={saving} aria-label={t("Dupliquer la composition")}>{t("Dupliquer")}</Button>
          <button type="button" onClick={() => onDelete(composition.id)} disabled={saving} title={t("Supprimer")} aria-label={t("Supprimer la composition")} className="min-h-11 min-w-11 rounded-[2px] p-3 text-slate-300 transition hover:bg-rose-500/10 hover:text-rose-200"><Trash2 className="h-4 w-4" /></button>
        </div>}
      </div>
      <div className="nxt5-composition-saved-picks">
        <div className="nxt5-composition-card-slots grid gap-3">
          {slotPicks.map(({ role, pick }) => {
            const pickStatus = pick && !pick.outsidePool ? championPoolStatus(pick) : "";
            const tier = pickStatus ? championTierByStatus(pickStatus) : null;
            return <div key={role} className={cx("nxt5-composition-saved-slot", pick ? "has-pick text-white" : "text-slate-400")}>
              <div className="nxt5-composition-saved-slot-content">
                <div className="nxt5-composition-saved-role flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold"><RoleIcon role={role} className="h-4 w-4 text-cyan-100" />{role}</span>
                  {tier && <span role="img" aria-label={t(championPoolStatusLabel(pickStatus))} title={t(championPoolStatusLabel(pickStatus))}><ChampionTierMark tier={tier} active className="h-8 w-8 rounded-xl ring-1 ring-black/45 [&_svg]:h-4 [&_svg]:w-4" /></span>}
                  {pick?.outsidePool && <Badge tone="slate">{t("Hors pool")}</Badge>}
                </div>
                {pick ? <div className="nxt5-composition-saved-champion">
                  <div className="flex items-end gap-3">
                    <span className="inline-flex h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-black/45"><ChampionPortrait row={pick} champion={pick.champion} alt={pick.champion} className="h-full w-full object-cover" /></span>
                    <div className="min-w-0 pb-1">
                      <p className="break-words text-lg font-black text-white">{championDisplayName(pick.champion)}</p>
                      <p className="break-words text-xs font-bold text-slate-200">{pick.player_name || t("Joueur")}</p>
                    </div>
                  </div>
                </div> : <div className="flex flex-1 items-center justify-center text-sm font-semibold text-slate-500">{t("Champion à choisir")}</div>}
              </div>
            </div>;
          })}
        </div>
      </div>
      {composition.notes && <details className="nxt5-composition-details"><summary>{t("Plan de jeu")}</summary><p className="nxt5-composition-help whitespace-pre-wrap">{composition.notes}</p></details>}
      {picks.length > 0 && <details className="nxt5-composition-details"><summary>{t("Style de jeu et réponses adverses")}</summary><p className="nxt5-composition-help">{t("Des pistes calculées à partir des champions choisis, à vérifier en équipe.")}</p><div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-cyan-100">{t(tagLabel(identity.primary))}</span>
        <span className="text-xs leading-5 text-slate-300">{identity.tags.map(([tag, count]) => `${tagLabel(tag)} ×${count}`).join(" · ")}</span>
      </div>
      <CompositionCounterPanel slots={slots} rows={rows} compact />
      </details>}
    </div>
  </Surface>;
}

function CompositionTagLexicon({ open }) {
  useLanguage();
  if (!open) return null;
  return <Surface className="mt-4">
    <h3 className="text-xl font-black text-white">{t("Comprendre les styles de jeu")}</h3>
    <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">{t("Les étiquettes aident à préparer la composition ; elles ne prédisent pas le résultat.")}</p>
    <dl className="nxt5-composition-lexicon">{CHAMPION_TAG_DEFINITIONS.map(([tag, definition]) => <div key={tag}><dt className="text-sm font-bold text-cyan-100">{t(tagLabel(tag))}</dt><dd className="mt-1 text-sm leading-6 text-slate-300">{t(definition)}</dd></div>)}</dl>
    <section className="nxt5-composition-section">
      <h4 className="text-sm font-black text-violet-100">{t("Étiquettes pour retrouver une composition")}</h4>
      <dl className="nxt5-composition-lexicon">{COMPOSITION_TAG_DEFINITIONS.map(([tag, definition]) => <div key={tag}><dt className="text-sm font-bold text-violet-100">{t(tagLabel(tag))}</dt><dd className="mt-1 text-sm leading-6 text-slate-300">{t(definition)}</dd></div>)}</dl>
    </section>
  </Surface>;
}

function ChampionPoolColorSummary() {
  useLanguage();
  return <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2" aria-label={t("Légende des catégories du pool")}>
    {CHAMPION_TIERS.map((tier) => <span key={tier.id} className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200"><ChampionTierMark tier={tier} className="h-6 w-6 rounded-lg [&_svg]:h-3.5 [&_svg]:w-3.5" />{t(tier.title)}</span>)}
  </div>;
}

function CompositionSummaryStrip({ players, rows, compositions, formPicks }) {
  useLanguage();
  const locked = rows.filter((row) => ["lock", "pocket"].includes(championPoolStatus(row))).length;
  const items = [
    ["Joueurs", players.length, "Profils disponibles"],
    ["Champions déclarés", rows.length, `${locked} de confiance ou situationnels`],
    ["Compositions", compositions.length, "Enregistrées"],
    ["Composition en cours", `${formPicks.length}/5`, "Champions choisis"],
  ];
  return <dl className="nxt5-composition-summary" aria-label={t("Repères de préparation")}>{items.map(([label, value, detail]) => <div key={label}><dt>{t(label)}</dt><dd><strong>{value}</strong><span>{t(detail)}</span></dd></div>)}</dl>;
}

function Compositions({ data, selectedTeamId, refreshAll, pushToast, currentMember, user }) {
  useLanguage();
  const isStaff = canStaffManage(currentMember?.role);
  const canCreate = Boolean(currentMember);
  const players = (data.players || []).filter((player) => player.team_id === selectedTeamId && COMP_ROLES.includes(player.role));
  const rows = (data.championPool || []).filter((row) => row.team_id === selectedTeamId && ["manual", "riot_manual"].includes(String(row.source || "")));
  const compositions = (data.compositions || []).filter((item) => item.team_id === selectedTeamId);
  const [form, setForm] = useState({ id: null, title: "", notes: "", tags: [], slots: emptyCompositionSlots(players) });
  const [saving, setSaving] = useState(false);
  const [sideFilter, setSideFilter] = useState("all");
  const [showTagLexicon, setShowTagLexicon] = useState(false);
  const [activeRole, setActiveRole] = useState("TOP");
  const tagOptions = ["blue side", "red side"];

  useEffect(() => {
    setForm((current) => ({ ...current, slots: { ...emptyCompositionSlots(players), ...(current.slots || {}) } }));
  }, [players.map((player) => player.id).join("|")]);

  function updateSlot(role, slot) {
    setActiveRole(role);
    setForm((current) => ({ ...current, slots: { ...current.slots, [role]: slot } }));
  }

  function toggleCompTag(tag) {
    setForm((current) => ({ ...current, tags: current.tags.includes(tag) ? current.tags.filter((item) => item !== tag) : [...current.tags, tag] }));
  }

  function resetCompositionForm() {
    setForm({ id: null, title: "", notes: "", tags: [], slots: emptyCompositionSlots(players) });
  }

  function editComposition(composition) {
    setForm({ id: composition.id, title: composition.title || "", notes: composition.notes || "", tags: jsonList(composition.tags), slots: { ...emptyCompositionSlots(players), ...compositionSlots(composition.slots) } });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function duplicateComposition(composition) {
    setForm({ id: null, title: `${composition.title || "Composition"} copie`, notes: composition.notes || "", tags: jsonList(composition.tags), slots: { ...emptyCompositionSlots(players), ...compositionSlots(composition.slots) } });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveComposition(event) {
    event.preventDefault();
    if (!canCreate) return;
    setSaving(true);
    try {
      await apiFetch("composition-types-manage", { method: "POST", body: JSON.stringify({ action: form.id ? "update" : "create", teamId: selectedTeamId, compositionId: form.id, title: form.title, notes: form.notes, tags: form.tags, slots: form.slots }) });
      resetCompositionForm();
      await refreshAll();
      pushToast({ type: "green", title: form.id ? "Composition mise à jour" : "Composition créée", text: "Ton équipe peut retrouver cette composition dans la liste." });
    } catch (err) {
      pushToast({ type: "red", title: "Enregistrement impossible", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function deleteComposition(compositionId) {
    const composition = compositions.find((item) => item.id === compositionId);
    const canManageComposition = isStaff || composition?.created_by === user?.id;
    if (!canManageComposition || !window.confirm(t("Supprimer cette composition ?"))) return;
    setSaving(true);
    try {
      await apiFetch("composition-types-manage", { method: "POST", body: JSON.stringify({ action: "delete", teamId: selectedTeamId, compositionId }) });
      // The edited composition no longer exists: the next save must create, not update it.
      setForm((current) => current.id === compositionId ? { id: null, title: "", notes: "", tags: [], slots: emptyCompositionSlots(players) } : current);
      await refreshAll();
      pushToast({ type: "green", title: "Composition supprimée", text: "La liste est à jour." });
    } catch (err) {
      pushToast({ type: "red", title: "Suppression impossible", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  const mastery = compositionMastery(form.slots, rows, players);
  const filteredCompositions = compositions.filter((composition) => sideFilter === "all" || jsonList(composition.tags).includes(sideFilter));
  const sideOptions = [
    { id: "all", label: "Toutes" },
    { id: "blue side", label: "Côté bleu" },
    { id: "red side", label: "Côté rouge" },
  ];
  const formPicks = COMP_ROLES.map((role) => resolveCompositionPick(form.slots?.[role], rows, players, role)).filter(Boolean);
  const formIdentity = compositionIdentity(formPicks);
  return (
    <div className="nxt5-data-dense nxt5-compositions-page min-w-0 overflow-hidden">
      <PageHeader title={t("Compositions")}>
        {compositions.length > 0 && <a href="#nxt5-saved-compositions" className="nxt5-composition-jump">{t("Bibliothèque")}<span>{compositions.length}</span></a>}
      </PageHeader>

      {players.length ? (<form onSubmit={saveComposition} className="mt-4">
          <Surface variant="scene" className="nxt5-composition-editor">
            <div className="nxt5-composition-editor-heading">
              <div className="min-w-0">
                <h3>{t(form.id ? "Modifier la composition" : "Nouvelle composition")}</h3>
              </div>
              <div className="nxt5-composition-editor-status">
                <Badge tone={mastery.tone}>{formPicks.length}{t("/5 champions")}</Badge>
                {form.id && <Button type="button" variant="ghost" icon={X} onClick={resetCompositionForm}>{t("Annuler")}</Button>}
              </div>
            </div>

            <div className="nxt5-composition-editor-meta">
              <TextInput label={t("Nom de la composition")} value={form.title} onChange={(title) => setForm((current) => ({ ...current, title }))} placeholder={t("Ex. : Protéger Jinx")} required />
              <fieldset className="nxt5-composition-sides">
                <legend className="nxt5-field-label">{t("Côté")}</legend>
                <div>
                  {tagOptions.map((tag) => <button key={tag} type="button" aria-pressed={form.tags.includes(tag)} onClick={() => toggleCompTag(tag)} className={cx("nxt5-composition-choice", tag === "blue side" ? "is-blue" : "is-red")}><span aria-hidden="true" />{t(tag === "blue side" ? "Côté bleu" : "Côté rouge")}</button>)}
                </div>
              </fieldset>
            </div>

            {!rows.length && <div className="nxt5-composition-prerequisite"><p>{t("Aucun champion déclaré : choisis dans « Autres champions » ou prépare les pools.")}</p><Button type="button" variant="ghost" onClick={() => openAppPath("/draft/pool")}>{t("Préparer les listes de champions")}</Button></div>}

            <div className="nxt5-composition-editor-slots">
              {COMP_ROLES.map((role) => <CompositionSlot key={role} role={role} slot={form.slots[role] || {}} players={players} rows={rows} onChange={updateSlot} active={role === activeRole} onChoose={setActiveRole} />)}
            </div>

            <CompositionChampionBank players={players} rows={rows} slots={form.slots} onPick={updateSlot} activeRole={activeRole} />

            <details className="nxt5-composition-details nxt5-composition-editor-notes"><summary>{t("Plan de jeu (facultatif)")}</summary><TextAreaInput label={t("Plan de jeu")} value={form.notes} onChange={(notes) => setForm((current) => ({ ...current, notes }))} rows={2} /></details>

            <div className="nxt5-composition-form-actions"><p id="composition-save-help">{!canCreate ? t("Rejoins l’équipe pour enregistrer une composition.") : !form.title.trim() ? t("Ajoute un nom pour enregistrer.") : t("Brouillon prêt à enregistrer")}</p><Button type="submit" icon={saving ? Loader2 : form.id ? Check : Plus} disabled={!canCreate || saving || !form.title.trim()} aria-describedby="composition-save-help">{t(saving ? "Enregistrement…" : form.id ? "Enregistrer les modifications" : "Créer la composition")}</Button></div>

            <details className="nxt5-composition-details"><summary>{t("Aide au choix : pool et parties de l’équipe")}</summary><DraftAssistance key={selectedTeamId} data={data} teamId={selectedTeamId} slots={form.slots} champions={championOptions()} onPick={updateSlot} disabled={!canCreate || saving} /></details>

            {formPicks.length > 0 && <details className="nxt5-composition-details"><summary>{t("Style de jeu et réponses adverses")}</summary><p className="nxt5-composition-help">{t("La maîtrise vient du classement des champions par les joueurs. Le style et les réponses adverses sont des pistes à vérifier en équipe.")}</p><div className="nxt5-composition-section">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-cyan-100">{t("Style de jeu suggéré")}</p>
                  <h4 className="mt-2 text-xl font-black text-white">{t(tagLabel(formIdentity.primary))}</h4>
                  <p className="mt-1 max-w-3xl text-sm font-semibold leading-6 text-slate-200">{t(formIdentity.text)}</p>
                </div>
                <Badge tone="info">{formPicks.length}{t("/5 champions")}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-2"><p className="text-xs leading-5 text-slate-300">{formIdentity.tags.length ? formIdentity.tags.map(([tag, count]) => `${tagLabel(tag)} ×${count}`).join(" · ") : t("Standard")}</p></div>
            </div>

            <CompositionCounterPanel slots={form.slots} rows={rows} />
            </details>}
          </Surface>
        </form>) : <Surface><EmptyState icon={Users} title={t("Ajoutez d’abord les joueurs")} text={t("Les profils TOP, JGL, MID, ADC et SUP permettent d’attribuer les champions à chaque rôle.")} /><div className="mt-4 flex justify-center"><Button type="button" variant="ghost" onClick={() => openAppPath("/mon-equipe")}>{t("Voir mon équipe")}</Button></div></Surface>}

      <div className="nxt5-composition-library-heading">
        <div>
          <h3 id="nxt5-saved-compositions" tabIndex={-1} className="nxt5-composition-saved-heading text-xl font-bold text-white">{t("Compositions enregistrées")}</h3>
          <p className="mt-1 text-xs font-bold text-slate-400">{filteredCompositions.length} / {compositions.length}{t(" visibles")}</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 md:w-auto">
          {sideOptions.map((option) => <button key={option.id} type="button" aria-pressed={sideFilter === option.id} onClick={() => setSideFilter(option.id)} className={cx("nxt5-composition-choice flex-1 px-3 py-2 text-[length:var(--nxt5-font-ui)] font-semibold transition md:flex-none", sideFilter === option.id ? "bg-cyan-300 text-slate-950" : "text-slate-300 hover:bg-white/[0.05] hover:text-white")}>{t(option.label)}</button>)}
        </div>
      </div>

      <div className="nxt5-composition-library-list">
        {filteredCompositions.length ? filteredCompositions.map((composition) => <CompositionCard key={composition.id} composition={composition} rows={rows} players={players} canManage={isStaff || composition.created_by === user?.id} saving={saving} onEdit={editComposition} onDuplicate={duplicateComposition} onDelete={deleteComposition} />) : compositions.length ? <EmptyState icon={Sparkles} title={t("Aucune composition pour ce côté")} text={t("Choisis « Toutes » ou ajoute l’étiquette Côté bleu ou Côté rouge à une composition.")} /> : <EmptyState icon={Sparkles} title={t("Aucune composition enregistrée")} text={t("Prépare ta première composition avec les champions déclarés par les joueurs.")} />}
      </div>
      <div className="nxt5-composition-glossary-toggle"><Button type="button" variant="ghost" icon={BookOpen} aria-expanded={showTagLexicon} aria-controls="composition-style-lexicon" onClick={() => setShowTagLexicon((open) => !open)}>{t("Comprendre les styles de jeu")}<ChevronDown aria-hidden="true" className={cx("h-4 w-4 transition", showTagLexicon && "rotate-180")} /></Button></div>
      <div id="composition-style-lexicon"><CompositionTagLexicon open={showTagLexicon} /></div>
    </div>
  );
}

function DraftWorkspace({ data, setData, selectedTeamId, refreshAll, pushToast, currentMember, user, route, navigate }) {
  useLanguage();
  const view = draftViewFromPath(route?.path);
  const icons = { pool: Crown, compositions: Sparkles, salle: Swords };
  return <div>
    <TabNav idPrefix="draft" panelId="draft-panel" className="nxt5-draft-navigation mb-5" label={t("Espace Draft")} items={DRAFT_VIEW_ROUTES.map((item) => ({ ...item, icon: icons[item.id] }))} activeId={view} onChange={(id) => navigate(draftPathFromView(id))} columns="sm:grid-cols-3" />
    <div id="draft-panel" role="tabpanel" aria-labelledby={`draft-tab-${view}`} tabIndex={0}>
    {view === "salle" ? <DraftRoomWorkspace key={selectedTeamId} teamId={selectedTeamId} teamName={data.teams?.find(team => team.id === selectedTeamId)?.name} matches={data.matches} route={route} navigate={navigate} /> : view === "compositions" ? <Compositions key={selectedTeamId} data={data} selectedTeamId={selectedTeamId} refreshAll={refreshAll} pushToast={pushToast} currentMember={currentMember} user={user} /> : <Champions data={data} setData={setData} selectedTeamId={selectedTeamId} refreshAll={refreshAll} pushToast={pushToast} currentMember={currentMember} user={user} />}
    </div>
  </div>;
}

export { DraftWorkspace, Champions, championOptions, ChampionTierCard, ChampionMasteryPortrait, ChampionSearchTile, ChampionPoolColorSummary, Compositions, compositionMastery, CompositionSlot, championTierByStatus, CompositionChampionBank, CompositionChampionTile, CompositionCounterPanel, compositionCounterRecommendations, compositionPickList, directCounterReasons, DIRECT_COUNTERS, tagCounterReasons, COUNTER_TAG_RULES, CompositionCard, CompositionTagLexicon, CHAMPION_TAG_DEFINITIONS, COMPOSITION_TAG_DEFINITIONS, CompositionSummaryStrip };
