import React, { useState } from "react";
import { ChevronRight } from "lucide-react";
import { RoleIcon } from "../../components/brand/BrandAssets.jsx";
import { Badge } from "../../components/ui/Core.jsx";
import { t } from "../../i18n/translate.js";
import { useLanguage } from "../../i18n/useLanguage.js";
import { matchDisplayName } from "../../utils/matches.js";
import { DEMO_MATCHES } from "../public/demo-data.js";
import { DEMO_PLANNING, DEMO_ROLES } from "../public/demo-workspace.js";
import { DEMO_AVAILABILITY_STATES, DemoRoleDuels } from "../public/DemoTeamViews.jsx";
import "./home-team-previews.css";

const DRAFT_MATCHES = [...DEMO_MATCHES].reverse();

export function DraftScene() {
  useLanguage();
  const [matchId, setMatchId] = useState(DRAFT_MATCHES[0].id);
  const match = DRAFT_MATCHES.find((game) => game.id === matchId);
  return (
    <div className="ps-draft-preview">
      <div className="ps-draft-toolbar">
        <label className="ps-match-choice">
          <span>{t("Partie")}</span>
          <select value={matchId} onChange={(event) => setMatchId(event.target.value)}>
            {DRAFT_MATCHES.map((game) => <option key={game.id} value={game.id}>{matchDisplayName(game)}</option>)}
          </select>
        </label>
        <div className="ps-match-outcome" aria-live="polite">
          <Badge tone={match.result === "Victoire" ? "success" : "danger"}>{t(match.result)}</Badge>
          <span>{t(match.side === "blue" ? "Équipe Horizon côté bleu" : "Équipe Horizon côté rouge")}</span>
        </div>
      </div>
      <DemoRoleDuels match={match} />
    </div>
  );
}

export function PlanningScene() {
  useLanguage();
  const [sessionId, setSessionId] = useState(DEMO_PLANNING.events[0].id);
  const session = DEMO_PLANNING.events.find((event) => event.id === sessionId);
  const slot = DEMO_PLANNING.slots.indexOf(`${session.day} ${session.time}`);
  return (
    <div className="ps-schedule-preview">
      <div className="ps-schedule-events">
        <h4>{t("Séances prévues")}</h4>
        <div role="group" aria-label={t("Choisir une séance")} className="ps-event-choices">
          {DEMO_PLANNING.events.map((event) => (
            <button key={event.id} type="button" onClick={() => setSessionId(event.id)}
              aria-pressed={event.id === sessionId} aria-controls="ps-session-availability">
              <span><span className="ps-event-when">{t(event.day)} · <time>{event.time}</time></span>
                <strong>{t(event.title)}</strong></span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
      <section className="ps-session-availability" id="ps-session-availability" aria-live="polite" aria-labelledby="ps-availability-heading">
        <h4 id="ps-availability-heading">{t("Disponibilités")}</h4>
        <p>{t(session.day)} · <time>{session.time}</time> · {t("Heure de Paris")}</p>
        <ul>
          {DEMO_ROLES.map((role) => {
            const state = DEMO_PLANNING.availability[role]?.[slot];
            const [label, tone] = DEMO_AVAILABILITY_STATES[state] ?? ["Non renseigné", "neutral"];
            return <li key={role}>
              <span className="demo-role"><span aria-hidden="true"><RoleIcon role={role} className="h-5 w-5" /></span>{role}</span>
              <Badge tone={tone}>{t(label)}</Badge>
            </li>;
          })}
        </ul>
      </section>
    </div>
  );
}
