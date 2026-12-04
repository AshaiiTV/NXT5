import React, { useEffect, useRef, useState } from "react";
import { storedPerformanceMode } from "../../app/performance.js";
import { engineConstrained, subscribeEngineConstraints } from "./glass-engine-gate.js";
import "./averse-backdrop.css";

/** The server paints the rain and photographed water before motion is enabled. */
export default function AverseBackdrop({ horizon = false, motionEnabled = true }) {
  const ref = useRef(null);
  const [flowing, setFlowing] = useState(false);

  useEffect(() => {
    const scene = ref.current;
    if (!scene || typeof document === "undefined") return;
    let visible = typeof IntersectionObserver === "undefined";
    const update = () => setFlowing(visible && !document.hidden && !engineConstrained() && storedPerformanceMode() !== "low");
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer?.observe(scene);
    const preferences = new MutationObserver(update);
    preferences.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const unsubscribe = subscribeEngineConstraints(update);
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      observer?.disconnect();
      preferences.disconnect();
      unsubscribe();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return <div className="nxt5-averse-scene" ref={ref} data-horizon={horizon || undefined} data-flowing={motionEnabled && flowing} aria-hidden="true">
    <div className="nxt5-averse-rain" />
  </div>;
}
