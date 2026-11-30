import { useLanguage } from "../../i18n/useLanguage.js";
import { t } from "../../i18n/translate.js";
import { winrateLabel } from "../../utils/statistics.js";
import React, { useLayoutEffect, useRef } from "react";
import { ArrowRight, FileText, Target } from "lucide-react";
import { Badge, Button, Surface, TabNav } from "../ui/Core.jsx";
import { RoleIcon } from "../brand/BrandAssets.jsx";
import { roleLabel } from "../../pages/workspace/shell-shared.jsx";
import { ROSTER_ROLE_ORDER } from "../../pages/workspace/workspace-shared.jsx";
import { TREND_PANELS } from "../../app/trends-navigation.js";
import { analysisCopy } from "./analysis-copy.js";

export function TrendNavigation({ panel, subsection, onPanelChange, onSubsectionChange, children }) {
  useLanguage();
  const container = useRef(null);
  const prefix = `trend-${panel.id}`;
  const caption = t("Sous-rubriques de {0}", [t(panel.label)]);

  useLayoutEffect(() => {
    const lists = container.current?.querySelectorAll(".trends-nav-row");
    if (!lists?.length) return;
    const reveal = () => {
      for (const list of lists) {
        if (list.scrollWidth <= list.clientWidth) continue;
        const active = list.querySelector('[aria-selected="true"]');
        if (!active) continue;
        const bounds = list.getBoundingClientRect();
        const tab = active.getBoundingClientRect();
        if (tab.left < bounds.left || tab.right > bounds.right) {
          list.scrollLeft += tab.left - bounds.left - (list.clientWidth - tab.width) / 2;
        }
      }
    };
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    lists.forEach((list) => observer.observe(list));
    return () => observer.disconnect();
  }, [panel.id, subsection]);

  return <div className="trends-navigation" ref={container}>
    <TabNav className="trends-nav-row trends-nav-main" idPrefix="trend" items={TREND_PANELS} activeId={panel.id} onChange={onPanelChange} label="Rubriques des analyses" />
    <div id={`trend-panel-${panel.id}`} aria-labelledby={`trend-tab-${panel.id}`} role="tabpanel" tabIndex={-1} className="trends-tab-content">
      <TabNav className="trends-nav-row trends-nav-secondary" idPrefix={prefix} items={panel.sections} activeId={subsection} onChange={onSubsectionChange} label={caption} />
      <div id={`${prefix}-panel-${subsection}`} role="tabpanel" aria-labelledby={`${prefix}-tab-${subsection}`} tabIndex={0} className="trends-tab-content">
        {children}
      </div>
      {panel.sections.filter(({ id }) => id !== subsection).map(({ id }) =>
        <div key={id} id={`${prefix}-panel-${id}`} role="tabpanel" aria-labelledby={`${prefix}-tab-${id}`} hidden />)}
    </div>
    {TREND_PANELS.filter(({ id }) => id !== panel.id).map(({ id }) =>
      <div key={id} id={`trend-panel-${id}`} role="tabpanel" aria-labelledby={`trend-tab-${id}`} hidden />)}
  </div>;
}

export function TrendsOverview({ subsection = "priorite", objective, plan, roles, briefs, alerts, onOpenSources, onPlaystyle }) {
  useLanguage();
  const open = (item) => onOpenSources({ title: item.label || item.title, subtitle: item.title, games: item.sourceGames });
  return <div className="trends-overview">
    {subsection === "priorite" && <Surface variant="scene" className="trends-priority-surface"><section className="trends-priority" aria-labelledby="trend-priority-title">
      <div><p className="trends-eyebrow"><Target aria-hidden="true" />{t(" À vérifier en débrief")}</p><h3 id="trend-priority-title">{analysisCopy(objective.title)}</h3><p className="trends-copy">{analysisCopy(objective.why)}</p><Button type="button" className="trends-priority-action" icon={FileText} onClick={() => onOpenSources({ title: "Parties liées à cet objectif", subtitle: objective.title, games: objective.sourceGames })}>{t("Vérifier les parties concernées")}</Button></div>
      <div className="trends-priority-target">{roles.length > 0 && <div className="trends-priority-roster" aria-hidden="true">{[...roles].sort((a, b) => ROSTER_ROLE_ORDER.indexOf(a.role) - ROSTER_ROLE_ORDER.indexOf(b.role)).map((row) => <span key={row.role}><RoleIcon role={row.role} lightweight /></span>)}</div>}<p>{t("Après vérification, choisis une consigne pour la prochaine session.")}</p><button type="button" className="trends-text-action" onClick={onPlaystyle}>{t("Comprendre notre style de jeu")}<ArrowRight aria-hidden="true" /></button></div>
    </section></Surface>}

    {subsection === "plan" && <Surface variant="glass" className="trends-plan-surface"><section aria-labelledby="trend-plan-title">
      <div className="trends-section-heading"><h3 id="trend-plan-title">{t(analysisCopy(plan.title))}</h3></div>
      <div className="trends-disclosure-content"><Badge tone={plan.toneName}>{t(analysisCopy(plan.value))}</Badge>
      <p className="trends-copy">{t(analysisCopy(plan.text))}</p>
      <button type="button" className="trends-text-action" onClick={() => open(plan)}><FileText aria-hidden="true" />{t(" Examiner les parties de ce plan")}</button>
      <details className="trends-role-details"><summary>{t("Comprendre la contribution des rôles")}</summary><p className="trends-copy">{t("Compare les ressources et les champions de chaque rôle dans ce plan de jeu.")}</p>
      <div className="trends-role-columns" aria-hidden="true"><span>{t("Rôle et champions")}</span><span>{t("Lecture du rôle")}</span><span>{t("Part d’or")}</span><span>{t("Part de dégâts")}</span><span>{t("Sources")}</span></div>
      <div className="trends-roles">{[...roles].sort((a, b) => ROSTER_ROLE_ORDER.indexOf(a.role) - ROSTER_ROLE_ORDER.indexOf(b.role)).map((row) => <article className="trends-role" key={row.role}>
        <div className="trends-role-name"><RoleIcon role={row.role} lightweight /><div><h5>{t(roleLabel(row.role))}</h5><p>{row.championText || t("Champions non renseignés")}</p></div></div>
        <div className="trends-role-function"><strong>{t(row.functionLabel)}</strong><p>{row.games}{t(row.games > 1 ? " parties" : " partie")} · {t(winrateLabel(row.wr))}{t(" de victoires")}</p></div>
        <div className="trends-role-number"><span>{t("Part d’or")}</span><b>{row.goldShare === null ? "—" : `${Math.round(row.goldShare)}%`}</b></div>
        <div className="trends-role-number"><span>{t("Part de dégâts")}</span><b>{row.damageShare === null ? "—" : `${Math.round(row.damageShare)}%`}</b></div>
        <button type="button" className="trends-text-action" aria-label={t("Voir les sources du rôle {0}", [t(roleLabel(row.role))])} onClick={() => onOpenSources({ title: roleLabel(row.role), subtitle: row.functionLabel, games: row.sourceGames })}><FileText aria-hidden="true" /><span>{t("Sources")}</span></button>
      </article>)}</div>
      {!roles.length && <p className="trends-copy">{t("Les participants ne sont pas encore renseignés sur cette sélection.")}</p>}
      </details>
      </div>
    </section></Surface>}

    {subsection === "debrief" && <Surface className="trends-review-surface"><section aria-labelledby="trend-review-title"><div className="trends-section-heading"><h3 id="trend-review-title">{t("Autres pistes pour le débrief")}</h3></div>
      <div className="trends-review-list">{briefs.filter((brief) => !["Bilan", "Plan de jeu"].includes(brief.label)).map((brief) => <details key={brief.label}><summary><span className="trends-eyebrow">{analysisCopy(brief.label)}</span><strong>{analysisCopy(brief.title)}</strong><span>{brief.sourceGames?.length || 0}{t(" parties")}</span></summary><div className="trends-review-content"><p>{analysisCopy(brief.text, { csComparison: true })}</p>{brief.evidence?.length > 0 && <ul>{[...new Set(brief.evidence)].map((item) => <li key={item}>{analysisCopy(item, { csComparison: true })}</li>)}</ul>}<button type="button" className="trends-text-action" onClick={() => open(brief)}><FileText aria-hidden="true" />{t(" Voir les parties sources")}</button></div></details>)}</div>
      {alerts.length > 0 && <details className="trends-alerts trends-secondary-disclosure"><summary><strong>{t("Autres points de vigilance")}</strong><span>{Math.min(alerts.length, 3)}</span></summary>{alerts.slice(0, 3).map((alert) => <article key={alert.title}><alert.icon aria-hidden="true" /><div><h5>{analysisCopy(alert.title)}</h5><p>{analysisCopy(alert.text)}</p><p>{analysisCopy(alert.action)}</p></div></article>)}</details>}
    </section></Surface>}
  </div>;
}
