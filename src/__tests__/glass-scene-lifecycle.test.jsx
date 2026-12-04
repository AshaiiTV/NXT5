import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GlassScene from "../components/brand/GlassScene.jsx";
import { createGlassScene } from "../pages/home/glass-scene.js";

const engine = vi.hoisted(() => ({ createGlassScene: vi.fn(), createWordmarkScene: vi.fn(), imports: 0 }));
vi.mock("../pages/home/wordmark-scene.js", () => ({ createWordmarkScene: engine.createWordmarkScene }));
vi.mock("../pages/home/glass-scene.js", () => {
  engine.imports += 1;
  return { createGlassScene: engine.createGlassScene };
});
let renderer, reduced, lowGpu, savedMode, preferences, intersections, grips, posters, footer;

function eventTarget() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener: vi.fn((type, callback) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(callback);
    }),
    removeEventListener: vi.fn((type, callback) => {
      const callbacks = listeners.get(type);
      callbacks?.delete(callback);
      if (!callbacks?.size) listeners.delete(type);
    }),
    dispatch(type, event = {}) { listeners.get(type)?.forEach(callback => callback({ type, ...event })); },
  };
}
const controller = () => ({ dispose: vi.fn(), setPointer: vi.fn(), setTilt: vi.fn(), setActive: vi.fn() });
function createNodeMock({ type, props }) {
  const node = eventTarget();
  if (props.className === "nxt5-glass-grip") {
    let captured = null;
    Object.assign(node, {
      closest: () => footer,
      getBoundingClientRect: () => ({ width: 160, height: 120 }),
      setPointerCapture: id => { captured = id; },
      hasPointerCapture: id => captured === id,
      releasePointerCapture: () => { captured = null; },
      setAttribute: vi.fn(), removeAttribute: vi.fn(),
    });
    grips.push(node);
  }
  if (type === "img") {
    node.style = { removeProperty(name) { delete this[name]; } };
    posters.push(node);
  }
  return node;
}
function pointer(type, x, y, extras = {}) {
  grips[0].dispatch(type, { button: 0, isPrimary: true, pointerId: 1, pointerType: "mouse", clientX: x, clientY: y, ...extras });
}
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
beforeEach(() => {
  reduced = { ...eventTarget(), matches: false };
  lowGpu = false;
  savedMode = "full";
  preferences = [];
  intersections = [];
  grips = [];
  posters = [];
  footer = null;
  vi.stubGlobal("window", { ...eventTarget(), innerWidth: 1200, innerHeight: 800,
    matchMedia: () => reduced, localStorage: { getItem: () => savedMode },
    requestIdleCallback: callback => { callback(); return 1; }, cancelIdleCallback: vi.fn() });
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("document", { ...eventTarget(), hidden: false, readyState: "complete",
    documentElement: { classList: { contains: () => lowGpu } } });
  vi.stubGlobal("MutationObserver", class {
    constructor(callback) { this.update = callback; preferences.push(this); }
    observe = vi.fn();
    disconnect = vi.fn();
  });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback, options) { this.options = options; this.update = visible => callback([{ isIntersecting: visible }]); intersections.push(this); }
    observe = vi.fn();
    disconnect = vi.fn();
  });
  engine.createWordmarkScene.mockReset().mockResolvedValue(controller());
  createGlassScene.mockReset();
  createGlassScene.mockResolvedValue(controller());
});
afterEach(() => {
  if (renderer) act(() => renderer.unmount());
  renderer = undefined;
  vi.unstubAllGlobals();
});
const settle = async () => { await act(async () => { await vi.dynamicImportSettled(); }); };
async function mount(props = {}, { visible = true, count = 1, Scene = GlassScene } = {}) {
  await act(async () => {
    renderer = TestRenderer.create(<>{Array.from({ length: count }, (_, i) => <Scene key={i} {...props} />)}</>, {
      createNodeMock,
    });
  });
  act(() => intersections.forEach(observer => observer.update(visible)));
  await settle();
}
const isReady = () => renderer.root.findAllByType("div")[0].props.className.includes("is-ready");

describe("shared glass scene lifecycle", () => {
  it.each(["reduced motion", "performance", "saved performance", "paused"])("keeps the poster without starting WebGL in %s mode", async mode => {
    if (mode === "reduced motion") reduced.matches = true;
    if (mode === "performance") lowGpu = true;
    if (mode === "saved performance") savedMode = "low";
    await mount({ motionEnabled: mode !== "paused" });
    expect(createGlassScene).not.toHaveBeenCalled();
    expect(isReady()).toBe(false);
    expect(renderer.root.findByType("img").props.src).toBe("/assets/brand/prisme/lueur-douce-cinq-lisere-fin-729.webp");
  });

  it("draws the complete hero wordmark only after its first frame and restores its poster on failure", async () => {
    await mount({ variant: "wordmark" });
    expect(engine.createWordmarkScene).toHaveBeenCalledOnce();
    expect(createGlassScene).not.toHaveBeenCalled();
    const poster = renderer.root.findByType("img");
    expect(poster.props.src).toBe("/assets/brand/prisme/nxt5-lueur-douce-640.webp");
    expect(isReady()).toBe(false);
    const { onReady, onError } = engine.createWordmarkScene.mock.calls[0][0];
    act(onReady);
    expect(isReady()).toBe(true);
    act(onError);
    expect(isReady()).toBe(false);
  });

  it("carries an anchored drag from the poster to the renderer, and releases on lost focus", async () => {
    const pending = deferred(), scene = controller();
    createGlassScene.mockReturnValueOnce(pending.promise);
    await mount();
    pointer("pointerdown", 108, 110);
    pointer("pointermove", 148, 95);
    expect(posters[0].style.transform).toContain("rotateX(4.5deg) rotateY(17.5deg)");
    await act(async () => pending.resolve(scene));
    expect(scene.setTilt).toHaveBeenLastCalledWith(0.5, -0.25);
    pointer("pointermove", 400, 400);
    expect(scene.setTilt).toHaveBeenLastCalledWith(1, 1);
    window.dispatch("blur");
    expect(scene.setTilt).toHaveBeenLastCalledWith(0, 0);
    expect(posters[0].style.transform).toBeUndefined();
    expect(grips[0].hasPointerCapture(1)).toBe(false);
  });

  it("keeps touch drags horizontal, yields to vertical swipes and pinch, and honours live preferences", async () => {
    const scene = controller();
    createGlassScene.mockResolvedValueOnce(scene);
    await mount();
    const touch = { pointerType: "touch" };
    pointer("pointerdown", 50, 50, touch);
    pointer("pointermove", 52, 69, touch);
    pointer("pointermove", 110, 82, touch);
    expect(scene.setTilt).not.toHaveBeenCalled();
    pointer("pointerdown", 50, 50, touch);
    pointer("pointermove", 110, 65, touch);
    expect(scene.setTilt).toHaveBeenLastCalledWith(0.75, 0);
    pointer("pointerdown", 90, 80, { ...touch, isPrimary: false, pointerId: 2 });
    expect(scene.setTilt).toHaveBeenLastCalledWith(0, 0);
    pointer("pointerdown", 50, 50, touch);
    pointer("pointermove", 90, 61, touch);
    pointer("pointercancel", 90, 61, touch);
    expect(scene.setTilt).toHaveBeenLastCalledWith(0, 0);
    pointer("pointerdown", 50, 50, touch);
    pointer("pointermove", 90, 61, touch);
    act(() => { reduced.matches = true; reduced.dispatch("change"); });
    expect(scene.setTilt).toHaveBeenLastCalledWith(0, 0);
    expect(grips[0].hidden).toBe(true);
    expect(posters[0].style.transform).toBeUndefined();
  });

  it("retains direct poster manipulation after WebGL fails and yields to data saving", async () => {
    const connection = { ...eventTarget(), saveData: false };
    vi.stubGlobal("navigator", { connection });
    createGlassScene.mockRejectedValueOnce(new Error("no WebGL"));
    await mount();
    pointer("pointerdown", 24, 60);
    pointer("pointermove", 64, 72);
    expect(posters[0].style.transform).toContain("rotateY(17.5deg)");
    act(() => { connection.saveData = true; connection.dispatch("change"); });
    expect(grips[0].hidden).toBe(true);
    expect(posters[0].style.transform).toBeUndefined();
  });

  it("preserves a normal click on the footer link and suppresses navigation after a completed drag", async () => {
    footer = eventTarget();
    await mount();
    const preventDefault = vi.fn(), stopPropagation = vi.fn();
    const fireClick = detail => footer.dispatch("click", { detail, preventDefault, stopPropagation });
    pointer("pointerdown", 45, 56);
    pointer("pointermove", 47, 58);
    pointer("pointerup", 47, 58);
    fireClick(1);
    expect(preventDefault).not.toHaveBeenCalled();
    pointer("pointerdown", 45, 56);
    pointer("pointermove", 100, 56);
    pointer("pointerup", 100, 56);
    pointer("lostpointercapture", 100, 56);
    fireClick(0); // Keyboard activation remains available.
    expect(preventDefault).not.toHaveBeenCalled();
    fireClick(1);
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(stopPropagation).toHaveBeenCalledOnce();
    footer.dispatch("pointerdown");
    fireClick(1);
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it("uses the same engine on mobile, with a static fallback until its first frame", async () => {
    window.innerWidth = 320;
    await mount();
    expect(createGlassScene).toHaveBeenCalledOnce();
    expect(isReady()).toBe(false);
    act(() => createGlassScene.mock.calls[0][0].onReady());
    expect(isReady()).toBe(true);
  });

  it("shares one viewport pointer subscription, ignores touch and resets on exit/blur/resize", async () => {
    const first = controller(), second = controller();
    createGlassScene.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    await mount({}, { count: 2 });
    expect(renderer.root.findAllByType("div")).toHaveLength(2);
    expect(intersections).toHaveLength(2);
    await act(async () => {
      await vi.waitFor(() => expect(createGlassScene).toHaveBeenCalledTimes(2));
    });
    expect(first.setActive).toHaveBeenCalledWith(true);
    expect(second.setActive).toHaveBeenCalledWith(true);
    expect(window.listeners.get("pointermove").size).toBe(1);
    window.dispatch("pointermove", { clientX: 1200, clientY: 0, pointerType: "mouse" });
    for (const scene of [first, second]) expect(scene.setPointer).toHaveBeenLastCalledWith(1, -1);
    window.dispatch("pointermove", { clientX: 0, clientY: 800, pointerType: "touch" });
    expect(first.setPointer).toHaveBeenCalledTimes(1);
    window.dispatch("pointermove", { clientX: -100, clientY: 900, pointerType: "mouse" });
    expect(first.setPointer).toHaveBeenLastCalledWith(-1, 1);
    window.dispatch("pointerout", { relatedTarget: {} });
    expect(first.setPointer).toHaveBeenLastCalledWith(-1, 1);
    for (const event of ["pointerout", "pointercancel", "blur", "resize"]) {
      window.dispatch(event);
      expect(first.setPointer).toHaveBeenLastCalledWith(0, 0);
    }
    act(() => renderer.unmount()); renderer = undefined;
    expect(first.dispose).toHaveBeenCalledOnce();
    expect(second.dispose).toHaveBeenCalledOnce();
    expect(window.listeners.size).toBe(0);
    expect(document.listeners.size).toBe(0);
    expect(reduced.listeners.size).toBe(0);
    for (const observer of [...preferences, ...intersections]) expect(observer.disconnect).toHaveBeenCalledOnce();
  });

  it("starts only in view, pauses outside it or a hidden tab, then resumes the same scene", async () => {
    const scene = controller(); createGlassScene.mockResolvedValue(scene);
    await mount({}, { visible: false });
    expect(createGlassScene).not.toHaveBeenCalled();
    act(() => intersections[0].update(true)); await settle();
    expect(scene.setActive).toHaveBeenLastCalledWith(true);
    act(() => intersections[0].update(false));
    expect(scene.setActive).toHaveBeenLastCalledWith(false);
    expect(scene.setPointer).toHaveBeenLastCalledWith(0, 0);
    window.dispatch("pointermove", { clientX: 0, clientY: 0 });
    expect(scene.setPointer).toHaveBeenLastCalledWith(0, 0);
    act(() => { document.hidden = true; intersections[0].update(true); });
    expect(scene.setActive).toHaveBeenLastCalledWith(false);
    act(() => { document.hidden = false; document.dispatch("visibilitychange"); });
    expect(scene.setActive).toHaveBeenLastCalledWith(true);
    expect(createGlassScene).toHaveBeenCalledOnce();
    expect(scene.dispose).not.toHaveBeenCalled();
  });

  it("finishes and disposes a cancelled setup before starting another on the same canvas", async () => {
    const pending = deferred(), stale = controller(), current = controller();
    createGlassScene.mockReturnValueOnce(pending.promise).mockResolvedValue(current);
    await mount();
    const staleCallbacks = createGlassScene.mock.calls[0][0];
    act(() => {
      reduced.matches = true; reduced.dispatch("change");
      reduced.matches = false; reduced.dispatch("change");
      staleCallbacks.onReady();
    });
    expect(staleCallbacks.signal.aborted).toBe(true);
    expect(isReady()).toBe(false);
    expect(createGlassScene).toHaveBeenCalledOnce();
    await act(async () => pending.resolve(stale)); await settle();
    expect(stale.dispose).toHaveBeenCalledOnce();
    expect(createGlassScene).toHaveBeenCalledTimes(2);
    act(() => createGlassScene.mock.calls[1][0].onReady());
    expect(isReady()).toBe(true);
    act(() => { lowGpu = true; preferences[0].update(); });
    expect(isReady()).toBe(false);
    expect(current.dispose).toHaveBeenCalledOnce();
  });

  it("applies saved performance changes through storage before the HTML class changes", async () => {
    const scene = controller(); createGlassScene.mockResolvedValue(scene);
    await mount();
    act(() => { savedMode = "low"; window.dispatch("storage"); });
    expect(scene.dispose).toHaveBeenCalledOnce();
    expect(isReady()).toBe(false);
  });

  it("returns to the poster after a rendering failure without repeatedly retrying WebGL", async () => {
    const scene = controller(); createGlassScene.mockResolvedValue(scene);
    await mount();
    const callbacks = createGlassScene.mock.calls[0][0];
    act(() => callbacks.onReady());
    act(() => callbacks.onError(new Error("WebGL context lost")));
    expect(isReady()).toBe(false);
    expect(scene.dispose).toHaveBeenCalledOnce();
    act(() => preferences[0].update());
    expect(createGlassScene).toHaveBeenCalledOnce();
  });

  it("reveals the fallback for a context loss while offscreen, before returning to view", async () => {
    const scene = controller(); createGlassScene.mockResolvedValue(scene);
    await mount();
    const callbacks = createGlassScene.mock.calls[0][0];
    act(() => callbacks.onReady());
    act(() => intersections[0].update(false));
    act(() => callbacks.onError(new Error("WebGL context lost in background")));
    expect(isReady()).toBe(false);
    expect(scene.dispose).toHaveBeenCalledOnce();
    act(() => intersections[0].update(true));
    expect(createGlassScene).toHaveBeenCalledOnce();
  });

  it("aborts a late setup after unmount and never attaches it to an abandoned scene", async () => {
    const pending = deferred(), scene = controller();
    createGlassScene.mockReturnValue(pending.promise);
    await mount();
    const { signal } = createGlassScene.mock.calls[0][0];
    act(() => renderer.unmount()); renderer = undefined;
    expect(signal.aborted).toBe(true);
    await act(async () => pending.resolve(scene));
    expect(scene.dispose).toHaveBeenCalledOnce();
    expect(window.listeners.size).toBe(0);
    expect(createGlassScene).toHaveBeenCalledOnce();
  });
});

describe("deferred three.js engine", () => {
  let FreshScene, idle;
  // A fresh module graph resets the shared idle gate and the cached engine import.
  beforeEach(async () => {
    vi.resetModules();
    engine.imports = 0;
    vi.doMock("../pages/home/glass-scene.js", () => {
      engine.imports += 1;
      return { createGlassScene: engine.createGlassScene };
    });
    idle = [];
    window.requestIdleCallback = vi.fn((callback, options) => idle.push({ callback, options }) && idle.length);
    ({ default: FreshScene } = await import("../components/brand/GlassScene.jsx"));
  });
  afterEach(() => vi.useRealTimers());
  const runIdle = async () => { await act(async () => { idle.splice(0).forEach(({ callback }) => callback()); }); await settle(); };

  it.each([
    ["reduced motion", () => { reduced.matches = true; }],
    ["data saving", () => vi.stubGlobal("navigator", { connection: { saveData: true } })],
    ["a slow-2g network", () => vi.stubGlobal("navigator", { connection: { effectiveType: "slow-2g" } })],
    ["a 2g network", () => vi.stubGlobal("navigator", { connection: { effectiveType: "2g" } })],
    ["a 3g network", () => vi.stubGlobal("navigator", { connection: { effectiveType: "3g" } })],
    ["2 GB of memory", () => vi.stubGlobal("navigator", { deviceMemory: 2 })],
  ])("never imports the engine with %s, keeping the poster alone", async (_mode, setup) => {
    setup();
    await mount({}, { Scene: FreshScene });
    await runIdle();
    expect(idle).toHaveLength(0);
    expect(engine.imports).toBe(0);
    expect(createGlassScene).not.toHaveBeenCalled();
    expect(isReady()).toBe(false);
    expect(renderer.root.findByType("img").props.src).toBe("/assets/brand/prisme/lueur-douce-cinq-lisere-fin-729.webp");
  });

  it("starts once the network stops being constrained", async () => {
    const connection = { ...eventTarget(), saveData: true };
    vi.stubGlobal("navigator", { connection, deviceMemory: 8 });
    await mount({}, { Scene: FreshScene });
    expect(engine.imports).toBe(0);
    act(() => { connection.saveData = false; connection.dispatch("change"); });
    await runIdle();
    expect(engine.imports).toBe(1);
    expect(createGlassScene).toHaveBeenCalledOnce();
    act(() => renderer.unmount()); renderer = undefined;
    expect(connection.listeners.size).toBe(0);
  });

  it("imports the engine only after the load event and an idle period", async () => {
    document.readyState = "loading";
    await mount({}, { Scene: FreshScene });
    expect(idle).toHaveLength(0);
    expect(engine.imports).toBe(0);
    act(() => window.dispatch("load"));
    expect(idle).toHaveLength(1);
    expect(idle[0].options.timeout).toBeGreaterThan(0);
    await settle();
    expect(engine.imports).toBe(0);
    expect(createGlassScene).not.toHaveBeenCalled();
    await runIdle();
    expect(engine.imports).toBe(1);
    expect(createGlassScene).toHaveBeenCalledOnce();
    expect(window.listeners.has("load")).toBe(false);
  });

  it("falls back to a timer when requestIdleCallback is unavailable", async () => {
    vi.useFakeTimers();
    delete window.requestIdleCallback;
    await mount({}, { Scene: FreshScene });
    await act(async () => { vi.advanceTimersByTime(1400); });
    expect(engine.imports).toBe(0);
    await act(async () => { vi.advanceTimersByTime(100); });
    vi.useRealTimers();
    await settle();
    await act(async () => { await vi.waitFor(() => expect(createGlassScene).toHaveBeenCalledOnce()); });
    expect(engine.imports).toBe(1);
  });

  it("waits for the scene to approach the viewport, then reuses the idle gate", async () => {
    await mount({}, { Scene: FreshScene, visible: false, count: 2 });
    expect(intersections.map(observer => observer.options.rootMargin)).toEqual(["200px 0px", "200px 0px"]);
    act(() => intersections[0].update(true));
    await runIdle();
    expect(createGlassScene).toHaveBeenCalledOnce();
    act(() => intersections[1].update(true));
    await settle();
    expect(idle).toHaveLength(0);
    expect(createGlassScene).toHaveBeenCalledTimes(2);
    expect(engine.imports).toBe(1);
  });

  it("cancels a pending idle wait on unmount without importing the engine", async () => {
    document.readyState = "loading";
    await mount({}, { Scene: FreshScene });
    act(() => window.dispatch("load"));
    expect(idle).toHaveLength(1);
    act(() => renderer.unmount()); renderer = undefined;
    expect(window.cancelIdleCallback).toHaveBeenCalledWith(1);
    expect(window.listeners.size).toBe(0);
    await settle();
    expect(engine.imports).toBe(0);
    expect(createGlassScene).not.toHaveBeenCalled();
  });

  it("gives the hero poster a high fetch priority and leaves other posters as they were", async () => {
    await act(async () => {
      renderer = TestRenderer.create(<><FreshScene variant="wordmark" priority /><FreshScene /></>, { createNodeMock });
    });
    const [hero, other] = renderer.root.findAllByType("img");
    expect(hero.props).toMatchObject({ fetchPriority: "high", loading: "eager", decoding: "async", width: 960, height: 360 });
    expect(other.props.fetchPriority).toBeUndefined();
    expect(other.props.loading).toBeUndefined();
  });
});
