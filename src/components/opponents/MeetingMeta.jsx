import React from "react";
import { getLocale } from "../../i18n/locale.js";
import { t } from "../../i18n/translate.js";
import { matchResult } from "../../utils/statistics.js";

export function ReferenceDate({ value, source, withTime = false }) {
  const date = new Date(value || NaN);
  if (!Number.isFinite(date.getTime())) return <span>{t("Date non renseignée")}</span>;
  const formatted = new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeStyle: withTime && /T\d{2}:\d{2}/.test(value) ? "short" : undefined }).format(date);
  return <time dateTime={date.toISOString()}>{source === "imported" ? t("Importée le {0}", [formatted]) : formatted}</time>;
}
export function ResultBadge({ match }) {
  const result = matchResult(match);
  return <span className="opponent-result" data-result={result === 1 ? "win" : result === 0 ? "loss" : "unknown"}>{t(result === 1 ? "Victoire" : result === 0 ? "Défaite" : "Résultat inconnu")}</span>;
}
