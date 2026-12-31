import { useLanguage } from "../../i18n/useLanguage.js";
import { t } from "../../i18n/translate.js";
import { getLocale } from "../../i18n/locale.js";
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { CalendarClock, Check, ExternalLink, Eye, ImagePlus, Loader2, Megaphone, Plus, RefreshCw, Send, X } from "lucide-react";
import { apiFetch } from "../../api/client.js";
import { ANNOUNCEMENT_API_VERSION, ANNOUNCEMENT_API_VERSION_HEADER } from "../../../shared/discord-announcements-contract.js";
import { useAdminNavigationGuard } from "../../components/admin/AdminNavigationContext.jsx";
import { Badge, Button, SelectInput, Surface, TextAreaInput, TextInput } from "../../components/ui/Core.jsx";
import { parisDateTime, parseSchedule, readAnnouncementImage, scheduleLabel } from "./announcement-options.js";
import "./community-announcements.css";

const ENDPOINT = "admin-discord-announcements";
const announcementFetch = options => apiFetch(ENDPOINT, {
  ...options,
  headers: { "Content-Type": "application/json", [ANNOUNCEMENT_API_VERSION_HEADER]: ANNOUNCEMENT_API_VERSION },
});
const MAX_CONTENT = 4096;
const MAX_SERVERS = 10;
const STATUS_LABELS = { sent: ["Envoyée", "green"], uncertain: ["À vérifier", "yellow"], sending: ["Envoi en cours", "cyan"], queued: ["En attente", "slate"], failed: ["Échec", "red"], scheduled: ["Programmée", "cyan"], cancelled: ["Annulée", "slate"] };
const destinationKey = values => JSON.stringify(values.map(({ guildId, channelId }) => [guildId, channelId]).sort((a, b) => a[0].localeCompare(b[0])));
const sameDestination = (a, b) => a.guildId === b.guildId && a.channelId === b.channelId;
const pendingResult = result => result?.results.some(item => ["uncertain", "sending", "queued"].includes(item.status));

function newReference() {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const suffix = globalThis.crypto?.randomUUID?.().slice(0, 8) || Math.random().toString(36).slice(2, 10);
  return `annonce-${date}-${suffix}`;
}
function announcementDate(value) {
  return value && Number.isFinite(Date.parse(value))
    ? new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))
    : "Date indisponible";
}
function safeDiscordLink(value, kind) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "discord.com" && !url.username && !url.password
      && (kind === "install" ? url.pathname === "/oauth2/authorize" : /^\/channels\/\d+\/\d+\/\d+$/.test(url.pathname)) ? url.href : "";
  } catch { return ""; }
}
function DiscordLink({ href, kind, children }) {
  useLanguage();
  const safeHref = safeDiscordLink(href, kind);
  return safeHref ? <a className="community-announcement-link" href={safeHref} target="_blank" rel="noopener noreferrer">{children}<ExternalLink size={15} aria-hidden="true" /><span className="sr-only">{t(" (nouvel onglet)")}</span></a> : null;
}
function validData(value) {
  return value && Array.isArray(value.guilds) && value.guilds.every(guild => typeof guild.id === "string" && Array.isArray(guild.channels))
    && Array.isArray(value.destinations) && value.destinations.every(item => typeof item.guildId === "string" && typeof item.channelId === "string")
    && Array.isArray(value.announcements);
}
function combinedResult(reference, results) {
  return { reference, results, status: results.every(item => item.status === "sent") ? "sent"
    : results.every(item => item.status === "scheduled") ? "scheduled"
    : results.every(item => item.status === "cancelled") ? "cancelled"
    : results.every(item => item.status === "failed") ? "failed"
    : results.some(item => item.status === "sent") ? "partial" : "uncertain" };
}
function checkedResult(value, snapshot) {
  if (!Array.isArray(value?.results) || value.results.length !== snapshot.destinations.length
    || !snapshot.destinations.every(destination => value.results.filter(item => sameDestination(item, destination)).length === 1)
    || value.results.some(item => item.status === "scheduled" && (!snapshot.scheduledAt || Date.parse(item.scheduledAt) !== Date.parse(snapshot.scheduledAt)))
    || value.results.some(item => !STATUS_LABELS[item.status])) throw new Error("Le résultat de tous les serveurs n’a pas pu être confirmé.");
  return combinedResult(snapshot.reference, value.results.map(item => ({ ...snapshot.destinations.find(destination => sameDestination(item, destination)), ...item })));
}
function ResultsList({ results }) {
  useLanguage();
  return <ul className="community-announcement-receipts">{results.map(item => {
    const [label, tone] = STATUS_LABELS[item.status] || ["État inconnu", "slate"];
    return <li key={item.guildId}><div><strong>{item.guildName || t("Serveur {0}", [item.guildId])}</strong><p>#{item.channelName || item.channelId}</p>{item.error && <p>{t(item.error)}</p>}<DiscordLink href={item.messageUrl}>{t("Voir le message Discord")}</DiscordLink></div><Badge tone={tone}>{t(label)}</Badge></li>;
  })}</ul>;
}

function CancelSchedule({ reference, scheduledAt, disabled, onCancel }) {
  const [confirm, setConfirm] = useState(false);
  if (!(Date.parse(scheduledAt) > Date.now())) return null;
  return confirm ? <div className="community-announcement-actions">
    <p>{t("Annuler l’envoi de « {0} » sur tous les serveurs concernés ?", [reference])}</p>
    <Button type="button" variant="danger" disabled={disabled} onClick={() => onCancel(reference)}>{t("Confirmer l’annulation")}</Button>
    <Button type="button" variant="ghost" disabled={disabled} onClick={() => setConfirm(false)}>{t("Garder la programmation")}</Button>
  </div> : <Button type="button" variant="ghost" icon={X} disabled={disabled} onClick={() => setConfirm(true)}
    aria-label={t("Annuler la programmation de {0}", [reference])}>{t("Annuler la programmation")}</Button>;
}

function ScheduledSignature({ item, loading, busy, onSave }) {
  const id = useId();
  if (!item?.hasImage || item.status !== "scheduled" || !(Date.parse(item.scheduledAt) > Date.now())) return null;
  const { reference, hideReference } = item;
  return <div className="community-announcement-signature">
    <span id={id} role="status">{t("Signature Discord")} <strong>{hideReference ? "NXT5" : `NXT5 · ${reference}`}</strong></span>
    <Button type="button" size="sm" variant="ghost" aria-describedby={id} disabled={loading || Boolean(busy)}
      loading={busy === "signature:" + reference} onClick={event => {
        if (!(event?.detail > 1)) return onSave(item);
      }}>
      {hideReference ? t("Afficher l’identifiant") : t("Masquer l’identifiant")}
    </Button>
  </div>;
}

export default function CommunityAnnouncementsPanel() {
  useLanguage();
  const id = useId();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [destinations, setDestinations] = useState([]);
  const [reference, setReference] = useState(newReference);
  const [content, setContent] = useState("");
  const [schedule, setSchedule] = useState(null);
  const [image, setImage] = useState(null);
  const [imageError, setImageError] = useState("");
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState("");
  const [checkingReference, setCheckingReference] = useState("");
  const [notice, setNotice] = useState("");
  const mounted = useRef(false);
  const request = useRef(null);
  const savedDestinations = useRef(null);
  const revision = useRef(0);
  const mutation = useRef(false);
  const attempt = useRef(null);
  const previewRef = useRef(null);
  const resultRef = useRef(null);
  const fileInput = useRef(null);

  const clearAccess = useCallback(() => {
    setData(null); setPreview(null); setResult(null); setDestinations([]);
    savedDestinations.current = null; attempt.current = null;
  }, []);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true); setLoadError("");
    try {
      const next = await announcementFetch({ signal: controller.signal });
      if (!validData(next)) throw new Error("Les informations des annonces sont incomplètes. Actualise les serveurs pour réessayer.");
      if (!mounted.current || controller.signal.aborted) return;
      const previous = savedDestinations.current;
      setDestinations(current => !attempt.current && (previous === null || destinationKey(current) === destinationKey(previous)) ? next.destinations : current);
      savedDestinations.current = next.destinations;
      setData(next);
      // Permissions may have changed even when the saved selection is identical.
      revision.current += 1; setPreview(null);
      if (attempt.current) {
        const snapshot = attempt.current;
        setResult(current => {
          const rows = snapshot.destinations.map(destination => {
            const receipt = next.announcements.find(item => item.reference === snapshot.reference && sameDestination(item, destination));
            const prior = current?.results.find(item => sameDestination(item, destination));
            return { ...destination, ...(prior || { status: "uncertain" }), ...(receipt || {}) };
          });
          return combinedResult(snapshot.reference, rows);
        });
      }
    } catch (failure) {
      if (!mounted.current || controller.signal.aborted) return;
      if ([401, 403].includes(failure.status)) clearAccess();
      setLoadError(failure.message || "Impossible de charger les serveurs Discord.");
    } finally { if (mounted.current && !controller.signal.aborted) setLoading(false); }
  }, [clearAccess]);
  useEffect(() => {
    mounted.current = true; refresh();
    return () => { mounted.current = false; request.current?.abort(); };
  }, [refresh]);

  const locked = busy === "publish" || Boolean(result);
  const destinationChanged = Boolean(data) && destinationKey(destinations) !== destinationKey(data.destinations);
  const validDestinations = destinations.length > 0 && destinations.length <= MAX_SERVERS && destinations.every(destination => {
    if (result?.results.some(item => sameDestination(item, destination) && ["sent", "uncertain", "sending"].includes(item.status))) return true;
    const guild = data?.guilds.find(item => item.id === destination.guildId);
    return !guild?.error && guild?.channels.some(channel => channel.id === destination.channelId && channel.canSend);
  });
  const configured = validDestinations && !destinationChanged;
  const { scheduledAt, error: scheduleError } = schedule ? parseSchedule(schedule) : {};
  const validContent = Boolean(reference.trim() && content.trim()) && content.length <= MAX_CONTENT && !imageError && (!schedule || Boolean(scheduledAt));
  const hasDraft = Boolean(content.trim() || image || schedule || imageError);
  const dirty = destinationChanged || (hasDraft && !["sent", "scheduled", "cancelled"].includes(result?.status));
  const history = data?.announcements.filter(item => item.status !== "scheduled").slice(0, 20) || [];
  const upcoming = new Map();
  for (const item of data?.announcements || []) {
    if (item.status !== "scheduled" || item.reference === result?.reference) continue;
    if (!upcoming.has(item.reference)) upcoming.set(item.reference, []);
    upcoming.get(item.reference).push(item);
  }
  useAdminNavigationGuard({ dirty, disabled: Boolean(busy) });
  useEffect(() => {
    if (!dirty || typeof window === "undefined") return undefined;
    const beforeUnload = event => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);
  useEffect(() => { if (preview) previewRef.current?.focus(); }, [preview]);
  useEffect(() => { if (result) resultRef.current?.focus(); }, [result]);

  function change(setter, value) {
    revision.current += 1; setPreview(null); setError(""); setNotice(""); setter(value);
  }
  function removeImage() {
    change(setImage, null); setImageError("");
  }
  async function chooseImage(event) {
    const file = event.target.files?.[0];
    if (!file || mutation.current || locked) return;
    event.target.value = "";
    mutation.current = true; setBusy("image"); removeImage();
    try {
      const next = await readAnnouncementImage(file);
      if (mounted.current) setImage(next);
    } catch (failure) {
      if (mounted.current) setImageError(failure.message || t("Impossible de lire ce fichier PNG."));
    } finally { mutation.current = false; if (mounted.current) setBusy(""); }
  }
  async function saveSignature(item) {
    if (mutation.current || loading || !(Date.parse(item.scheduledAt) > Date.now())) return;
    mutation.current = true; setBusy("signature:" + item.reference); setError("");
    const hideReference = !item.hideReference;
    const unconfirmed = t("Signature non confirmée. Actualise les serveurs pour vérifier son état.");
    try {
      const next = await announcementFetch({ method: "POST", body: JSON.stringify({ action: "signature", reference: item.reference, hideReference }) });
      if (next?.reference !== item.reference || next.hideReference !== hideReference) throw new Error(unconfirmed);
      if (!mounted.current) return;
      setData(current => ({ ...current, announcements: current.announcements.map(row => row.reference === item.reference ? { ...row, hideReference } : row) }));
    } catch (failure) {
      if (!mounted.current) return;
      if ([401, 403].includes(failure.status)) clearAccess();
      setError(failure.message || unconfirmed);
    } finally { mutation.current = false; if (mounted.current) setBusy(""); }
  }
  async function cancelSchedule(targetReference) {
    if (mutation.current || loading) return;
    mutation.current = true; setBusy("cancel"); setError(""); setNotice("");
    try {
      const next = await announcementFetch({ method: "POST", body: JSON.stringify({ action: "cancel", reference: targetReference }) });
      if (next?.reference !== targetReference || !next.results?.length || !next.results.every(item => item.status === "cancelled")) {
        throw new Error(t("Annulation non confirmée. Actualise les serveurs pour vérifier l’état de l’annonce."));
      }
      if (!mounted.current) return;
      if (attempt.current?.reference === targetReference) setResult(checkedResult(next, attempt.current));
      else setNotice(t("Programmation annulée pour tous les serveurs."));
      setData(current => ({ ...current, announcements: current.announcements.map(item => item.reference === targetReference ? { ...item, status: "cancelled" } : item) }));
      refresh();
    } catch (failure) {
      if (!mounted.current) return;
      if ([401, 403].includes(failure.status)) clearAccess();
      else refresh();
      setError(failure.message || t("Annulation non confirmée. Actualise les serveurs pour vérifier l’état de l’annonce."));
    } finally { mutation.current = false; if (mounted.current) setBusy(""); }
  }
  function toggleGuild(guild, checked) {
    change(setDestinations, checked ? [...destinations, { guildId: guild.id, channelId: guild.channelId || "" }] : destinations.filter(item => item.guildId !== guild.id));
  }
  async function configure() {
    if (mutation.current || loading || busy === "publish" || !destinationChanged || !validDestinations) return;
    mutation.current = true; setBusy("configure"); setError(""); setNotice(""); setPreview(null);
    const selected = destinations;
    try {
      await announcementFetch({ method: "POST", body: JSON.stringify({ action: "configure", destinations: selected, ...(result ? { reference: result.reference } : {}) }) });
      if (!mounted.current) return;
      savedDestinations.current = selected;
      setData(current => current ? { ...current, destinations: selected } : current);
      setNotice("Destinations enregistrées. Aucun message n’a été envoyé.");
    } catch (failure) {
      if (!mounted.current) return;
      if ([401, 403].includes(failure.status)) clearAccess();
      setError(failure.message || "Impossible d’enregistrer les destinations.");
    } finally { mutation.current = false; if (mounted.current) setBusy(""); }
  }
  async function preparePreview(event, retry = false) {
    event?.preventDefault();
    if (mutation.current || loading || (locked && !retry) || !configured || !validContent || (retry && attempt.current?.scheduledAt)) return;
    mutation.current = true;
    const currentRevision = revision.current;
    setBusy("preview"); setError(""); setNotice(""); setPreview(null);
    try {
      const options = { ...(scheduledAt && { scheduledAt }), ...(image && { image: { dataUrl: image.dataUrl, alt: image.alt.trim() } }) };
      const next = await announcementFetch({ method: "POST", body: JSON.stringify({ action: "preview", reference, content, destinations, ...options }) });
      if (!next?.previewToken || next.content !== content || next.reference !== reference || !Array.isArray(next.destinations)
        || (next.scheduledAt ?? null) !== (scheduledAt ?? null)
        || (next.imageAlt ?? null) !== (options.image?.alt ?? null)
        || destinationKey(next.destinations) !== destinationKey(destinations)) throw new Error("L’aperçu est incomplet ou les destinations ont changé. Actualise les serveurs, puis prépare un nouvel aperçu.");
      if (mounted.current && currentRevision === revision.current) setPreview({ ...next, ...options });
    } catch (failure) {
      if (!mounted.current) return;
      if ([401, 403].includes(failure.status)) clearAccess();
      if (currentRevision === revision.current) setError(failure.message || "Impossible de préparer l’aperçu.");
    } finally { mutation.current = false; if (mounted.current) setBusy(""); }
  }
  async function publish() {
    const snapshot = preview;
    if (mutation.current || loading || !snapshot || !configured) return;
    mutation.current = true; attempt.current = snapshot;
    setBusy("publish"); setError(""); setNotice("");
    try {
      const next = await announcementFetch({ method: "POST", body: JSON.stringify({ action: "publish", reference: snapshot.reference, content: snapshot.content,
        ...(snapshot.scheduledAt && { scheduledAt: snapshot.scheduledAt }), ...(snapshot.image && { image: snapshot.image }),
        destinations: snapshot.destinations.map(({ guildId, channelId }) => ({ guildId, channelId })), previewToken: snapshot.previewToken }) });
      const confirmed = checkedResult(next, snapshot);
      if (!mounted.current) return;
      setResult(confirmed); setPreview(null); refresh();
    } catch (failure) {
      if (!mounted.current) return;
      if ([401, 403].includes(failure.status)) clearAccess();
      else if (!failure.status || failure.status >= 500) {
        setResult(current => combinedResult(snapshot.reference, snapshot.destinations.map(destination => ({ ...destination,
          ...(current?.results.find(item => sameDestination(item, destination)) || { status: "uncertain" }) }))));
        setPreview(null);
      } else { setPreview(null); if (!result) attempt.current = null; }
      setError(failure.message || "Impossible de confirmer le résultat de l’envoi.");
    } finally { mutation.current = false; if (mounted.current) setBusy(""); }
  }
  async function recover(targetReference, guildId) {
    if (mutation.current || loading || !targetReference) return;
    mutation.current = true; setBusy("recover"); setCheckingReference(`${targetReference}:${guildId || "all"}`); setError(""); setNotice("");
    try {
      const next = await announcementFetch({ method: "POST", body: JSON.stringify({ action: "recover", reference: targetReference, ...(guildId ? { guildId } : {}) }) });
      if (!Array.isArray(next?.results) || !next.results.length || next.results.some(item => !STATUS_LABELS[item.status])) throw new Error("Le résultat de l’envoi n’a pas pu être confirmé.");
      if (!mounted.current) return;
      if (attempt.current?.reference === targetReference) {
        if (!guildId) setResult(checkedResult(next, attempt.current));
        else setResult(current => current ? combinedResult(targetReference, current.results.map(item => ({ ...item, ...(next.results.find(row => sameDestination(row, item)) || {}) }))) : current);
      } else setNotice("Vérification terminée. Consulte le résultat dans l’historique. Aucun nouveau message n’a été envoyé.");
      setData(current => current ? { ...current, announcements: current.announcements.map(item => item.reference === targetReference
        ? { ...item, ...(next.results.find(row => sameDestination(row, item)) || {}) } : item) } : current);
      refresh();
    } catch (failure) {
      if (!mounted.current) return;
      if ([401, 403].includes(failure.status)) clearAccess();
      setError(failure.message || "Impossible de vérifier le résultat de l’envoi.");
    } finally { mutation.current = false; if (mounted.current) { setBusy(""); setCheckingReference(""); } }
  }
  function startNew() {
    if (mutation.current || !result || pendingResult(result)) return;
    revision.current += 1; attempt.current = null;
    setSchedule(null); setImage(null); setImageError("");
    setReference(newReference()); setContent(""); setPreview(null); setResult(null); setError(""); setNotice("");
  }

  async function restore(targetReference) {
    if (mutation.current || loading || hasDraft || result) return;
    const currentRevision = revision.current;
    mutation.current = true; setBusy("restore"); setError(""); setNotice("");
    try {
      const next = await announcementFetch({ method: "POST", body: JSON.stringify({ action: "restore", reference: targetReference }) });
      if (next?.scheduledAt || next?.results?.some(item => item.scheduledAt || ["scheduled", "cancelled"].includes(item.status))) {
        throw new Error(t("Une annonce programmée ne peut pas être renvoyée manuellement."));
      }
      if (next?.reference !== targetReference || typeof next.content !== "string" || !Array.isArray(next.destinations) || !next.destinations.length) throw new Error("Impossible de retrouver le texte et les destinations de cette annonce.");
      const snapshot = { ...next, destinations: next.destinations.map(item => {
        const guild = data.guilds.find(value => value.id === item.guildId);
        return { ...item, guildName: guild?.name, channelName: guild?.channels.find(value => value.id === item.channelId)?.name };
      }) };
      const restored = checkedResult(next, snapshot);
      if (!mounted.current) return;
      if (currentRevision !== revision.current) {
        setNotice("Ton brouillon a changé. Il est conservé ; vide-le avant de reprendre une autre annonce.");
        return;
      }
      revision.current += 1; attempt.current = snapshot;
      setImage(next.image || null);
      setReference(next.reference); setContent(next.content); setDestinations(next.destinations.map(({ guildId, channelId }) => ({ guildId, channelId })));
      setPreview(null); setResult(restored);
      setNotice("Annonce retrouvée. Prépare un nouvel aperçu pour envoyer uniquement aux destinations en attente ou en échec.");
    } catch (failure) {
      if (!mounted.current) return;
      if ([401, 403].includes(failure.status)) clearAccess();
      setError(failure.message || "Impossible de reprendre cette annonce.");
    } finally { mutation.current = false; if (mounted.current) setBusy(""); }
  }

  return <Surface className="community-announcements"><section aria-labelledby={`${id}-title`}>
    <header className="community-announcements-heading">
      <div><h3 id={`${id}-title`}><Megaphone size={20} aria-hidden="true" />{t("Annonces communautaires")}</h3><p>{t("Publie la même annonce sur un ou plusieurs serveurs où le bot est installé.")}</p></div>
      <Button type="button" variant="ghost" icon={RefreshCw} onClick={refresh} disabled={loading || Boolean(busy)}>{loading ? t("Chargement des serveurs…") : t("Actualiser les serveurs")}</Button>
    </header>
    {loadError && <div className="community-announcement-notice is-error" role="alert"><strong>{data ? t("L’actualisation des serveurs a échoué.") : t("Annonces indisponibles.")}</strong><p>{t(loadError)}</p>{data && <p>{t("Les dernières informations restent affichées.")}</p>}</div>}
    {error && <div className="community-announcement-notice is-error" role="alert">{t(error)}</div>}
    {loading && !data && <p className="community-announcement-help" role="status">{t("Chargement des serveurs du bot et de leurs salons…")}</p>}
    {data && <>
      {upcoming.size > 0 && <section className="community-announcement-upcoming" aria-labelledby={`${id}-upcoming`}>
        <h4 id={`${id}-upcoming`}>{t("Annonces programmées")}</h4>
        {[...upcoming.values()].map(rows => {
          const item = rows[0];
          return <div key={item.reference}>
            <strong>{item.reference}</strong>
            <p><time dateTime={item.scheduledAt}>{scheduleLabel(item.scheduledAt)}</time>{item.hasImage && t(" · Image jointe")}</p>
            <ul>{rows.map(row => {
              const guild = data.guilds.find(value => value.id === row.guildId);
              const channel = guild?.channels.find(value => value.id === row.channelId);
              return <li key={row.guildId}>{row.guildName || guild?.name || row.guildId} · #{row.channelName || channel?.name || row.channelId}</li>;
            })}</ul>
            <ScheduledSignature item={item} loading={loading} busy={busy} onSave={saveSignature} />
            <CancelSchedule reference={item.reference} scheduledAt={item.scheduledAt} disabled={loading || Boolean(busy)} onCancel={cancelSchedule} />
          </div>;
        })}
      </section>}
      {!data.community?.joined && <div className="community-announcement-notice"><strong>{t("Ajoute le bot à ton serveur communauté")}</strong><p>{t("Le serveur NXT5 indiqué sur la page Contact n’accueille pas encore le bot. Invite-le, puis actualise les serveurs pour choisir son salon.")}</p><DiscordLink kind="install" href={data.community?.installUrl}>{t("Inviter le bot sur le serveur communauté")}</DiscordLink><p>{t("L’autorisation s’ouvre dans Discord et demande la permission Administrateur. Tu dois pouvoir gérer ce serveur.")}</p></div>}
      <fieldset className="community-announcement-servers" aria-describedby={`${id}-servers-help`}>
        <legend>{t("Serveurs destinataires")}</legend>
        <p className="community-announcement-help" id={`${id}-servers-help`}>{t("Coche les serveurs, puis choisis un salon pour chacun. Jusqu’à ")}{MAX_SERVERS}{t(" serveurs par annonce.")}</p>
        {!data.guilds.length && <p className="community-announcement-help">{t("Aucun serveur disponible. Invite le bot, puis actualise cette liste.")}</p>}
        {data.guilds.map(guild => {
          const selected = destinations.find(item => item.guildId === guild.id);
          const unavailable = Boolean(guild.error) || !guild.channels.some(channel => channel.canSend);
          return <div className="community-announcement-guild" key={guild.id}>
            <label className="community-announcement-guild-choice"><input type="checkbox" checked={Boolean(selected)} onChange={event => toggleGuild(guild, event.target.checked)}
              disabled={locked || busy === "configure" || (!selected && (unavailable || destinations.length >= MAX_SERVERS))} /><span><strong>{guild.name || guild.id}</strong>{guild.id === data.community?.guildId && <small>{t("Serveur communauté · Contact")}</small>}</span></label>
            {guild.error && <p className="community-announcement-help">{t(guild.error)}</p>}
            {!guild.error && unavailable && <p className="community-announcement-help">{t("Aucun salon autorisé. Vérifie les permissions du bot, puis actualise les serveurs.")}</p>}
            {selected && <SelectInput label={t("Salon d’annonces · {0}", [guild.name || guild.id])} value={selected.channelId} onChange={value => change(setDestinations, destinations.map(item => item.guildId === guild.id ? { ...item, channelId: value } : item))} disabled={locked || busy === "configure"}>
              <option value="">{t("Choisir un salon")}</option>
              {selected.channelId && !guild.channels.some(item => item.id === selected.channelId) && <option value={selected.channelId} disabled>{t("Salon enregistré indisponible")}</option>}
              {guild.channels.map(channel => <option key={channel.id} value={channel.id} disabled={!channel.canSend}>#{channel.name || channel.id}{!channel.canSend ? t(" · Envoi non autorisé") : ""}</option>)}
            </SelectInput>}
          </div>;
        })}
        {destinations.filter(item => !data.guilds.some(guild => guild.id === item.guildId)).map(item => <div className="community-announcement-guild" key={item.guildId}><label className="community-announcement-guild-choice"><input type="checkbox" checked onChange={() => change(setDestinations, destinations.filter(destination => destination.guildId !== item.guildId))} disabled={locked || busy === "configure"} /><span>{t("Serveur ")}{item.guildId}{t(" indisponible")}</span></label><p className="community-announcement-help">{t("Actualise les serveurs ou retire cette destination avant de continuer.")}</p></div>)}
      </fieldset>
      {destinationChanged && upcoming.size > 0 && <p className="community-announcement-notice" role="alert">{t("Modifier les destinations bloquera les annonces déjà programmées.")}</p>}
      <div className="community-announcement-actions"><Button type="button" variant="ghost" icon={busy === "configure" ? Loader2 : Check} onClick={configure} disabled={loading || Boolean(busy) || !destinationChanged || !validDestinations}>{busy === "configure" ? t("Enregistrement…") : result ? t("Rétablir les destinations de cet envoi") : t("Enregistrer les destinations")}</Button><DiscordLink kind="install" href={data.installUrl}>{t("Ajouter le bot à un autre serveur")}</DiscordLink></div>
      <p className="community-announcement-help">{!destinations.length ? t("Sélectionne au moins un serveur pour préparer l’aperçu.") : !validDestinations ? t("Choisis un salon autorisé pour chaque serveur sélectionné.") : destinationChanged ? t("Enregistre ces destinations avant de préparer l’aperçu.") : t("{0} serveur{1} sélectionné{2}. L’envoi aura lieu uniquement après ta confirmation de l’aperçu.", [destinations.length, destinations.length > 1 ? "s" : "", destinations.length > 1 ? "s" : ""])}</p>
      {notice && <p className="community-announcement-notice" role="status">{t(notice)}</p>}
      <form className="community-announcement-editor" onSubmit={preparePreview}>
        <TextInput label={t("Identifiant de l’annonce")} value={reference} onChange={value => change(setReference, value)} maxLength={80} pattern="[A-Za-z0-9][A-Za-z0-9._\-]{0,79}" required disabled={locked} aria-describedby={`${id}-reference-help`} />
        <p className="community-announcement-help" id={`${id}-reference-help`}>{t("Conservé pour chaque serveur lors d’une vérification ou d’une reprise, afin d’éviter les doublons.")}</p>
        <TextAreaInput label={t("Texte de l’annonce (Markdown Discord)")} value={content} onChange={value => change(setContent, value)} rows={10} maxLength={MAX_CONTENT} required disabled={locked} placeholder={t("Rédige ou colle ton annonce ici…")} aria-describedby={`${id}-content-help`} />
        <div className="community-announcement-editor-meta" id={`${id}-content-help`}><p>{t("Les mentions ne déclenchent aucune notification.")}</p><span>{content.length} / {MAX_CONTENT}{t(" caractères")}</span></div>
        {(!locked || image) && <div className="community-announcement-image">
          {!locked && <div className="community-announcement-actions">
            <input ref={fileInput} hidden type="file" accept="image/png" onChange={chooseImage} disabled={Boolean(busy)} />
            <Button type="button" variant="secondary" icon={ImagePlus} disabled={Boolean(busy)} loading={busy === "image"} aria-describedby={`${id}-image-help`} onClick={() => fileInput.current?.click()}>
              {image ? t("Changer l’image") : t("Ajouter une image")}
            </Button>
            {(image || imageError) && <Button type="button" variant="ghost" icon={X} disabled={Boolean(busy)} onClick={removeImage}>{t("Retirer l’image")}</Button>}
            <p id={`${id}-image-help`}>{t("PNG · 3 Mio maximum · 4 096 px par côté")}</p>
          </div>}
          {imageError && <p role="alert" className="community-announcement-notice is-error">{imageError}</p>}
          {image && <div className="community-announcement-attachment">
            <img src={image.dataUrl} alt={image.alt || t("Image de l’annonce")} />
            <TextInput label={t("Texte alternatif (facultatif)")} value={image.alt} maxLength={512} disabled={locked}
              placeholder={t("Décris ce que montre l’image")} onChange={alt => change(setImage, { ...image, alt })} />
          </div>}
        </div>}
        {!locked && <>
          <div className="community-announcement-schedule">
            <SelectInput label={t("Moment de l’envoi")} value={schedule ? "scheduled" : "now"} onChange={value => change(setSchedule, value === "scheduled" ? { date: "", time: "" } : null)}>
              <option value="now">{t("Dès la confirmation")}</option>
              <option value="scheduled">{t("Programmer")}</option>
            </SelectInput>
            {schedule && <>
              <TextInput type="date" label={t("Date (Paris)")} value={schedule.date} required min={parisDateTime(Date.now()).date}
                aria-invalid={Boolean(scheduleError)} aria-describedby={scheduleError ? `${id}-schedule-error` : undefined} onChange={date => change(setSchedule, { ...schedule, date })} />
              <TextInput type="time" label={t("Heure (Paris)")} value={schedule.time} required step={60}
                aria-invalid={Boolean(scheduleError)} aria-describedby={scheduleError ? `${id}-schedule-error` : undefined} onChange={time => change(setSchedule, { ...schedule, time })} />
            </>}
          </div>
          {scheduleError && <p className="community-announcement-notice is-error" role="alert" id={`${id}-schedule-error`}>{scheduleError}</p>}
        </>}
        {!locked && <div className="community-announcement-actions"><Button type="submit" variant={preview ? "ghost" : "primary"} icon={busy === "preview" ? Loader2 : Eye} disabled={loading || Boolean(busy) || !configured || !validContent}>{busy === "preview" ? t("Préparation de l’aperçu…") : t("Préparer l’aperçu")}</Button><p>{t("L’aperçu ne publie aucun message.")}</p></div>}
      </form>
      {preview && <section className="community-announcement-preview" aria-labelledby={`${id}-preview-title`}>
        <h4 id={`${id}-preview-title`} ref={previewRef} tabIndex={-1}>{t("Aperçu de l’annonce")}</h4>
        <ul className="community-announcement-targets">{preview.destinations.map(item => <li key={item.guildId}><strong>{item.guildName || item.guildId}</strong> · #{item.channelName || item.channelId}</li>)}</ul>
        <p className="community-announcement-help">{t("Texte exact à publier. La mise en forme Markdown sera appliquée dans Discord.")}</p><pre>{preview.content}</pre>
        {preview.image && <img className="community-announcement-preview-image" src={preview.image.dataUrl} alt={preview.image.alt || t("Image de l’annonce")} />}
        {preview.scheduledAt && <p><strong><time dateTime={preview.scheduledAt}>{scheduleLabel(preview.scheduledAt)}</time></strong></p>}
        <div className="community-announcement-actions">
          <Button type="button" loading={busy === "publish"} icon={preview.scheduledAt ? CalendarClock : Send} onClick={publish} disabled={loading || Boolean(busy) || !configured || !validContent}>
            {preview.scheduledAt ? t("Programmer sur Discord") : busy === "publish" ? t("Publication…") : result ? t("Reprendre les envois sur Discord") : t("Publier sur Discord")}
          </Button>
          <p>{preview.scheduledAt ? t("Le bot enverra l’annonce à l’heure indiquée, même si tu fermes cette page.") : result ? t("Seuls les envois en attente ou en échec seront tentés. Les messages déjà envoyés ou à vérifier ne sont pas renvoyés.") : t("Cette action publie dans les {0}.", [preview.destinations.length === 1 ? t("serveur et salon indiqués") : t("{0} serveurs indiqués", [preview.destinations.length])])}</p>
        </div>
      </section>}
      {result && <div ref={resultRef} tabIndex={-1} role="status" className={`community-announcement-notice ${["sent", "scheduled", "cancelled"].includes(result.status) ? "is-success" : "is-uncertain"}`}>
        <strong>{result.status === "scheduled" ? t("Annonce programmée pour le {0}.", [scheduleLabel(result.results[0].scheduledAt)])
          : result.status === "cancelled" ? t("Programmation annulée pour tous les serveurs.")
          : result.status === "sent" ? t("Annonce publiée sur tous les serveurs sélectionnés.") : result.status === "failed" ? t("Les envois ont échoué.") : t("Publication à compléter ou à vérifier.")}</strong>
        <p>{t("Identifiant : ")}{result.reference}</p><ResultsList results={result.results} />
        {result.status === "scheduled" && <ScheduledSignature item={data.announcements.find(item => item.reference === result.reference)} loading={loading} busy={busy} onSave={saveSignature} />}
        <div className="community-announcement-actions">
          {result.results.some(item => ["sending", "uncertain"].includes(item.status)) && <Button type="button" variant="ghost" icon={busy === "recover" ? Loader2 : RefreshCw} onClick={() => recover(result.reference)} disabled={loading || Boolean(busy)}>{t("Vérifier le résultat")}</Button>}
          {result.status === "scheduled" && <CancelSchedule reference={result.reference} scheduledAt={result.results[0].scheduledAt} disabled={loading || Boolean(busy)} onCancel={cancelSchedule} />}
          {!schedule && result.results.some(item => ["failed", "queued"].includes(item.status)) && !preview && <Button type="button" variant="ghost" icon={Eye} onClick={() => preparePreview(null, true)} disabled={loading || Boolean(busy) || !configured}>{t("Préparer la reprise des envois")}</Button>}
          {!pendingResult(result) && <Button type="button" variant="ghost" icon={Plus} onClick={startNew} disabled={Boolean(busy)}>{t("Nouvelle annonce")}</Button>}
        </div>
      </div>}
      <details className="community-announcement-history"><summary>{t("Derniers envois · ")}{history.length}</summary>
        {history.length ? <ol>{history.map(item => {
          const [label, tone] = STATUS_LABELS[item.status] || ["État inconnu", "slate"];
          const guild = data.guilds.find(value => value.id === item.guildId);
          const name = guild?.channels.find(value => value.id === item.channelId)?.name;
          const checking = checkingReference === `${item.reference}:${item.guildId}`;
          return <li key={item.id || `${item.reference}:${item.guildId}`}><div>
            <strong>{item.reference}</strong>
            <p>{item.guildName || guild?.name || t("Serveur {0}", [item.guildId])} · #{item.channelName || name || item.channelId}</p>
            <p><time dateTime={item.scheduledAt || item.createdAt || undefined}>{item.scheduledAt ? scheduleLabel(item.scheduledAt) : announcementDate(item.createdAt)}</time>{item.hasImage && t(" · Image jointe")}</p>
            <DiscordLink href={item.messageUrl}>{t("Voir le message Discord")}</DiscordLink>
            {["uncertain", "sending"].includes(item.status) && <div className="community-announcement-actions">
              <Button type="button" variant="ghost" icon={checking ? Loader2 : RefreshCw} onClick={() => recover(item.reference, item.guildId)} disabled={loading || Boolean(busy)} aria-label={t("Vérifier {0} sur {1}", [item.reference, item.guildName || guild?.name || item.guildId])}>{checking ? t("Vérification…") : t("Vérifier cet envoi")}</Button>
            </div>}
            {!item.scheduledAt && ["queued", "failed"].includes(item.status) && <div className="community-announcement-actions">
              <Button type="button" variant="ghost" icon={RefreshCw} onClick={() => restore(item.reference)} disabled={loading || Boolean(busy) || hasDraft || Boolean(result)}>{t("Reprendre cette annonce")}</Button>
              {(hasDraft || result) && <p className="community-announcement-help">{t("Termine ou vide le brouillon en cours avant de reprendre cette annonce.")}</p>}
            </div>}
          </div><Badge tone={tone}>{t(label)}</Badge></li>;
        })}</ol> : <p className="community-announcement-help">{t("Aucune annonce enregistrée.")}</p>}
      </details>
    </>}
  </section></Surface>;
}
