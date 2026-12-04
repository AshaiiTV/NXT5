/**
 * Standalone sculptures start automatically, including the direct rendering
 * workbench. Keep Three and the photographic model off the SSR path.
 */
export async function createGlassScene({ canvas, photographUrl, onReady, onError, signal } = {}) {
  const idle = { setProgress() {}, setPointer() {}, setTilt() {}, setActive() {}, resize() {}, dispose() {} };
  if (!canvas || typeof window === "undefined" || signal?.aborted) return idle;
  let cancelImport;
  try {
    const loading = import("./wordmark-scene.js");
    const engine = signal ? await Promise.race([loading, new Promise(resolve => {
      cancelImport = () => resolve(null);
      signal.addEventListener("abort", cancelImport, { once: true });
    })]) : await loading;
    if (!engine || signal?.aborted) return idle;
    const scene = engine.createWordmarkScene({ canvas, photographUrl, onReady, onError, signal, variant: "five", warmupFrames: 3 });
    scene.setActive(true);
    return scene;
  } catch (error) {
    if (!signal?.aborted) onError?.(error);
    return idle;
  } finally {
    if (cancelImport) signal.removeEventListener("abort", cancelImport);
  }
}
