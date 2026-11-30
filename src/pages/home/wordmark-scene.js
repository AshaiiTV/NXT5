import * as THREE from "three";
import { SOUDE_CONTOUR, SOUDE_FIVE, SOUDE_FIVE_INNER } from "../../../tools/prisme/soude-geometry.mjs";
import { glassDamping, glassPixelRatio } from "../../components/brand/glass-motion.js";

// Coordinates come from the paths used to build the official 1600 × 600 SVG.
// Work in units of 100 artwork pixels, with the mark centred on the origin.
function readRings(path) {
  return path.match(/M[^Z]+/g).map(ring =>
    ring.slice(1).split("L").map(pair => {
      const [x, y] = pair.split(",").map(Number);
      return new THREE.Vector2((x - 800) / 100, (300 - y) / 100);
    })
  );
}

const vertexShader = `
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    vLocal = position;
    vNormal = normalize(normalMatrix * normal);
    vView = -mv.xyz;
    vColor = color;
    gl_Position = projectionMatrix * mv;
  }
`;

// A local studio probe gives the long glass surface parallax as the viewer
// moves. The soft boxes exist only in reflections. There is no environment
// capture, transmission render target, screen-space glow or external texture.
const surfaceShader = `
  uniform int surface;
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vColor;

  float strip(float distance, float width) {
    float u = distance / width;
    return exp(-u * u);
  }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 viewDir = normalize(vView);
    vec3 r = reflect(-viewDir, n);
    vec2 p = vLocal.xy;
    vec2 q = r.xy + vec2(p.x * .072, p.y * .13) * abs(r.z);
    float key = max(dot(n, normalize(vec3(-.5, .82, .9))), 0.);
    float edge = pow(1. - max(dot(n, viewDir), 0.), 2.);
    float card = strip(q.x - q.y * .38 + .34, .136);
    float narrow = strip(q.x - q.y * .42 + .19, .029);
    float cyanEdge = strip(q.x - q.y * .31 + .75, .045);
    float violet = strip(q.x + q.y * .56 - .30, .21);
    vec3 studio = vec3(.20, .38, .52) * card + vec3(.47, .65, .76) * narrow
      + vec3(.30, .21, .52) * violet + vec3(.24, .31, .48) * smoothstep(.38, .92, r.y);
    vec3 rgb;
    if (surface == 0) {
      // Smoked front glass: a quiet field for the continuous luminous rim.
      rgb = vec3(.004, .007, .017) + .084 * studio + edge * vec3(.16, .25, .37);
      rgb += vec3(.012, .065, .091) * cyanEdge;
    } else if (surface == 1) {
      // The machined sides catch a broad band on the top and a cooler one
      // on the opposite extrusion. Grain is filtered at small screen sizes.
      float grain = sin((p.y + vLocal.z * .8) * 250.) * (1. - smoothstep(.002, .02, fwidth(p.y)));
      rgb = vColor * (.19 + .81 * key) + studio * (.4 + .09 * grain) + edge * vec3(.04, .075, .14);
    } else if (surface == 2) {
      // Facets share the same illumination; their actual inclined normals
      // move individual reflections across the dark indigo crystal.
      vec3 ray = refract(-viewDir, n, 1. / 1.52);
      vec2 inside = p + .94 * ray.xy;
      float depth = smoothstep(-.45, 1.9, inside.y + .43 * (inside.x - 5.));
      float caustic = strip(inside.x * .48 + inside.y + .15 * sin(inside.x) - 2.21, .19);
      float returnLight = strip(q.x + q.y * .52 - .08, .038);
      float bevel = smoothstep(.085, .22, vColor.r);
      float topLip = strip(p.y - 2.25, .045) * bevel;
      rgb = vColor * (.39 + .58 * key - .16 * depth)
        + studio * mix(.082, .35, bevel)
        + vec3(.016, .035, .14) * caustic
        + vec3(.043, .075, .22) * returnLight
        + vec3(.20, .32, .42) * topLip;
    } else {
      rgb = vColor * (.69 + .44 * key) + vec3(.10, .12, .16) * max(n.z, 0.);
    }
    gl_FragColor = vec4(rgb, surface == 0 ? .84 : 1.);
    #include <colorspace_fragment>
  }
`;

function studioMaterial(surface) {
  return new THREE.ShaderMaterial({
    uniforms: { surface: { value: surface } },
    vertexShader,
    fragmentShader: surfaceShader,
    vertexColors: true,
    transparent: surface === 0,
    side: surface === 0 ? THREE.FrontSide : THREE.DoubleSide,
  });
}

function createCrystal(five, inset) {
  const positions = [];
  const colors = [];
  const faceDepth = inset.map((point) => .128 + .065 * Math.sin(point.x * 2.4 + point.y * .95));
  function triangle(a, b, c, tint) {
    const color = new THREE.Color(tint);
    for (const [point, z] of [a, b, c]) {
      positions.push(point.x, point.y, z);
      colors.push(color.r, color.g, color.b);
    }
  }

  // The inset is itself an official path with corresponding, ordered
  // vertices. These two rings create a cut and polished bevel on the five.
  const bevelTints = ["#777fcb", "#454ca2", "#97a2e2", "#3c408c"];
  for (let i = 0; i < five.length; i++) {
    const j = (i + 1) % five.length;
    const a = [five[i], .009], b = [five[j], .009], c = [inset[j], faceDepth[j]], d = [inset[i], faceDepth[i]];
    const tint = bevelTints[i % bevelTints.length];
    triangle(a, b, c, tint);
    triangle(a, c, d, tint);
  }
  const face = THREE.ShapeUtils.triangulateShape(inset, []);
  for (const [a, b, c] of face) {
    const x = (inset[a].x + inset[b].x + inset[c].x) / 3;
    const y = (inset[a].y + inset[b].y + inset[c].y) / 3;
    const diagonal = (x - 4) * .54 + y;
    const tint = diagonal > 1.22 ? "#444bb2" : diagonal < -.88 ? "#27227f" : "#34369e";
    triangle([inset[a], faceDepth[a]], [inset[b], faceDepth[b]], [inset[c], faceDepth[c]], tint);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const rimStops = [
  [0, new THREE.Color("#67E8F9")],
  [.36, new THREE.Color("#b6d7ff")],
  [.68, new THREE.Color("#c4b5fd")],
  [1, new THREE.Color("#da97ed")],
];
function rimColor(x) {
  const t = THREE.MathUtils.clamp((x + 7.76) / 15.52, 0, 1);
  const i = rimStops.findIndex(([stop]) => stop >= t);
  if (i <= 0) return rimStops[0][1];
  const [a, left] = rimStops[i - 1], [b, right] = rimStops[i];
  return left.clone().lerp(right, (t - a) / (b - a));
}

// Joined cross sections keep the vector logo's sharp corners, including
// the notch below the T and both of the cutouts. All contours draw together.
function createRim(rings, radius, depth) {
  const positions = [], colors = [], indices = [];
  const sides = 8;
  for (const points of rings) {
    const start = positions.length / 3;
    const count = points.length;
    for (let i = 0; i < count; i++) {
      const p = points[i];
      const incoming = p.clone().sub(points[(i + count - 1) % count]).normalize();
      const outgoing = points[(i + 1) % count].clone().sub(p).normalize();
      const miter = new THREE.Vector2(-incoming.y - outgoing.y, incoming.x + outgoing.x).normalize();
      const width = radius / Math.max(.48, miter.dot(new THREE.Vector2(-incoming.y, incoming.x)));
      const color = rimColor(p.x);
      for (let k = 0; k < sides; k++) {
        const angle = 2 * Math.PI * k / sides;
        const offset = Math.cos(angle) * width;
        positions.push(p.x + miter.x * offset, p.y + miter.y * offset, depth + Math.sin(angle) * radius * .72);
        colors.push(color.r, color.g, color.b);
        const a = start + i * sides + k, b = start + ((i + 1) % count) * sides + k;
        const c = start + ((i + 1) % count) * sides + (k + 1) % sides, d = start + i * sides + (k + 1) % sides;
        indices.push(a, d, c, a, c, b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildWordmark(model) {
  const rings = readRings(SOUDE_CONTOUR);
  const shape = new THREE.Shape(rings[0]);
  shape.holes = rings.slice(1).map(ring => new THREE.Path(ring));
  const depth = .88;
  const body = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: .024, bevelThickness: .034, bevelSegments: 2, steps: 1, curveSegments: 1 });
  body.translate(0, 0, -depth - .034);
  const positions = body.getAttribute("position");
  const sideColor = new THREE.Color("#48516a"), crystalColor = new THREE.Color("#302b89");
  const color = new THREE.Color(), channels = [];
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i);
    const acrossJoin = THREE.MathUtils.smoothstep(x - .317 * y, 2.83, 3.12);
    color.copy(sideColor).lerp(crystalColor, acrossJoin);
    channels.push(color.r, color.g, color.b);
  }
  body.setAttribute("color", new THREE.Float32BufferAttribute(channels, 3));
  model.add(new THREE.Mesh(body, [studioMaterial(0), studioMaterial(1)]));
  model.add(new THREE.Mesh(createCrystal(readRings(SOUDE_FIVE)[0], readRings(SOUDE_FIVE_INNER)[0]), studioMaterial(2)));
  const halo = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .12, depthWrite: false, blending: THREE.AdditiveBlending });
  model.add(new THREE.Mesh(createRim(rings, .065, .006), halo));
  model.add(new THREE.Mesh(createRim(rings, .032, .052), studioMaterial(3)));
}

export function createWordmarkScene({ canvas, signal, onReady, onError }) {
  const model = new THREE.Group();
  const scene = new THREE.Scene();
  scene.add(model);
  const camera = new THREE.OrthographicCamera(-8, 8, 3, -3, .1, 80);
  camera.position.z = 24;
  let renderer, observer, intersection;
  let frame = 0, previousTime = 0, elapsed = 0;
  let active = false, visible = true, disposed = false, ready = false;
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
    document.removeEventListener("visibilitychange", visibilityChange);
    window.removeEventListener("resize", resize);
    model.traverse(object => {
      object.geometry?.dispose();
      if (object.material) {
        for (const material of [].concat(object.material)) material.dispose();
      }
    });
    renderer?.resetState();
    renderer?.dispose();
  }
  function fail(error) {
    dispose();
    onError?.(error);
  }
  function lost(event) {
    event.preventDefault();
    fail(new Error("WebGL context lost"));
  }
  function schedule() {
    if (!disposed && active && visible && !document.hidden && !frame) frame = requestAnimationFrame(paint);
  }
  function visibilityChange() {
    if (document.hidden) stop();
    else schedule();
  }
  function paint(time) {
    frame = 0;
    const delta = previousTime ? Math.min(.08, (time - previousTime) / 1000) : 0;
    elapsed += delta;
    previousTime = time;
    const ease = glassDamping(delta);
    pointerX += (targetX - pointerX) * ease;
    pointerY += (targetY - pointerY) * ease;
    const breath = Math.sin(elapsed * .59);
    model.rotation.set(.13 - .068 * pointerY + breath * .012, -.275 + .125 * pointerX + breath * .018, .006 * pointerX);
    try {
      renderer.render(scene, camera);
      if (!ready) { ready = true; onReady?.(); }
    } catch (error) { fail(error); }
    schedule();
  }
  function resize() {
    if (!renderer || disposed) return;
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    const aspect = width / height;
    const viewWidth = Math.max(16.25, 6.09375 * aspect);
    camera.left = -viewWidth / 2;
    camera.right = viewWidth / 2;
    camera.top = viewWidth / aspect / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(glassPixelRatio({ width, height, devicePixelRatio: window.devicePixelRatio, maxDimension: renderer.capabilities.maxTextureSize, maxPixels: 2400000 }));
    renderer.setSize(width, height, false);
    schedule();
  }
  const controller = {
    dispose,
    setPointer(x, y) {
      targetX = Number.isFinite(x) ? THREE.MathUtils.clamp(x, -1, 1) : 0;
      targetY = Number.isFinite(y) ? THREE.MathUtils.clamp(y, -1, 1) : 0;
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
    buildWordmark(model);
    canvas.addEventListener("webglcontextlost", lost);
    document.addEventListener("visibilitychange", visibilityChange);
    signal?.addEventListener("abort", dispose, { once: true });
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(resize);
      observer.observe(canvas);
    } else window.addEventListener("resize", resize);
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
