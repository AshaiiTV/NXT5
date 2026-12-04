import * as THREE from "three";
import { getGlassPose, GLASS_QUALITY, GLASS_VIEW, glassDamping, glassPixelRatio } from "../../components/brand/glass-motion.js";

const rest = getGlassPose({ reduced: true });
const ART = "/assets/brand/prisme/";

// The photograph already contains the bevels, glass and reflected light. Keep
// its XY coordinates at rest. Its luminance provides shallow relief on tilt.
const vertexShader = `
  uniform sampler2D photograph;
  varying vec2 artworkUV;
  void main() {
    artworkUV = uv;
    vec4 sampleColor = texture2D(photograph, uv);
    float light = dot(sampleColor.rgb, vec3(.2126, .7152, .0722));
    vec3 point = position;
    point.z += sampleColor.a * (.08 + .30 * sqrt(light));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.);
  }
`;

const fragmentShader = `
  uniform sampler2D photograph;
  uniform float time;
  varying vec2 artworkUV;
  void main() {
    vec4 color = texture2D(photograph, artworkUV);
    if (color.a < .001) discard;
    float glow = smoothstep(.35, .90, max(color.r, max(color.g, color.b)));
    float sweep = sin(time * .72 + 5. * artworkUV.x) - sin(5. * artworkUV.x);
    color.rgb *= 1. + .035 * sweep * glow;
    gl_FragColor = color;
    #include <colorspace_fragment>
  }
`;

export function createWordmarkScene({ canvas, photographUrl, signal, onReady, onError, variant = "wordmark",
  maxPixels = GLASS_QUALITY.maxPixels, warmupFrames = 0 }) {
  const five = variant === "five";
  const artWidth = five ? 6.35 : 16;
  const artHeight = five ? artWidth / GLASS_VIEW.aspect : 6;
  const model = new THREE.Group();
  const scene = new THREE.Scene();
  scene.add(model);
  const camera = new THREE.OrthographicCamera(-artWidth / 2, artWidth / 2, artHeight / 2, -artHeight / 2, .1, 80);
  camera.position.z = 24;
  const lightTime = { value: 0 };
  let renderer, observer, intersection, motion, image, photograph;
  let maxDimension = 4096;
  let frame = 0, previousTime = 0, elapsed = 0;
  let active = false, visible = true, disposed = false, ready = false, contextLost = false;
  let warmup = warmupFrames, targetProgress = 0, progress = 0;
  let targetX = 0, targetY = 0, pointerX = 0, pointerY = 0;

  function stop() {
    cancelAnimationFrame(frame);
    frame = previousTime = 0;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    observer?.disconnect();
    intersection?.disconnect();
    signal?.removeEventListener("abort", dispose);
    canvas.removeEventListener("webglcontextlost", lost);
    canvas.removeEventListener("webglcontextrestored", restored);
    document.removeEventListener("visibilitychange", visibilityChange);
    motion?.removeEventListener("change", motionChange);
    window.removeEventListener("resize", resize);
    if (image) image.onload = image.onerror = null;
    model.traverse(object => {
      object.geometry?.dispose();
      if (object.material) {
        for (const material of [].concat(object.material)) material.dispose();
      }
    });
    photograph?.dispose();
    renderer?.resetState();
    renderer?.dispose();
  }
  function fail(error) {
    dispose();
    onError?.(error);
  }
  function lost(event) {
    event.preventDefault();
    if (contextLost) return;
    contextLost = true;
    stop();
    onError?.(new Error("WebGL context lost"));
  }
  function restored() {
    contextLost = false;
    ready = false;
    warmup = warmupFrames;
    resize();
  }
  function schedule() {
    if (photograph && !disposed && !contextLost && active && visible && !document.hidden && !frame) frame = requestAnimationFrame(paint);
  }
  function visibilityChange() {
    if (document.hidden) stop();
    else schedule();
  }
  function motionChange() {
    if (motion.matches) {
      elapsed = progress = pointerX = pointerY = 0;
      stop();
    }
    schedule();
  }
  function paint(time) {
    frame = 0;
    const delta = previousTime ? Math.min(.08, (time - previousTime) / 1000) : 0;
    const reduced = motion?.matches;
    if (!reduced && ready) elapsed += delta;
    previousTime = time;
    const ease = reduced ? 0 : glassDamping(delta);
    pointerX += (targetX - pointerX) * ease;
    pointerY += (targetY - pointerY) * ease;
    progress += (targetProgress - progress) * ease;
    const pose = getGlassPose({ elapsed: elapsed * 1000, progress, pointerX, pointerY, reduced });
    model.rotation.set(
      pose.rotation[0] - rest.rotation[0],
      pose.rotation[1] - rest.rotation[1],
      pose.rotation[2] - rest.rotation[2],
    );
    model.position.set(...pose.position);
    lightTime.value = elapsed;
    try {
      renderer.render(scene, camera);
      if (warmup > 0) warmup--;
      else if (!ready) { ready = true; onReady?.(); }
    } catch (error) { fail(error); }
    if (!ready || !reduced) schedule();
  }
  function resize() {
    if (!renderer || disposed) return;
    const bounds = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(bounds.width));
    const height = Math.max(1, Math.round(bounds.height));
    const aspect = width / height;
    const viewWidth = Math.max(artWidth, artHeight * aspect);
    camera.left = -viewWidth / 2;
    camera.right = viewWidth / 2;
    camera.top = viewWidth / aspect / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(glassPixelRatio({ width, height, devicePixelRatio: window.devicePixelRatio, maxDimension,
      maxPixels: Math.min(maxPixels, 32000000) }));
    renderer.setSize(width, height, false);
    schedule();
  }
  const controller = {
    dispose,
    resize,
    setProgress(value) {
      if (Number.isFinite(value)) {
        targetProgress = THREE.MathUtils.clamp(value, 0, 1);
        schedule();
      }
    },
    setPointer(x, y) {
      targetX = Number.isFinite(x) ? THREE.MathUtils.clamp(x, -1, 1) : 0;
      targetY = Number.isFinite(y) ? THREE.MathUtils.clamp(y, -1, 1) : 0;
      schedule();
    },
    setActive(value) {
      active = Boolean(value);
      if (active) schedule();
      else stop();
    },
  };
  if (signal?.aborted) {
    disposed = true;
    return controller;
  }
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    maxDimension = renderer.capabilities.maxTextureSize;
    const gl = renderer.getContext();
    maxDimension = Math.min(maxDimension, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    image = new Image();
    image.onload = () => {
      if (disposed) return;
      photograph = new THREE.Texture(image);
      photograph.colorSpace = THREE.SRGBColorSpace;
      photograph.needsUpdate = true;
      const material = new THREE.ShaderMaterial({
        uniforms: { photograph: { value: photograph }, time: lightTime },
        vertexShader, fragmentShader, transparent: true, depthWrite: false,
      });
      const relief = new THREE.PlaneGeometry(artWidth, artHeight, 80, 48);
      model.add(new THREE.Mesh(relief, material));
      schedule();
    };
    image.onerror = () => { if (!disposed) fail(new Error("Brand photograph unavailable")); };
    image.src = photographUrl || ART + (five ? "lueur-douce-cinq-lisere-fin-1458.webp" : "nxt5-lueur-douce-1280.webp");
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    document.addEventListener("visibilitychange", visibilityChange);
    motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    motion?.addEventListener("change", motionChange);
    signal?.addEventListener("abort", dispose, { once: true });
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(resize);
      observer.observe(canvas);
    }
    window.addEventListener("resize", resize);
    if (typeof IntersectionObserver !== "undefined") {
      intersection = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) schedule(); else stop();
      });
      intersection.observe(canvas);
    }
    resize();
  } catch (error) { fail(error); }
  return controller;
}
