import React, { useEffect, useRef, useState } from "react";
import { ResponsiveImage } from "../../components/brand/BrandAssets.jsx";

const MEDIA = "/assets/brand/prisme/lueur-douce";

export function LueurDoucePoster({ sizes, priority = false }) {
  return (
    <ResponsiveImage
      src={MEDIA + "-768.webp"}
      srcSet={MEDIA + "-768.webp 768w, " + MEDIA + "-1600.webp 1600w"}
      sizes={sizes}
      width={1600}
      height={900}
      alt=""
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className="block h-auto w-full"
    />
  );
}

function AverseFilm() {
  const videoRef = useRef(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    const compact = window.matchMedia("(max-width: 767px)");
    let inView = !window.IntersectionObserver;
    const update = () => {
      if (!inView || document.hidden) {
        video.pause();
        return;
      }
      const source = MEDIA + (compact.matches ? "-768.mp4" : "-1280.mp4");
      if (video.getAttribute("src") !== source) {
        setPlaying(false);
        video.src = source;
      }
      video.play().catch(() => {
        // Autoplay can be blocked by the browser. The photograph is already visible.
      });
    };
    const observer = window.IntersectionObserver && new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= 0.02;
      update();
    }, { threshold: 0.02 });
    observer?.observe(video);
    document.addEventListener("visibilitychange", update);
    compact.addEventListener("change", update);
    update();
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", update);
      compact.removeEventListener("change", update);
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, []);

  return (
    <video
      ref={videoRef}
      className={playing ? "is-playing" : undefined}
      muted loop playsInline disablePictureInPicture preload="none"
      onPlaying={() => setPlaying(true)}
      onError={() => setPlaying(false)}
    />
  );
}

export default function LueurDouceScene({ animate }) {
  return (
    <div className="hm-signature-stage" aria-hidden="true">
      <LueurDoucePoster sizes="(max-width: 700px) 100vw, (max-width: 1050px) and (orientation: portrait) 100vw, min(69vw, 1360px)" priority />
      {animate && <AverseFilm />}
    </div>
  );
}
