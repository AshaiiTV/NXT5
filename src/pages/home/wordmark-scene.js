import * as THREE from "three";
import { SOUDE_BASELINE, SOUDE_CONTOUR, SOUDE_FIVE, SOUDE_FIVE_BOUNDS, SOUDE_FIVE_INNER } from "../../../tools/prisme/soude-geometry.mjs";
import { BRAND_CONTOURS, BRAND_SHEAR } from "../../components/brand/brand-geometry.js";
import { getGlassPose, GLASS_VIEW, GLASS_QUALITY, glassDamping, glassPixelRatio } from "../../components/brand/glass-motion.js";

const neutral = new THREE.Euler(.13, -.275, 0);
const originalFivePose = getGlassPose({ reduced: true });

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

// The photographic horizon is sampled as a local reflection probe. Each facet
// sees a different section of sky and water through its reflected/refracted ray.
const surfaceShader = `
  uniform int surface;
  uniform sampler2D panorama;
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vColor;

  float strip(float d, float w) { return exp(-d * d / (w * w)); }
  float hash(vec2 p) {
    vec3 v = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    v += dot(v, v.yzx + 33.33);
    return fract((v.x + v.y) * v.z);
  }
  // Thin, broken rivulets of water. Analytic pixel coverage keeps the
  // droplets calm when the mark is small or its viewing angle changes.
  float rivulets(vec2 p, float density) {
    vec2 cell = vec2((p.x - .043*p.y) * density, 1.42*p.y);
    cell.y += hash(vec2(floor(cell.x), 0.));
    vec2 id = floor(cell);
    vec2 f = fract(cell);
    float seed = hash(id);
    float centre = .18 + .64*hash(id + 3.4);
    float halfLength = .055 + .33*seed*seed;
    float trail = 1. - smoothstep(.01, halfLength, abs(f.y - .5));
    float halfWidth = .019 + .043*hash(id + 12.7);
    float pixel = max(.015, fwidth(p.x - .043*p.y) * density);
    float coverage = (1. - smoothstep(halfWidth, halfWidth + .62*pixel, abs(f.x - centre)))
                   * min(1., 1.8*halfWidth / pixel);
    return coverage * trail * seed;
  }
  vec3 landscape(vec3 dir, vec2 origin, float blur) {
    vec2 uv = vec2(.55 + .37 * atan(dir.x, dir.z) + .036 * origin.x,
                   .27 + .34 * dir.y + .037 * origin.y);
    return texture2D(panorama, clamp(uv, .012, .988), blur).rgb;
  }
  vec3 lights(vec2 q, float roughness) {
    float blueCard = strip(q.x - .27*q.y + .64, .065 + roughness);
    float upperCard = strip(q.y + .12*q.x - .21, .026 + .55*roughness);
    float rimCard = strip(q.x + .56*q.y - .36, .035 + roughness);
    return vec3(.62, .88, 1.) * blueCard + vec3(.73, .79, 1.) * upperCard
      + vec3(.64, .47, .81) * rimCard;
  }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 viewDir = normalize(vView);
    vec3 r = reflect(-viewDir, n);
    vec2 p = vLocal.xy;
    vec2 q = r.xy + p * vec2(.088, .14) * abs(r.z);
    float facing = clamp(abs(dot(n, viewDir)), 0., 1.);
    float fresnel = pow(1. - facing, 3.);
    float key = max(dot(n, normalize(vec3(-.48, .8, .68))), 0.);
    vec2 toSource = vec2(.16, -.99) - p;
    float violetReturn = exp(-.57 * dot(toSource, toSource));
    vec3 environment = landscape(r, p, 1.1);
    vec3 rgb;
    if (surface == 0) {
      vec3 horizon = landscape(normalize(r + vec3(0., .42, 0.)), p, 3.);
      float softSky = dot(horizon, vec3(.26, .56, .18));
      rgb = vec3(.002, .0042, .009) + mix(horizon, vec3(softSky), .68) * vec3(.16, .24, .30)
        + lights(q, .057) * (.033 + .13 * fresnel)
        + vec3(.016, .045, .062) * strip(q.x - .31*q.y + .80, .12);
      float streak = rivulets(p, 18.) + .47*rivulets(p + vec2(2.87, .33), 27.);
      float skim = strip(q.y + .24*q.x + .21, .13);
      rgb += vec3(.22, .29, .38) * streak * (.26 + .82*skim + .84*violetReturn)
           + vec3(.039, .021, .071) * violetReturn;
    } else if (surface == 1) {
      float grain = sin(155. * (p.y + vLocal.z * .82) + .9 * sin(p.x * 16.));
      grain *= 1. - smoothstep(.003, .025, fwidth(p.y + vLocal.z * .82));
      float face = smoothstep(-.65, .67, n.x + n.y);
      float rail = strip(q.x * .46 + q.y - .46, .29);
      float lip = strip(vLocal.z + .08, .058) + .38*strip(vLocal.z + .84, .095);
      float along = p.x + .27*p.y;
      float glints = .26 + .78*strip(along + 6.35, .29) + .62*strip(along + 3.1, .46)
                   + .95*strip(along - .23, .74) + .88*strip(along - 5.03, .36);
      float incident = max(dot(n, normalize(vec3(toSource, -.22 - vLocal.z))), 0.);
      float water = rivulets(vec2(p.x + .71*vLocal.z, p.y), 13.);
      rgb = vColor * (.048 + .31*key + .08*face) + environment * (.39 + .25*fresnel)
        + lights(q, .11) * (.054 + .13*key + .028*grain)
        + vec3(.032, .047, .073) * rail + vec3(.006, .011, .019) * fresnel;
      rgb += vec3(.34, .38, .52) * (lip + .46*water) * glints
           + vec3(.42, .25, .67) * violetReturn * (.085 + .81*incident);
    } else if (surface == 2) {
      vec3 ray = refract(-viewDir, n, 1. / 1.54);
      vec2 deep = p + ray.xy * 1.28;
      // A ray leaving the table crosses two pavilion cuts before meeting
      // the studio. These cuts sit behind the visible triangles; their
      // highlights shift beneath the front face when the viewer moves.
      float cut = deep.y - .45 * (deep.x - 4.6) - .32;
      vec3 pavilion = normalize(cut > 0. ? vec3(-.42, .29, .86) : vec3(.26, -.46, .84));
      vec3 bounce = reflect(ray, pavilion);
      vec3 sky = landscape(bounce, deep * 1.34, 1.5);
      vec2 optical = bounce.xy + vec2(.092*deep.x, .10*deep.y);
      float well = smoothstep(-.72, .53, deep.y + .69 * (deep.x - 4.8));
      float broad = strip(deep.x + .32*deep.y - 4.64, .66);
      float returnBand = strip(deep.x - .55*deep.y - 6.92, .43);
      float absorption = .36 + .48*broad + .24*returnBand;
      float bevel = smoothstep(.072, .21, vColor.r);
      rgb = vColor * (.24 + .56*key) * absorption + vec3(.004, .005, .038) * (1. - .68*well)
        + sky * vec3(.17, .24, 1.03)
        + vec3(.040, .055, .22) * broad + vec3(.024, .042, .13) * returnBand
        + lights(optical, .064) * vec3(.035, .058, .165)
        + environment * (.115 + .42 * fresnel)
        + lights(q, .032) * mix(.066, .265, bevel);
    } else {
      float core = smoothstep(.38, .97, facing);
      rgb = vColor * (.38 + 1.32*core) + vec3(.048, .055, .065) * core*core
          + vec3(.18, .10, .25) * violetReturn * core;
    }
    gl_FragColor = vec4(rgb, surface == 0 ? .88 : 1.);
    #include <colorspace_fragment>
  }
`;

function studioMaterial(surface, probe) {
  return new THREE.ShaderMaterial({
    uniforms: { surface: { value: surface }, panorama: probe },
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
  const faceDepth = inset.map(point => .21 + .132 * Math.sin(point.x * 1.86 + point.y * .92));
  function triangle(a, b, c, tint) {
    const color = new THREE.Color(tint);
    for (const [point, z] of [a, b, c]) {
      positions.push(point.x, point.y, z);
      colors.push(color.r, color.g, color.b);
    }
  }

  // The inset is itself an official path with corresponding, ordered
  // vertices. These two rings create a cut and polished bevel on the five.
  const bevelTints = ["#59669e", "#323b85", "#707fb9", "#2f3981"];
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
    const tint = diagonal > 1.22 ? "#394298" : diagonal < -.88 ? "#211e78" : "#343287";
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
  [.37, new THREE.Color("#8aabfc")],
  [.66, new THREE.Color("#b09af9")],
  [1, new THREE.Color("#e879f9")],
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
  const positions = [], colors = [], indices = [], distance = [];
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
        distance.push(Math.cos(angle));
        const a = start + i * sides + k, b = start + ((i + 1) % count) * sides + k;
        const c = start + ((i + 1) % count) * sides + (k + 1) % sides, d = start + i * sides + (k + 1) % sides;
        indices.push(a, d, c, a, c, b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("across", new THREE.Float32BufferAttribute(distance, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildWordmark(model, probe, variant, separateLetter) {
  const five = readRings(SOUDE_FIVE)[0];
  const rings = separateLetter
    ? [separateLetter.map(([x, y]) => new THREE.Vector2(x + y * BRAND_SHEAR, y))]
    : variant === "five" ? [five] : readRings(SOUDE_CONTOUR);
  const shape = new THREE.Shape(rings[0]);
  shape.holes = rings.slice(1).map(ring => new THREE.Path(ring));
  const depth = .94;
  const body = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: .028, bevelThickness: .054, bevelSegments: 3, steps: 1, curveSegments: 1 });
  body.translate(0, 0, -depth - .054);
  const positions = body.getAttribute("position");
  const sideColor = new THREE.Color("#536475"), crystalColor = new THREE.Color("#25236e");
  const color = new THREE.Color(), channels = [];
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i);
    const acrossJoin = THREE.MathUtils.smoothstep(x - .317 * y, 2.83, 3.12);
    color.copy(sideColor).lerp(crystalColor, acrossJoin);
    channels.push(color.r, color.g, color.b);
  }
  body.setAttribute("color", new THREE.Float32BufferAttribute(channels, 3));
  model.add(new THREE.Mesh(body, [studioMaterial(0, probe), studioMaterial(1, probe)]));
  if (!separateLetter) model.add(new THREE.Mesh(createCrystal(five, readRings(SOUDE_FIVE_INNER)[0]), studioMaterial(2, probe)));
  const halo = new THREE.ShaderMaterial({
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float across;
      varying float vAcross;
      varying vec3 vColor;
      void main() {
        vAcross = across;
        vColor = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying float vAcross;
      varying vec3 vColor;
      void main() {
        gl_FragColor = vec4(vColor, .38*exp(-3.9*vAcross*vAcross) * (1. - abs(vAcross)));
        #include <colorspace_fragment>
      }
    `,
  });
  const bloom = new THREE.Mesh(createRim(rings, .14, .028), halo);
  bloom.renderOrder = 1;
  model.add(bloom);
  model.add(new THREE.Mesh(createRim(rings, .031, .016), studioMaterial(3, probe)));
}

// Project the emitted light onto the ripples using the official silhouette,
// including both counterforms and the open notch.
function reflectionMap() {
  const tile = document.createElement("canvas");
  tile.width = 1024;
  tile.height = 384;
  const ctx = tile.getContext("2d");
  if (!ctx || typeof Path2D === "undefined") return null;
  ctx.scale(tile.width / 1600, tile.height / 600);
  const outline = new Path2D(SOUDE_CONTOUR);
  const crystal = new Path2D(SOUDE_FIVE);
  ctx.fillStyle = "#19394c";
  ctx.fill(outline, "evenodd");
  const glass = ctx.createLinearGradient(1070, 440, 1560, 100);
  glass.addColorStop(0, "#4641b8");
  glass.addColorStop(.65, "#6d79c3");
  glass.addColorStop(1, "#a2a8ec");
  ctx.fillStyle = glass;
  ctx.fill(crystal);
  const filament = ctx.createLinearGradient(24, 0, 1576, 0);
  filament.addColorStop(0, "#68e8f9");
  filament.addColorStop(.62, "#b8c1fc");
  filament.addColorStop(1, "#d59ae9");
  ctx.strokeStyle = filament;
  ctx.lineWidth = 9;
  ctx.stroke(outline);
  const texture = new THREE.CanvasTexture(tile);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addWater(model, map, time, probe) {
  const height = .82;
  const geometry = new THREE.PlaneGeometry(16.2, height);
  geometry.translate(0, (300 - SOUDE_BASELINE) / 100 - height / 2 + .025, .035);
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, time, panorama: probe },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D map;
      uniform sampler2D panorama;
      uniform float time;
      varying vec2 vUv;
      void main() {
        float d = 1. - vUv.y;
        float row = d * 68.;
        float wave = sin(row + .8 * sin(vUv.x * 23. + .67*time) - .92*time)
                   + .47 * sin(row * 1.72 + vUv.x * 19. + .55*time);
        float crests = smoothstep(-.46, .74, wave);
        vec2 uv = vec2((vUv.x - .5) * 1.0125 + .5, .1162 + .87*d);
        uv.x += (.0016 + .009*d) * wave;
        uv.y += .026 * d * sin(row * .9 - .76*time + vUv.x * 27.);
        vec4 glow = texture2D(map, uv);
        float ripple = texture2D(panorama, vec2(.07 + .85*vUv.x, .27 - .17*d)).b;
        float fade = exp(-3.3*d) * (1. - smoothstep(.63, .93, d));
        float opacity = glow.a * (.10 + .64 * crests) * fade * (.78 + .28 * sqrt(ripple));
        gl_FragColor = vec4(glow.rgb * (.95 + ripple), opacity);
        #include <colorspace_fragment>
      }
    `,
  });
  const water = new THREE.Mesh(geometry, material);
  water.renderOrder = 2;
  model.add(water);
}

/** The live hero includes water. Transparent production masters omit it. */
export function createWordmarkScene({ canvas, signal, onReady, onError, variant = "wordmark", glyph = "5",
  water = variant === "wordmark", maxPixels = variant === "five" ? GLASS_QUALITY.maxPixels : 2400000, warmupFrames = 0 }) {
  const isolated = variant === "five";
  // The existing fabrication bench also accepts the separate N, X and T.
  const separateLetter = isolated && ["N", "X", "T"].includes(glyph) ? BRAND_CONTOURS[glyph] : null;
  const model = new THREE.Group();
  const probe = { value: null };
  const phase = { value: 0 };
  const textures = new Set();
  let probeReady = false;
  const scene = new THREE.Scene();
  scene.add(model);
  // Keep the optical rays from the full signature when isolating its 5.
  // Reframe the camera's window rather than moving the eye or the lights.
  const centre = new THREE.Vector3();
  if (isolated && !separateLetter) {
    const { x0, x1, y0, y1 } = SOUDE_FIVE_BOUNDS;
    centre.set((x0 + x1 - 1600) / 200, (600 - y0 - y1) / 200, -.32);
  }
  scene.position.copy(centre).applyEuler(neutral);
  const camera = new THREE.OrthographicCamera(-8, 8, 3, -3, .1, 80);
  camera.position.z = 24;
  let renderer, observer, intersection, motion, image;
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
    for (const texture of textures) texture.dispose();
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
    if (probeReady && !disposed && !contextLost && active && visible && !document.hidden && !frame) frame = requestAnimationFrame(paint);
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
    phase.value = elapsed;
    if (isolated) {
      progress += (targetProgress - progress) * ease;
      const pose = getGlassPose({ elapsed: elapsed * 1000, progress, pointerX, pointerY, reduced });
      model.rotation.set(neutral.x + (pose.rotation[0] - originalFivePose.rotation[0]),
        neutral.y + (pose.rotation[1] - originalFivePose.rotation[1]), neutral.z + (pose.rotation[2] - originalFivePose.rotation[2]));
      model.position.set(...pose.position);
    } else {
      const breath = Math.sin(elapsed * .59);
      model.rotation.set(neutral.x - .068 * pointerY + breath * .012, neutral.y + .125 * pointerX + breath * .018, .006 * pointerX);
    }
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
    const width = Math.max(1, isolated ? Math.round(bounds.width) : canvas.clientWidth);
    const height = Math.max(1, isolated ? Math.round(bounds.height) : canvas.clientHeight);
    const aspect = width / height;
    const viewWidth = isolated ? Math.max(6.35, 6.35 / GLASS_VIEW.aspect * aspect) : Math.max(16.25, 6.09375 * aspect);
    camera.left = scene.position.x - viewWidth / 2;
    camera.right = scene.position.x + viewWidth / 2;
    camera.top = scene.position.y + viewWidth / aspect / 2;
    camera.bottom = scene.position.y - viewWidth / aspect / 2;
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
      if (isolated && Number.isFinite(value)) {
        targetProgress = THREE.MathUtils.clamp(value, 0, 1);
        schedule();
      }
    },
    setPointer(x, y) {
      targetX = Number.isFinite(x) ? THREE.MathUtils.clamp(x, -1, 1) : 0;
      targetY = Number.isFinite(y) ? THREE.MathUtils.clamp(y, -1, 1) : 0;
      if (isolated) schedule();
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
    const parts = new THREE.Group();
    parts.position.copy(centre).negate();
    model.add(parts);
    buildWordmark(parts, probe, variant, separateLetter);
    const reflected = water && !isolated ? reflectionMap() : null;
    if (reflected) {
      textures.add(reflected);
      addWater(model, reflected, phase, probe);
    }
    // This plate is also used by the hero CSS. Upload only a small copy to
    // the GPU; the environment only needs to resolve the width of a facet.
    image = new Image();
    image.onload = () => {
      if (disposed) return;
      const tile = document.createElement("canvas");
      tile.width = 896;
      tile.height = 504;
      const ctx = tile.getContext("2d");
      if (ctx) ctx.drawImage(image, 0, 0, tile.width, tile.height);
      const texture = new THREE.CanvasTexture(ctx ? tile : image);
      texture.colorSpace = THREE.SRGBColorSpace;
      probe.value = texture;
      textures.add(texture);
      probeReady = true;
      schedule();
    };
    image.onerror = () => { if (!disposed) fail(new Error("Wordmark reflection texture unavailable")); };
    image.src = "/assets/brand/prisme/monolithe-horizon-1664.webp";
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
