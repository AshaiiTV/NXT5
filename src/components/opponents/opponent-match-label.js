import { t } from "../../i18n/translate.js";

/** Only drop a leading opponent name when the label still identifies the game. */
export function opponentMatchLabel(match, opponentName) {
  const fullName = match.label || match.gameId || t("Partie sans nom");
  const prefix = opponentName && opponentName + " · ";
  if (prefix && fullName.startsWith(prefix)) return fullName.slice(prefix.length).trim() || fullName;
  return fullName;
}
