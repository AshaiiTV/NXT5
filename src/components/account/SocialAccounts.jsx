import { useLanguage } from "../../i18n/useLanguage.js";
import { t } from "../../i18n/translate.js";
import React, { useEffect, useRef, useState } from "react";
import { LEGAL_VERSION } from "../../../shared/legal.js";
import { Link2, Loader2, Lock, Mail, ShieldCheck, Unlink, UserPlus } from "lucide-react";
import { apiFetch } from "../../api/client.js";
import { isSafeInternalPath } from "../../app/routing.js";
import { writeRememberPreference } from "../../app/helpers.js";
import { Badge, Button, Surface, TextInput } from "../ui/Core.jsx";
import "./SocialAccounts.css";

const PROVIDERS = [
  { id: "google", label: "Google" },
  { id: "discord", label: "Discord" },
  { id: "apple", label: "Apple" },
  { id: "riot", label: "Riot" },
];

function providerLabel(id) {
  return PROVIDERS.find((provider) => provider.id === id)?.label || "ce service";
}

export function socialReturnContext(search = window.location.search) {
  const params = new URLSearchParams(search);
  const next = params.get("next");
  return {
    ...(isSafeInternalPath(next) && !/[\\\u0000-\u001f\u007f]/.test(next) ? { next } : {}),
    ...(params.get("invite") ? { invite: params.get("invite") } : {}),
  };
}

export function socialCallbackStatus(search = window.location.search) {
  const params = new URLSearchParams(search);
  const status = params.get("social");
  return ["linked", "cancelled", "expired", "failed", "account_changed", "conflict", "existing_account"].includes(status) ? status : null;
}

function Feedback({ children, success = false }) {
  useLanguage();
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, [children]);
  return <div ref={ref} tabIndex={-1} role={success ? "status" : "alert"} className={`nxt5-social-feedback ${success ? "is-success" : "is-error"}`}>{children}</div>;
}

export function SocialNotice({ status = socialCallbackStatus() }) {
  useLanguage();
  const provider = providerLabel(new URLSearchParams(window.location.search).get("provider"));
  const messages = {
    linked: `Ton compte ${provider} est associé à NXT5. Tu peux l’utiliser pour te connecter.`,
    cancelled: `La connexion avec ${provider} a été annulée. Tu peux réessayer.`,
    expired: "Cette demande a expiré. Recommence la connexion ou l’association.",
    failed: `La connexion avec ${provider} n’a pas abouti. Réessaie dans quelques instants.`,
    account_changed: "Ta session NXT5 a changé pendant l’association. Recommence depuis les paramètres du compte voulu.",
    conflict: `Ce compte ${provider} est déjà associé à un autre compte NXT5. Connecte-toi à celui-ci pour gérer l’association.`,
    existing_account: "Un compte NXT5 existe déjà avec cette adresse. Connecte-toi à ton compte existant, puis associe ce service dans Paramètres.",
  };
  return messages[status] ? <Feedback success={status === "linked"}>{t(messages[status])}</Feedback> : null;
}

// Discord's official mark (blurple), drawn inline like the 20 px Google "G" beside it.
function DiscordMark() {
  return <svg className="nxt5-provider-discord-mark" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="#5865F2" d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" /></svg>;
}

function ProviderSignInButton({ provider, disabled, loading, onClick, linking = false }) {
  useLanguage();
  const branded = provider.id === "google" || provider.id === "apple";
  const label = `Continuer avec ${provider.label}`;
  if (!branded) return (
    <Button type="button" variant="ghost" data-provider={provider.id} disabled={disabled} onClick={onClick}
      icon={loading ? Loader2 : provider.id === "discord" ? DiscordMark : undefined}
      className="w-full min-h-[52px]" aria-label={linking ? t("Associer {0}", [t(provider.label)]) : undefined}>
      <span className="nxt5-provider-label">{loading ? t("Ouverture de {0}…", [t(provider.label)]) : linking ? t("Associer") : t(label)}</span>
    </Button>
  );
  return <button type="button" className="nxt5-provider-button" data-provider={provider.id} disabled={disabled} aria-busy={loading || undefined} aria-label={linking ? t("{0} pour associer ce compte", [t(label)]) : undefined} onClick={onClick}>
    <img className="nxt5-provider-logo" src={provider.id === "google" ? "/assets/auth/google-g.svg" : "/assets/auth/apple-signin-black.svg"} alt="" aria-hidden="true" width={provider.id === "google" ? 20 : 31} height={provider.id === "google" ? 20 : 44} />
    <span className="nxt5-provider-label">{t(label)}</span>
    <span className="nxt5-provider-progress" aria-hidden="true">{loading && <Loader2 className="h-4 w-4 animate-spin" />}</span>
  </button>;
}

async function startSocialFlow(provider, flow, rememberMe = false) {
  const result = await apiFetch("auth-social-start", {
    method: "POST",
    body: JSON.stringify({ provider, flow, rememberMe, ...(flow === "link" ? {} : socialReturnContext()) }),
  });
  const destination = new URL(result?.authorizationUrl);
  if (destination.protocol !== "https:") throw new Error("Le service n’a pas fourni de lien de connexion valide.");
  if (flow !== "link") writeRememberPreference(rememberMe);
  window.location.assign(destination.href);
}

export function SocialLogin({ flow = "login", rememberMe = false, disabled = false }) {
  useLanguage();
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const inFlight = useRef(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    apiFetch("auth-social-status").then((result) => {
      if (active) setProviders(PROVIDERS.filter((provider) => result?.providers?.some((entry) => entry.id === provider.id && entry.enabled === true)));
    }).catch(() => { if (active) setError("Les autres méthodes de connexion ne sont pas disponibles pour le moment."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  async function start(provider) {
    if (inFlight.current || disabled) return;
    inFlight.current = true;
    setBusy(provider);
    setError("");
    try { await startSocialFlow(provider, flow, rememberMe); }
    catch (err) { setError(err.message || "La connexion n’a pas pu démarrer."); setBusy(""); inFlight.current = false; }
  }

  // Reserve the usual provider block (two 52 px buttons and the divider) so the form does not jump once they load.
  if (loading) return <section className="nxt5-social-login" aria-label={t("Autres méthodes de connexion")} aria-busy="true">
    <div className="flex flex-col gap-2" aria-hidden="true">{[0, 1].map((index) => <span key={index} className="nxt5-provider-skeleton" />)}</div>
    <p className="nxt5-social-divider" aria-hidden="true">{t("Ou avec ton e-mail")}</p>
    <p className="sr-only" role="status">{t("Chargement des autres méthodes de connexion…")}</p>
  </section>;
  if (!providers.length && !error) return null;
  return <section className="nxt5-social-login" aria-label={t("Autres méthodes de connexion")}>
    {!!providers.length && <><div className="flex flex-col gap-2">
      {providers.map((provider) => <ProviderSignInButton key={provider.id} provider={provider} disabled={disabled || Boolean(busy)} loading={busy === provider.id} onClick={() => start(provider.id)} />)}
    </div><p className="nxt5-social-divider">{t("Ou avec ton e-mail")}</p></>}
    {busy && <p className="mt-3 text-center text-sm text-slate-300" role="status">{t("Ouverture de ")}{t(providerLabel(busy))}…</p>}
    {error && (!providers.length
      ? <p role="alert" className="nxt5-social-inline-error">{t("Autres méthodes indisponibles.")} <button type="button" onClick={() => setAttempt((value) => value + 1)}>{t("Réessayer")}</button></p>
      : <div className="mt-3"><Feedback>{t(error)}</Feedback></div>)}
  </section>;
}

export function SocialSignup({ onComplete, loginHref, existingAccountHref = loginHref }) {
  useLanguage();
  const [emailRequested, setEmailRequested] = useState(false);
  const [emailToken] = useState(() => new URLSearchParams((window.location.hash || "").replace(/^#/, "")).get("email_token") || "");
  const [pending, setPending] = useState(null);
  const [form, setForm] = useState({ email: "", displayName: "" });
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [collision, setCollision] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    let active = true;
    if (emailToken) window.history?.replaceState(null, "", window.location.pathname + window.location.search);
    apiFetch("auth-social-pending").then((result) => {
      if (!active) return;
      if (!PROVIDERS.some((provider) => provider.id === result?.provider)) throw new Error("Cette inscription a expiré. Recommence avec le service de ton choix.");
      setPending(result);
      setForm({ email: result.email || "", displayName: result.name || "" });
    }).catch((err) => { if (active) setError(emailToken && err.code === "SOCIAL_EXPIRED"
      ? "Ouvre ce lien dans le navigateur où tu as commencé l’inscription (valable 15 min). Si le lien a expiré, recommence la connexion."
      : err.message || "Cette inscription a expiré. Recommence la connexion."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (inFlight.current || !pending) return;
    if (!emailToken && !legalAccepted) { setError("Accepte les conditions et le règlement pour créer ton compte."); return; }
    if (!emailToken && (!form.displayName.trim() || !form.email.trim())) { setError("Renseigne ton pseudo et ton adresse e-mail."); return; }
    inFlight.current = true;
    setSaving(true);
    setError("");
    setCollision(false);
    try {
      const result = await apiFetch("auth-social-complete", { method: "POST", body: JSON.stringify(emailToken ? { emailToken } : { displayName: form.displayName.trim(), email: form.email.trim(), acceptLegal: true, legalVersion: LEGAL_VERSION }) });
      if (result?.emailVerificationRequired === true) { setEmailRequested(true); return; }
      if (!result?.user?.id) throw new Error("La création du compte n’a pas pu être confirmée. Réessaie.");
      onComplete(result.user, result.destination);
    } catch (err) {
      const existing = err?.code === "SOCIAL_EMAIL_EXISTS";
      setCollision(existing);
      setError(existing ? "Un compte NXT5 existe déjà avec cette adresse. Connecte-toi à ton compte existant, puis associe ce service dans Paramètres. Tes comptes ne sont pas fusionnés automatiquement." : err.message || "La création du compte n’a pas abouti.");
    } finally { setSaving(false); inFlight.current = false; }
  }

  if (loading) return <p className="mt-5 text-sm text-slate-300" role="status">{t("Préparation de ton inscription…")}</p>;
  if (emailRequested) return <div className="nxt5-social-signup"><Feedback success>{t("Vérifie ta boîte e-mail pour poursuivre. Ouvre le lien dans ce navigateur sous quinze minutes. Si aucun message n’arrive, recommence la connexion.")}</Feedback><a href={loginHref}>{t("Revenir à la connexion")}</a></div>;
  if (emailToken && pending) return <div className="nxt5-social-signup"><p className="nxt5-social-help">{t("Confirme la création de ton compte avec ")}{t(providerLabel(pending.provider))}{t(" et l’adresse e-mail que tu viens de vérifier.")}</p><form onSubmit={submit}>{error && <Feedback>{t(error)}</Feedback>}<Button type="submit" disabled={saving} icon={saving ? Loader2 : ShieldCheck}>{saving ? t("Confirmation…") : t("Confirmer mon inscription")}</Button></form><a href={loginHref}>{t("Revenir à la connexion")}</a></div>;
  return <div className="nxt5-social-signup">
    {pending && <><p className="flex items-start gap-2 text-sm leading-6 text-cyan-100"><ShieldCheck aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" /><span>{t("Connexion avec ")}{t(providerLabel(pending.provider))}{t(" confirmée. Choisis ton pseudo NXT5 pour terminer.")}</span></p>
      <form onSubmit={submit} className="nxt5-auth-form">
        <fieldset disabled={saving} className="min-w-0 space-y-4">
          <TextInput label={t("Pseudo")} value={form.displayName} onChange={(displayName) => setForm((current) => ({ ...current, displayName }))} placeholder={t("Ex : Joueur NXT5")} required icon={UserPlus} autoComplete="nickname" />
          <TextInput label={t("E-mail de récupération")} value={form.email} onChange={(email) => setForm((current) => ({ ...current, email }))} placeholder="joueur@exemple.com" type="email" required icon={Mail} autoComplete="email" />
          {(!pending.emailVerified || form.email.trim().toLowerCase() !== pending.email?.toLowerCase()) && <p className="nxt5-social-help">{t("Nous t’enverrons un lien pour vérifier cette adresse et protéger la récupération de ton compte.")}</p>}
          <LegalConsent checked={legalAccepted} onChange={setLegalAccepted} />
          {error && <Feedback>{t(error)}</Feedback>}
          {collision && <a href={existingAccountHref} className="block text-sm font-black text-cyan-200 underline underline-offset-4">{t("Me connecter à mon compte existant")}</a>}
          <Button type="submit" disabled={saving || !legalAccepted || !form.displayName.trim() || !form.email.trim()} icon={saving ? Loader2 : UserPlus} className="nxt5-auth-submit">{saving ? t("Création…") : t("Créer mon compte NXT5")}</Button>
        </fieldset>
      </form></>}
    {!pending && error && <Feedback>{t(error)}</Feedback>}
    <a href={loginHref} className="block text-center text-sm font-black text-cyan-200 hover:text-white">{t("Revenir à la connexion")}</a>
  </div>;
}

export function LegalConsent({ checked, onChange }) {
  useLanguage();
  return <label className="nxt5-auth-consent"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} required /><span>{t("J’accepte les ")}<a href="/conditions" target="_blank" rel="noopener noreferrer">{t("conditions générales d’utilisation")}<span className="sr-only">{t(" (nouvel onglet)")}</span></a>{t(", le ")}<a href="/reglement" target="_blank" rel="noopener noreferrer">{t("règlement NXT5")}<span className="sr-only">{t(" (nouvel onglet)")}</span></a>{t(" et reconnais avoir lu la ")}<a href="/confidentialite" target="_blank" rel="noopener noreferrer">{t("politique de confidentialité")}<span className="sr-only">{t(" (nouvel onglet)")}</span></a>{t(" (version ")}{LEGAL_VERSION}).</span></label>;
}

export function SocialAccounts({ onStatus }) {
  useLanguage();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState("");
  const [unlinkProvider, setUnlinkProvider] = useState("");
  const [password, setPassword] = useState("");
  const inFlight = useRef(false);
  const trigger = useRef(null);
  const restoreTriggerFocus = useRef(false);
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;
  useEffect(() => {
    if (!unlinkProvider && restoreTriggerFocus.current) {
      restoreTriggerFocus.current = false;
      trigger.current?.focus();
    }
  }, [unlinkProvider]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch("auth-social-status").then((result) => {
      if (active) { setStatus(result); setError(""); onStatusRef.current?.({ hasPassword: result.hasPassword === true }); }
    }).catch((err) => { if (active) { setError(err.message || "Impossible de charger les comptes associés."); onStatusRef.current?.({ hasPassword: null, error: true }); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  async function link(provider) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(provider);
    setError("");
    setSuccess("");
    try { await startSocialFlow(provider, "link"); }
    catch (err) { setError(err.message || "L’association n’a pas pu démarrer."); setBusy(""); inFlight.current = false; }
  }

  function cancelUnlink() {
    if (inFlight.current) return;
    restoreTriggerFocus.current = true;
    setUnlinkProvider("");
    setPassword("");
  }

  async function unlink(event) {
    event.preventDefault();
    if (inFlight.current || !password || !status?.hasPassword) return;
    inFlight.current = true;
    setBusy(unlinkProvider);
    setError("");
    setSuccess("");
    try {
      await apiFetch("auth-social-unlink", { method: "POST", body: JSON.stringify({ provider: unlinkProvider, currentPassword: password }) });
      setStatus((current) => ({ ...current, linked: current.linked.filter((entry) => entry.provider !== unlinkProvider) }));
      setSuccess(`Ton compte ${providerLabel(unlinkProvider)} est dissocié. Tu peux te connecter avec ton e-mail et ton mot de passe NXT5.`);
      setUnlinkProvider("");
      setPassword("");
    } catch (err) { setError(err.message || "La dissociation n’a pas abouti."); }
    finally { setBusy(""); inFlight.current = false; }
  }

  return <Surface className="nxt5-social-connections xl:col-span-2">
    <Badge tone="info">{t("Connexions")}</Badge>
    <h3 className="nxt5-social-title">{t("Connexions associées")}</h3>
    <p className="nxt5-social-description">{t("Associe un service pour te reconnecter au même compte NXT5.")}{status?.providers?.some((provider) => provider.enabled === true) && t(" Services disponibles : {0}.", [PROVIDERS.filter((provider) => status.providers.some((entry) => entry.id === provider.id && entry.enabled === true)).map((provider) => provider.label).join(", ")])}</p>
    {socialCallbackStatus() && <div className="mt-4"><SocialNotice /></div>}
    {loading && <p className="mt-4 text-sm text-slate-300" role="status">{t("Chargement des comptes associés…")}</p>}
    {error && <div className="mt-4"><Feedback>{t(error)}</Feedback>{!status && <Button type="button" variant="ghost" className="mt-3" onClick={() => setAttempt((value) => value + 1)}>{t("Réessayer")}</Button>}</div>}
    {success && <div className="mt-4"><Feedback success>{t(success)}</Feedback></div>}
    {status && <div className="nxt5-social-connection-list">
      {PROVIDERS.map((provider) => {
        const available = status.providers?.some((entry) => entry.id === provider.id && entry.enabled === true);
        const linked = status.linked?.find((entry) => entry.provider === provider.id);
        return <div key={provider.id} className="nxt5-social-connection">
          <div className="nxt5-social-connection-row">
            <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-black text-white">{t(provider.label)}{linked && <Badge tone="info">{t("Associé")}</Badge>}</p>
              <p className="mt-1 break-words text-sm leading-6 text-slate-300">{linked ? linked.displayName || t("Ton compte {0}", [t(provider.label)]) : available ? t("Aucun compte associé") : t("Service non disponible")}</p>
              {linked && !available && <p className="nxt5-social-help">{t("La connexion avec ce service est temporairement indisponible.")}</p>}
            </div>
            {linked ? <Button type="button" variant="ghost" icon={Unlink} disabled={Boolean(busy) || !status.hasPassword || unlinkProvider === provider.id} onClick={(event) => { trigger.current = event.currentTarget; setUnlinkProvider(provider.id); setPassword(""); setSuccess(""); setError(""); }} aria-label={t("Dissocier {0}", [t(provider.label)])}>{t("Dissocier")}</Button> : available && (provider.id === "google" || provider.id === "apple") ? <div className="nxt5-provider-link-action"><ProviderSignInButton provider={provider} linking disabled={Boolean(busy) || Boolean(unlinkProvider)} loading={busy === provider.id} onClick={() => link(provider.id)} /></div> : <Button type="button" variant="ghost" icon={busy === provider.id ? Loader2 : Link2} disabled={!available || Boolean(busy) || Boolean(unlinkProvider)} onClick={() => link(provider.id)} aria-label={t("Associer {0}", [t(provider.label)])}>{busy === provider.id ? t("Ouverture…") : available ? t("Associer") : t("Indisponible")}</Button>}
          </div>
          {unlinkProvider === provider.id && <form onSubmit={unlink} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); cancelUnlink(); } }} className="nxt5-social-unlink">
            <p className="text-sm leading-6 text-slate-300">{t("Après la dissociation de ")}{t(provider.label)}{t(", ton e-mail et ton mot de passe NXT5 te permettront de te connecter.")}</p>
            <TextInput label={t("Mot de passe NXT5")} value={password} onChange={setPassword} type="password" required autoFocus autoComplete="current-password" icon={Lock} disabled={Boolean(busy)} />
            <div className="flex flex-wrap gap-2"><Button type="submit" variant="danger" disabled={!password || Boolean(busy)} icon={busy ? Loader2 : Unlink}>{busy ? t("Dissociation…") : t("Dissocier {0}", [t(provider.label)])}</Button><Button type="button" variant="ghost" onClick={cancelUnlink} disabled={Boolean(busy)}>{t("Annuler")}</Button></div>
          </form>}
        </div>;
      })}
    </div>}
    {status && !status.hasPassword && <p className="mt-4 border-t border-white/10 pt-4 text-sm leading-6 text-slate-300">{t("Crée d’abord un mot de passe NXT5 depuis la section Sécurité pour pouvoir dissocier un service ou modifier ton e-mail. Un lien sera envoyé à ton adresse.")}</p>}
  </Surface>;
}
