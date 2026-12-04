import React, { useEffect, useRef, useState } from "react";
import { attachGlassDrag } from "./glass-drag.js";
import { subscribeGlassPointer } from "./glass-pointer.js";
import { afterLoadAndIdle, engineConstrained, subscribeEngineConstraints } from "./glass-engine-gate.js";
import "./glass-scene.css";

const FIVE = {
  load: () => import("../../pages/home/glass-scene.js").then(module => module.createGlassScene),
  poster: "/assets/brand/prisme/lueur-douce-cinq-lisere-fin-729.webp",
  srcSet: "/assets/brand/prisme/lueur-douce-cinq-lisere-fin-729.webp 729w, /assets/brand/prisme/lueur-douce-cinq-lisere-fin-1458.webp 1458w, /assets/brand/prisme/lueur-douce-cinq-lisere-fin-2187.webp 2187w",
  sizes: "(max-width: 760px) 90vw, (max-width: 1600px) 50vw, 900px",
  width: 729,
  height: 665,
};

const SIGNATURE = {
  load: () => import("../../pages/home/wordmark-scene.js").then(module => module.createWordmarkScene),
  poster: "/assets/brand/prisme/nxt5-lueur-douce-640.webp",
  srcSet: "/assets/brand/prisme/nxt5-lueur-douce-640.webp 640w, /assets/brand/prisme/nxt5-lueur-douce-1280.webp 1280w",
  sizes: "(max-width: 700px) 96vw, (max-width: 1050px) and (orientation: portrait) min(96vw, 840px), (max-width: 1720px) 54vw, 960px",
  width: 960,
  height: 360,
};

// Start a scene shortly before it scrolls into view so its first frame is ready on arrival.
const NEAR_VIEWPORT = "200px 0px";

/**
 * The photographic wordmark and 5 share one rendering lifecycle.
 * The poster is painted first (LCP); three.js only loads after `load` and idle time,
 * near the viewport, and never with reduced motion, data saving, a slow network or little memory.
 */
export default function GlassScene({ className = "", posterClassName = "", canvasClassName = "", motionEnabled = true, priority = false, variant = "five" }) {
  const model = variant === "wordmark" ? SIGNATURE : FIVE;
  const sceneRef = useRef(null);
  const posterRef = useRef(null);
  const canvasRef = useRef(null);
  const gripRef = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const element = sceneRef.current;
    const canvas = canvasRef.current;
    if (!element || !canvas || typeof window === "undefined" || typeof window.matchMedia !== "function") return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let disposed = false;
    let failed = false;
    let visible = typeof IntersectionObserver === "undefined";
    let controller = null;
    let attempt = null;
    let currentRequest = null;
    let pointer = [0, 0];
    let tilt = [0, 0];
    setReady(false);

    const savedLow = () => {
      try { return window.localStorage?.getItem("nxt5-performance-mode") === "low"; }
      catch { return false; }
    };
    let performanceLow = savedLow();
    const permitted = () => !disposed && motionEnabled && !reduced.matches &&
      !performanceLow && !document.documentElement.classList.contains("nxt5-low-gpu");
    const inView = () => permitted() && visible && !document.hidden;
    const active = () => inView() && !failed;
    const poster = posterRef.current;
    const drag = gripRef.current && attachGlassDrag(gripRef.current, (x, y) => {
      tilt = [x, y];
      controller?.setTilt(x, y);
      // A deliberate drag also works before the first frame, or after a context loss.
      if (x || y) poster.style.transform = `perspective(900px) rotateX(${-y * 18}deg) rotateY(${x * 35}deg)`;
      else poster.style.removeProperty("transform");
    });
    const cancelAttempt = () => attempt?.abort.abort();

    const update = () => {
      if (disposed) return;
      performanceLow = savedLow();
      drag?.setEnabled(inView() && !engineConstrained());
      if (!permitted() || failed) {
        currentRequest?.abort.abort();
        controller?.dispose();
        controller = null;
        setReady(false);
        return;
      }
      if (!active()) {
        cancelAttempt();
        pointer = [0, 0];
        controller?.setPointer(0, 0);
        controller?.setActive(false);
        return;
      }
      if (controller) {
        controller.setActive(true);
        return;
      }
      if (attempt) return;
      // Constrained devices keep the poster alone; a running scene is not torn down.
      if (engineConstrained()) return;

      // Complete cancellation before letting another setup own this canvas.
      const request = { abort: new AbortController() };
      attempt = request;
      currentRequest = request;
      const isCurrent = () => !request.abort.signal.aborted && active();
      const fallback = () => {
        // A context loss also needs a visible fallback when reported offscreen.
        if (disposed || currentRequest !== request || request.abort.signal.aborted) return;
        failed = true;
        request.abort.abort();
        setReady(false);
        controller?.dispose();
        controller = null;
      };

      afterLoadAndIdle(request.abort.signal)
        .then(() => (isCurrent() ? model.load() : null))
        .then(async createScene => {
          if (!createScene || !isCurrent()) return;
          const scene = await createScene({
            canvas,
            photographUrl: posterRef.current?.currentSrc || model.poster,
            signal: request.abort.signal,
            onReady: () => { if (isCurrent()) setReady(true); },
            onError: fallback,
          });
          if (!isCurrent()) {
            scene.dispose();
            return;
          }
          controller = scene;
          if (pointer[0] || pointer[1]) controller.setPointer(...pointer);
          if (tilt[0] || tilt[1]) controller.setTilt(...tilt);
          controller.setActive(true);
        })
        .catch(fallback)
        .finally(() => {
          attempt = null;
          if (!disposed) update();
        });
    };

    const setPointer = (x, y) => {
      if (!active()) return;
      pointer = [x, y];
      controller?.setPointer(x, y);
    };
    const unsubscribePointer = subscribeGlassPointer(setPointer);

    // The decorative wordmark follows a finger locally. Native vertical scrolling
    // and pinch zoom still take precedence and cancel the gesture.
    const touchPosition = event => {
      if (event.pointerType !== "touch" || !event.isPrimary) return;
      const { left, top, width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      const normalize = value => Math.max(-1, Math.min(1, value * 2 - 1));
      setPointer(normalize((event.clientX - left) / width), normalize((event.clientY - top) / height));
    };
    const releaseTouch = event => {
      if (event.pointerType === "touch") setPointer(0, 0);
    };
    if (model === SIGNATURE) {
      element.addEventListener("pointerdown", touchPosition, { passive: true });
      element.addEventListener("pointermove", touchPosition, { passive: true });
      element.addEventListener("pointerup", releaseTouch);
      element.addEventListener("pointercancel", releaseTouch);
    }
    const preferences = new MutationObserver(update);
    preferences.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const unsubscribeConstraints = subscribeEngineConstraints(update);
    const intersection = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    }, { rootMargin: NEAR_VIEWPORT });
    intersection?.observe(element);
    reduced.addEventListener("change", update);
    window.addEventListener("storage", update);
    document.addEventListener("visibilitychange", update);
    update();

    return () => {
      disposed = true;
      currentRequest?.abort.abort();
      drag?.dispose();
      unsubscribePointer();
      if (model === SIGNATURE) {
        element.removeEventListener("pointerdown", touchPosition);
        element.removeEventListener("pointermove", touchPosition);
        element.removeEventListener("pointerup", releaseTouch);
        element.removeEventListener("pointercancel", releaseTouch);
      }
      unsubscribeConstraints();
      preferences.disconnect();
      intersection?.disconnect();
      reduced.removeEventListener("change", update);
      window.removeEventListener("storage", update);
      document.removeEventListener("visibilitychange", update);
      controller?.dispose();
    };
  }, [model, motionEnabled]);

  return (
    <div ref={sceneRef} className={`nxt5-glass-scene ${className}${ready ? " is-ready" : ""}`} aria-hidden="true">
      <img ref={posterRef} className={`nxt5-glass-poster ${posterClassName}`} src={model.poster}
        srcSet={model.srcSet} sizes={model.sizes}
        width={model.width} height={model.height} alt="" decoding="async" draggable="false"
        fetchPriority={priority ? "high" : undefined} loading={priority ? "eager" : undefined} />
      <canvas ref={canvasRef} className={`nxt5-glass-canvas ${canvasClassName}`} width={model.width} height={model.height} />
      {model === FIVE && (
        <span className="nxt5-glass-grip-frame">
          <span ref={gripRef} className="nxt5-glass-grip" hidden />
        </span>
      )}
    </div>
  );
}
