// Header, footer and links shared by every public page and the private shell.
// Kept apart from the page modules so each page chunk stays independent.
import { useLanguage } from "../../i18n/useLanguage.js";
import { t } from "../../i18n/translate.js";
import React from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { openCookieSettings } from "../../app/audience-client.js";
import { cx } from "../../app/helpers.js";
import { isSafeInternalPath } from "../../app/routing.js";
import { SUPPORT_URL } from "../../app/support.js";
import { Nxt5Wordmark } from "../../components/brand/BrandAssets.jsx";
import LanguageSwitcher from "../../i18n/LanguageSwitcher.jsx";

export function LinkButton({ href, children, icon: Icon, variant = "primary", size = "md", className = "", navigate, target, rel, ...props }) {
  useLanguage();
  const base = "nxt5-cyber-button nxt5-control inline-flex min-h-11 min-w-0 max-w-full items-center justify-center gap-2 whitespace-normal px-4 py-2.5 text-center text-sm font-semibold leading-5 transition duration-200";
  const variants = {
    primary: "nxt5-button-primary border",
    secondary: "nxt5-button-outline border",
    ghost: "nxt5-button-ghost border",
    danger: "nxt5-button-danger border",
  };

  function go(event) {
    if (event.defaultPrevented || !navigate || !isSafeInternalPath(href) || target === "_blank" || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    navigate(href);
  }

  return <a {...props} href={href} onClick={go} target={target} rel={target === "_blank" ? "noopener noreferrer" : rel} className={cx(base, variants[variant] || variants.primary, size === "sm" && "nxt5-button-sm", className)}>{Icon && <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />}<span className="min-w-0 break-words">{children}</span></a>;
}

export function SiteHeader({ children, navigate, simple = false }) {
  useLanguage();
  function goHome(event) {
    if (event.defaultPrevented || !navigate || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    navigate("/");
  }

  return (
    <header className="nxt5-entry-header">
      <a href="/" onClick={goHome} aria-label={t("Accueil NXT5")} className="shrink-0 transition hover:opacity-90"><Nxt5Wordmark className="nxt5-entry-wordmark" sizes="(max-width: 767px) 120px, 136px" loading="eager" /></a>
      {children && <div className="nxt5-entry-header-actions">{children}</div>}
    </header>
  );
}

export const INFORMATION_GROUPS = [
  { href: "/mentions-legales", label: "Cadre légal", pages: [["/mentions-legales", "Mentions légales"], ["/conditions", "Conditions d’utilisation"], ["/reglement", "Règlement NXT5"]] },
  { href: "/confidentialite", label: "Données & cookies", pages: [["/confidentialite", "Confidentialité"], ["/cookies", "Cookies et préférences"]] },
  { href: "/reseaux", label: "Réseaux & contact", pages: [["/reseaux", "La communauté"], ["/contact", "Contacter l’équipe"]] },
];

export function PublicTextLink({ href, navigate, children, ...props }) {
  useLanguage();
  function go(event) {
    if (event.defaultPrevented || !navigate || !isSafeInternalPath(href) || props.target === "_blank" || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    navigate(href);
  }
  return <a {...props} href={href} onClick={go}>{children}</a>;
}

export function PublicInformationNav({ navigate, activePath }) {
  useLanguage();
  return (
    <nav aria-label={t("Rubriques d’information")} className="nxt5-information-nav">
      {INFORMATION_GROUPS.map((group) => (
        <PublicTextLink key={group.href} href={group.href} navigate={navigate}
          aria-current={group.pages.some(([path]) => path === activePath) ? "location" : undefined}>
          {t(group.label)}
        </PublicTextLink>
      ))}
    </nav>
  );
}

export function LegalLinks({ navigate, showDebriefGuide = true, children }) {
  useLanguage();
  return (
    <footer className="nxt5-footer">
      <div className="nxt5-footer-inner">
        {children}
        <div className="nxt5-footer-main">
          {!children && (
            <PublicTextLink href="/" navigate={navigate} aria-label={t("Accueil NXT5")} className="nxt5-footer-brand">
              <Nxt5Wordmark className="nxt5-footer-wordmark" sizes="(max-width: 600px) 104px, 132px" />
            </PublicTextLink>
          )}
          <nav aria-label={t("Informations et contact")} className="nxt5-footer-information">
            {INFORMATION_GROUPS.map(({ href, label }) => (
              <PublicTextLink key={href} href={href} navigate={navigate}>
                {t(label)}<ArrowRight size={15} aria-hidden="true" />
              </PublicTextLink>
            ))}
          </nav>
        </div>
        <div className="nxt5-footer-bottom">
          <details className="nxt5-footer-directory">
            <summary>{t("Découvrir NXT5")}<ChevronDown size={15} aria-hidden="true" /></summary>
            <nav aria-label={t("Découvrir NXT5")}>
              <PublicTextLink href="/fonctionnalites" navigate={navigate}>{t("Fonctionnalités")}</PublicTextLink>
              <PublicTextLink href="/demo" navigate={navigate}>{t("Démonstration")}</PublicTextLink>
              <PublicTextLink href="/guides/importer-premier-scrim" navigate={navigate}>{t("Guide d’import")}</PublicTextLink>
              {showDebriefGuide && <PublicTextLink href="/guides/preparer-debrief" navigate={navigate}>{t("Guide de débrief")}</PublicTextLink>}
              <PublicTextLink href="/contact" navigate={navigate}>{t("Contacter l’équipe")}</PublicTextLink>
              {SUPPORT_URL && <PublicTextLink href="/soutenir" navigate={navigate}>{t("Soutenir NXT5")}</PublicTextLink>}
            </nav>
          </details>
          <LanguageSwitcher />
          <button type="button" onClick={openCookieSettings} aria-haspopup="dialog" className="nxt5-footer-cookies">{t("Gérer mes cookies")}</button>
          <p className="nxt5-footer-disclaimer">{t("NXT5 n’est pas affilié à Riot Games.")}</p>
        </div>
      </div>
    </footer>
  );
}
