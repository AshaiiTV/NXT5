import React from "react";
import { SelectInput } from "../ui/Core.jsx";
import { getLocale } from "../../i18n/locale.js";
import { t } from "../../i18n/translate.js";
import { matchResult } from "../../utils/statistics.js";

export function ReferenceDate({ value, source, withTime = false }) {
  const date = new Date(value || NaN);
  if (!Number.isFinite(date.getTime())) return <span>{t("Date non renseignée")}</span>;
  const formatted = new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeStyle: withTime && /T\d{2}:\d{2}/.test(value) ? "short" : undefined }).format(date);
  return <time dateTime={date.toISOString()}>{source === "imported" ? t("Importée le {0}", [formatted]) : formatted}</time>;
}
export function ResultBadge({ match, ourPerspective = false }) {
  const result = matchResult(match);
  if (result === null) return <span data-result="unknown">—</span>;
  const win = ourPerspective ? "Notre victoire" : "Victoire";
  const loss = ourPerspective ? "Notre défaite" : "Défaite";
  return <span className="opponent-result" data-result={result === 1 ? "win" : "loss"}>{t(result === 1 ? win : loss)}</span>;
}

export function ResultSelect({ value, onChange }) {
  return <SelectInput label={t("Résultat de notre équipe")} value={value} onChange={onChange}>
    <option value="all">{t("Nos résultats")}</option><option value="1">{t("Nos victoires")}</option><option value="0">{t("Nos défaites")}</option>
  </SelectInput>;
}
