import { DraftScene, PlanningScene } from "./HomeTeamPreviews.jsx";
import GlassScene from "../../components/brand/GlassScene.jsx";
import { useLanguage } from "../../i18n/useLanguage.js";
import { t } from "../../i18n/translate.js";
import React, { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Swords,
} from "lucide-react";
import { demoPath } from "../../app/demo-routes.js";
import HomeMatchPreview from "./HomeMatchPreview.jsx";
import { DEMO_MATCHES } from "../../pages/public/demo-data.js";

function StoryLink({ href, navigate, children, ...props }) {
  function follow(event) {
    if (event.defaultPrevented || !navigate || !href.startsWith("/") || href.startsWith("//") || props.target === "_blank" || props.download != null || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    navigate(href);
  }
  return <a {...props} href={href} onClick={follow}>{children}</a>;
}
const DEMO_MATCH = DEMO_MATCHES[2];
const CHAPTERS = [
  {
    id: "analyse",
    label: "Analyse",
    hint: "Comprendre la partie",
    icon: BarChart3,
    link: "Ouvrir la partie",
    href: demoPath("parties", DEMO_MATCH),
    preview: <HomeMatchPreview match={DEMO_MATCH} />,
  },
  {
    id: "draft",
    label: "Draft",
    hint: "Comparer les compositions",
    icon: Swords,
    link: "Toutes les compositions",
    href: demoPath("draft"),
    preview: <DraftScene />,
  },
  {
    id: "planning",
    label: "Planning",
    hint: "Consulter les séances",
    icon: CalendarDays,
    link: "Planning complet",
    href: demoPath("planning"),
    preview: <PlanningScene />,
  },
];
export default function ProductStory({ reduced = false, motionEnabled = true, navigate }) {
  useLanguage();
  const [selected, setSelected] = useState("analyse");
  return (
    <div className={`ps-story${reduced ? " ps-reduced" : ""}`}>
      <section
        id="outils"
        className="ps-product"
        aria-labelledby="ps-product-title"
        tabIndex={-1}
      >
        <div className="ps-workspace-menu">
          <h2 id="ps-product-title">{t("L’espace équipe")}</h2>
          <div className="ps-workspace-choices" role="group" aria-label={t("Explorer les outils NXT5")}>
            {CHAPTERS.map((chapter) => (
              <button
                type="button"
                key={chapter.id}
                id={`ps-choice-${chapter.id}`}
                aria-pressed={selected === chapter.id}
                aria-controls="ps-chapter-panel"
                onClick={() => setSelected(chapter.id)}
              >
                <chapter.icon size={20} aria-hidden="true" />
                <span>
                  <strong>{t(chapter.label)}</strong>
                  <small>{t(chapter.hint)}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
        <div id="ps-chapter-panel" role="region" aria-labelledby={`ps-choice-${selected}`} className="ps-workspace-preview">
          {CHAPTERS.map((chapter) => (
            <div key={chapter.id} className="ps-chapter-view" inert={selected !== chapter.id}>
              <div className="ps-preview-heading">
                <p>{t("Équipe Horizon")} <span>{t("Données fictives")}</span></p>
                <StoryLink href={chapter.href} navigate={navigate} className="ps-text-link">
                  {t(chapter.link)} <ArrowUpRight size={16} aria-hidden="true" />
                </StoryLink>
              </div>
              {chapter.preview}
            </div>
          ))}
        </div>
        <StoryLink href={demoPath("joueurs")} navigate={navigate} className="ps-text-link ps-players-link">
          {t("Voir les profils des joueurs")} <ArrowRight size={16} aria-hidden="true" />
        </StoryLink>
      </section>
      <section className="ps-final" aria-labelledby="ps-final-title">
        <div className="ps-final-track" aria-hidden="true">
          <GlassScene className="ps-final-glass" motionEnabled={motionEnabled} />
        </div>
        <div className="ps-final-copy">
          <p>{t("La prochaine partie vous attend.")}</p>
          <h2 id="ps-final-title">
            {t("Entrez à cinq.")}
            <br />
            {t("Avancez ensemble.")}
          </h2>
        </div>
        <div className="ps-final-actions">
          <StoryLink className="ps-primary" href="/creer-un-compte" navigate={navigate}>
            {t("Créer mon espace")}
            <ArrowUpRight size={20} aria-hidden="true" />
          </StoryLink>
          <StoryLink className="ps-text-link" href="/demo" navigate={navigate}>
            {t("Commencer par la démo")}
            <ArrowRight size={17} aria-hidden="true" />
          </StoryLink>
        </div>
      </section>
    </div>
  );
}
