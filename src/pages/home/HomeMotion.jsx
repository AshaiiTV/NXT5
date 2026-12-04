import { useLanguage } from "../../i18n/useLanguage.js";
import { t } from "../../i18n/translate.js";
import React, { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUpRight, Pause, Play } from "lucide-react";
import { Nxt5Wordmark } from "../../components/brand/BrandAssets.jsx";
import { Button } from "../../components/ui/Core.jsx";
import ProductStory from "./ProductStory.jsx";
import LueurDouceScene from "./LueurDouceScene.jsx";
import { engineConstrained, subscribeEngineConstraints } from "../../components/brand/glass-engine-gate.js";
import { LegalLinks, PublicTextLink } from "../public/PublicChrome.jsx";
import LanguageSwitcher from "../../i18n/LanguageSwitcher.jsx";

export default function HomeMotion({ navigate }) {
  useLanguage();
  const pageRef = useRef(null);
  const motionPositionRef = useRef(null);
  const [paused, setPaused] = useState(false);
  const [systemReduced, setSystemReduced] = useState(false);
  const [shortViewport, setShortViewport] = useState(false);
  const [economy, setEconomy] = useState(false);
  const [motionConfigured, setMotionConfigured] = useState(false);
  const [motionUnavailable, setMotionUnavailable] = useState(false);
  const reduced = paused || systemReduced || economy || motionUnavailable;

  useEffect(() => {
    if (!pageRef.current || typeof window.matchMedia !== "function") return;
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setSystemReduced(query.matches);
    query.addEventListener("change", change);
    const shortQuery = matchMedia("(max-height: 600px)");
    const resize = () => setShortViewport(shortQuery.matches);
    shortQuery.addEventListener("change", resize);
    const updateEconomy = () => setEconomy(
      document.documentElement.classList.contains("nxt5-low-gpu") || engineConstrained(),
    );
    const unsubscribeNetwork = subscribeEngineConstraints(updateEconomy);
    const observer = new MutationObserver(updateEconomy);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    change();
    resize();
    updateEconomy();
    setMotionConfigured(true);
    return () => {
      query.removeEventListener("change", change);
      shortQuery.removeEventListener("change", resize);
      observer.disconnect();
      unsubscribeNetwork();
    };
  }, []);

  useEffect(() => {
    const page = pageRef.current;
    if (!motionConfigured || !page) return;
    const header = page.querySelector(".hm-header");
    const introActions = page.querySelector(".hm-intro-actions");
    const scrollCue = page.querySelector(".hm-scroll-cue");
    const hero = page.querySelector(".hm-journey");
    const photograph = page.querySelector(".hm-signature-stage");
    const updateHeader = () => {
      const bounds = hero.getBoundingClientRect();
      const pastPhotograph = photograph.getBoundingClientRect().bottom <= header.getBoundingClientRect().bottom;
      const visible =
        reduced || shortViewport
          ? bounds.bottom < window.innerHeight * 0.55
          : -bounds.top >
            Math.max(1, bounds.height - window.innerHeight) * 0.62;
      header.classList.toggle("is-scrolled", visible);
      header.classList.toggle("show-wordmark", pastPhotograph);
    };
    window.addEventListener("scroll", updateHeader, { passive: true });
    window.addEventListener("resize", updateHeader);
    updateHeader();
    if (reduced || shortViewport) {
      introActions.inert = false;
      scrollCue.inert = false;
      return () => {
        window.removeEventListener("scroll", updateHeader);
        window.removeEventListener("resize", updateHeader);
      };
    }
    let cancelled = false;
    let context;
    let refreshFrame;
    let layoutObserver;
    Promise.all([import("gsap"), import("gsap/ScrollTrigger")])
      .then(([{ gsap }, { ScrollTrigger }]) => {
        if (cancelled) return;
        gsap.registerPlugin(ScrollTrigger);
        context = gsap.context(() => {
          const driver = { value: 0 };
          const timeline = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: {
              trigger: hero,
              start: "top top",
              end: "bottom bottom",
              scrub: 0.32,
              invalidateOnRefresh: true,
            },
          });
          timeline.to(
            driver,
            {
              value: 1,
              duration: 1,
              onUpdate: () => {
                const fading = driver.value > 0.22;
                if (
                  fading &&
                  !introActions.inert &&
                  (introActions.contains(document.activeElement) ||
                    scrollCue === document.activeElement)
                ) {
                  header
                    .querySelector(".hm-demo-link")
                    ?.focus({ preventScroll: true });
                }
                introActions.inert = fading;
                scrollCue.inert = fading;
              },
            },
            0,
          );
          // The shore and the sculpture form one visual plane throughout the handoff.
          const landscape = [photograph, page.querySelector(".hm-waterline")];
          timeline.to(
            landscape,
            { y: () => -Math.min(48, photograph.offsetHeight * 0.09), duration: 0.78, ease: "power1.out" },
            0,
          );
          timeline.to(".hm-intro", { yPercent: -36, duration: 0.36, ease: "power1.out" }, 0);
          timeline.to(".hm-intro, .hm-scroll-cue", { opacity: 0, duration: 0.18 }, 0.14);
          timeline.to(landscape, { opacity: 0.66, duration: 0.48, ease: "sine.inOut" }, 0.18);
          timeline.to(".hm-cinematic-shade", { opacity: 0.64, duration: 0.44, ease: "sine.inOut" }, 0.23);
          timeline.fromTo(
            ".hm-manifesto-line",
            { yPercent: 100, opacity: 0 },
            { yPercent: 0, opacity: 1, stagger: 0.085, duration: 0.26, ease: "power2.out" },
            0.30,
          );
          timeline.fromTo(
            ".hm-manifesto-note",
            { y: 12, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.18, ease: "power1.out" },
            0.62,
          );
          gsap.fromTo(
            ".ps-chapter-panel",
            { y: 38 },
            {
              y: 0,
              ease: "none",
              scrollTrigger: {
                trigger: ".ps-chapter-panel",
                start: "top 95%",
                end: "top 40%",
                scrub: 0.5,
              },
            },
          );
          gsap.fromTo(
            ".ps-team-connections path",
            { strokeDasharray: 1, strokeDashoffset: 1 },
            {
              strokeDashoffset: 0,
              ease: "none",
              stagger: 0.04,
              scrollTrigger: {
                trigger: ".ps-team-scene",
                start: "top 90%",
                end: "top 40%",
                scrub: 0.5,
              },
            },
          );
          gsap.fromTo(
            ".ps-final-track",
            { xPercent: 12 },
            {
              xPercent: 0,
              ease: "none",
              scrollTrigger: {
                trigger: ".ps-final",
                start: "top bottom",
                end: "top 45%",
                scrub: 0.7,
              },
            },
          );
        }, page);
        layoutObserver = new ResizeObserver(() => {
          cancelAnimationFrame(refreshFrame);
          refreshFrame = requestAnimationFrame(() => ScrollTrigger.refresh());
        });
        layoutObserver.observe(page);
        refreshFrame = requestAnimationFrame(() => ScrollTrigger.refresh());
      })
      .catch(() => {
        if (!cancelled) setMotionUnavailable(true);
      });
    return () => {
      cancelled = true;
      cancelAnimationFrame(refreshFrame);
      layoutObserver?.disconnect();
      context?.revert();
      introActions.inert = false;
      scrollCue.inert = false;
      window.removeEventListener("scroll", updateHeader);
      window.removeEventListener("resize", updateHeader);
    };
  }, [motionConfigured, reduced, shortViewport]);

  useEffect(() => {
    const position = motionPositionRef.current;
    if (!position) return;
    motionPositionRef.current = null;
    const frame = requestAnimationFrame(() => {
      if (!position.anchor.isConnected) return;
      window.scrollBy({
        top: position.anchor.getBoundingClientRect().top - position.top,
        behavior: "instant",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [reduced]);

  function toggleMotion() {
    const page = pageRef.current;
    const hero = page.querySelector(".hm-journey");
    const onIntro = hero.getBoundingClientRect().bottom > window.innerHeight * 0.55;
    const anchor = !onIntro && [
      ...page.querySelectorAll(".ps-product, .ps-team, .ps-final, .nxt5-footer"),
    ].find((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.bottom > 110 && bounds.top < window.innerHeight;
    });
    motionPositionRef.current = anchor
      ? { anchor, top: anchor.getBoundingClientRect().top }
      : { anchor: hero, top: 0 };
    setPaused((value) => !value);
  }

  function jumpToTools(event) {
    event.preventDefault();
    const tools = document.getElementById("outils");
    tools.focus({ preventScroll: true });
    tools.scrollIntoView({
      behavior: reduced ? "instant" : "smooth",
      block: "start",
    });
  }

  return (
    <div
      ref={pageRef}
      className={`hm-page${reduced ? " hm-reduced" : ""}${shortViewport ? " hm-short" : ""}`}
    >
      <a className="hm-skip" href="#outils" onClick={jumpToTools}>
        {t("Passer l’introduction")}
      </a>
      <header className="hm-header" aria-label="NXT5">
        <a
          href="#accueil"
          className="hm-header-brand"
          aria-label={t("NXT5 — retour à l’accueil")}
        >
          <Nxt5Wordmark loading="eager" sizes="(max-width: 700px) 64px, 96px" />
        </a>
        <nav aria-label={t("Navigation principale")}>
          <a href="#outils" onClick={jumpToTools} className="hm-nav-features">
            {t("Fonctionnalités")}
          </a>
          <PublicTextLink href="/connexion" navigate={navigate}>{t("Connexion")}</PublicTextLink>
          <PublicTextLink href="/demo" navigate={navigate} className="hm-demo-link">
            {t("Essayer la démo")} <ArrowUpRight aria-hidden="true" size={17} />
          </PublicTextLink>
          <LanguageSwitcher />
        </nav>
      </header>
      <main>
        <section id="accueil" className="hm-journey" aria-labelledby="home-title" tabIndex={-1}>
          <div className="hm-sticky">
            <div className="hm-waterline" aria-hidden="true" />
            <LueurDouceScene animate={motionConfigured && !reduced} />
            <div className="hm-cinematic-shade" aria-hidden="true" />
            <div className="hm-intro">
              <div>
                <h1 id="home-title">
                  {t("Comprends tes parties.")}
                  {" "}<strong className="hm-title-action">{t("Prépare la suite.")}</strong>
                </h1>
                <p className="hm-audience">{t("Pour les équipes League of Legends.")}</p>
              </div>
              <div className="hm-intro-actions">
                <PublicTextLink className="hm-primary" href="/creer-un-compte" navigate={navigate}>
                  {t("Créer mon espace")} <ArrowUpRight aria-hidden="true" />
                </PublicTextLink>
              </div>
            </div>
            <div className="hm-hero-controls">
              <a
                href="#outils"
                className="hm-scroll-cue"
                aria-label={t("Découvrir NXT5")}
                onClick={jumpToTools}
              >
                <ArrowDown aria-hidden="true" size={23} />
                <span>{t("Découvre la suite")}</span>
              </a>
              <Button
                className="hm-motion-toggle"
                variant="ghost"
                aria-pressed={paused}
                onClick={toggleMotion}
                disabled={systemReduced || economy || motionUnavailable}
                icon={reduced ? Play : Pause}
              >
                <span className="hm-motion-label">{systemReduced || economy || motionUnavailable
                  ? t("Mouvement réduit")
                  : paused
                    ? t("Activer les animations")
                    : t("Réduire les animations")}</span>
              </Button>
            </div>
            <div className="hm-manifesto" aria-hidden={!reduced}>
              <p>
                <span className="hm-manifesto-row">
                  <span className="hm-manifesto-line">{t("Joue.")}</span>
                </span>
                <span className="hm-manifesto-row">
                  <span className="hm-manifesto-line">{t("Analyse.")}</span>
                </span>
                <span className="hm-manifesto-row">
                  <span className="hm-manifesto-line hm-manifesto-last">
                    {t("Recommence.")}
                  </span>
                </span>
              </p>
              <div className="hm-manifesto-note">
                {t("Chaque partie laisse des questions.")}
                <br />
                {t("Construisez les réponses ensemble.")}
              </div>
            </div>
          </div>
        </section>

        <ProductStory reduced={reduced || shortViewport} motionEnabled={!reduced} navigate={navigate} />
      </main>
      <LegalLinks navigate={navigate} showDebriefGuide={false} />
    </div>
  );
}
