import { getLocale } from "../../i18n/locale.js";
import { t } from "../../i18n/translate.js";

const timeZone = "Europe/Paris";
const paris = new Intl.DateTimeFormat("en-CA", {
  timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function parisDateTime(value) {
  const parts = Object.fromEntries(paris.formatToParts(value).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export function scheduleLabel(value) {
  const date = new Intl.DateTimeFormat(getLocale(), { timeZone, dateStyle: "long", timeStyle: "short" }).format(new Date(value));
  return t("{0} (heure de Paris)", [date]);
}

// Check both Paris offsets against the IANA zone. Local midnight must not depend
// on the browser's timezone, and a DST gap or fold must not silently shift it.
export function parseSchedule({ date, time }, now = Date.now()) {
  if (!date || !time) return {};
  const wallTime = Date.parse(`${date}T${time}:00Z`);
  const matches = Number.isFinite(wallTime) ? [1, 2].map(hours => wallTime - hours * 3_600_000).filter(value => {
    const local = parisDateTime(value);
    return local.date === date && local.time === time;
  }) : [];
  if (matches.length !== 1) return { error: t("Cette heure est inexistante ou ambiguë à Paris. Choisis un autre horaire.") };
  if (matches[0] <= now || matches[0] >= now + 366 * 86_400_000) {
    return { error: t("Choisis un horaire à venir dans les 366 prochains jours.") };
  }
  return { scheduledAt: new Date(matches[0]).toISOString() };
}

export async function readAnnouncementImage(file) {
  const invalid = () => new Error(t("Choisis un fichier PNG de 3 Mio maximum, limité à 4 096 pixels par côté."));
  if (file.type !== "image/png" || file.size < 24 || file.size > 3 * 1024 * 1024) throw invalid();
  const header = new DataView(await file.slice(0, 24).arrayBuffer());
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a || header.getUint32(12) !== 0x49484452
    || [header.getUint32(16), header.getUint32(20)].some(size => !size || size > 4096)) throw invalid();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ dataUrl: reader.result, alt: "" });
    reader.onerror = reader.onabort = () => reject(invalid());
    reader.readAsDataURL(file);
  });
}
