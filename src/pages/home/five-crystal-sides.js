import { BufferGeometry, Float32BufferAttribute, Mesh, Path, ShaderMaterial, Vector2 } from "three";
import cutout from "../../../tools/prisme/lueur-douce-cinq.svg?raw";

// The photographic master and its SVG mask share this transform. The web
// poster centers the square master at 75% of its height (see five-fine-rim).
function posterContour(posterHeight) {
  const [, masterWidth] = cutout.match(/viewBox="0 0 (\d+) \d+"/);
  const [sx, , , sy, tx, ty] = cutout.match(/matrix\(([^)]+)\)/)[1].split(/\s+/).map(Number);
  const scale = posterHeight * .75;
  const worldX = value => ((value * sx + tx) / masterWidth - .5) * scale;
  const worldY = value => (.5 - (value * sy + ty) / masterWidth) * scale;
  const path = new Path();
  const commands = cutout.match(/ d="([^"]+)"/)[1].matchAll(/([MLQZ])([^MLQZ]*)/g);
  for (const [, command, argumentsText] of commands) {
    const [x, y, endX, endY] = argumentsText.trim().split(/\s+/).map(Number);
    if (command === "M") path.moveTo(worldX(x), worldY(y));
    if (command === "L") path.lineTo(worldX(x), worldY(y));
    if (command === "Q") path.quadraticCurveTo(worldX(x), worldY(y), worldX(endX), worldY(endY));
    if (command === "Z") path.closePath();
  }
  return path.getPoints(6);
}

// Only the walls are new geometry. Seen head-on they cover zero pixels, so
// the photographed bevel remains the only perimeter at the resting angle.
export function createCrystalSides(photograph, posterWidth, posterHeight) {
  const depth = posterHeight * .083;
  const contour = posterContour(posterHeight);
  const positions = [];
  for (let i = 1; i < contour.length; i++) {
    const a = contour[i - 1], b = contour[i];
    positions.push(
      a.x, a.y, 0, b.x, b.y, 0, a.x, a.y, -depth,
      b.x, b.y, 0, b.x, b.y, -depth, a.x, a.y, -depth,
    );
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  const material = new ShaderMaterial({
    uniforms: { depth: { value: depth }, artwork: { value: photograph }, posterSize: { value: new Vector2(posterWidth, posterHeight) } },
    vertexShader: `
      uniform float depth;
      uniform vec2 posterSize;
      varying vec3 faceNormal;
      varying vec3 crystalPosition;
      varying vec2 mineralUV;
      void main() {
        faceNormal = normalize(normalMatrix * normal);
        crystalPosition = vec3(position.xy, -position.z / depth);
        mineralUV = .5 + (position.xy - normal.xy * (.045 + .18 * crystalPosition.z)) / posterSize;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D artwork;
      varying vec3 faceNormal;
      varying vec3 crystalPosition;
      varying vec2 mineralUV;
      void main() {
        vec3 n = normalize(faceNormal);
        float key = max(dot(n, normalize(vec3(-.55, .75, .45))), 0.);
        float rim = max(dot(n, normalize(vec3(.82, .38, .42))), 0.);
        float d = crystalPosition.z;
        vec3 glass = mix(vec3(.014, .007, .051), vec3(.096, .044, .31), key);
        glass *= mix(1.08, .46, d);
        // The side catches the neighboring facet's color as light passes into the crystal.
        vec3 mineral = texture2D(artwork, mineralUV).rgb;
        glass += mineral * vec3(.20, .12, .24) * (1. - .65 * d);
        float level = crystalPosition.y + crystalPosition.x * .24;
        float reflection = exp(-3. * abs(level - .8 + d * .56));
        glass += vec3(.072, .034, .16) * reflection * (.25 + .75 * rim);
        float rearBevel = smoothstep(.84, .965, d) * (1. - smoothstep(.975, 1., d));
        glass += vec3(.13, .09, .24) * rearBevel * (.15 + .85 * rim);
        gl_FragColor = vec4(glass, 1.);
        #include <colorspace_fragment>
      }
    `,
  });
  return new Mesh(geometry, material);
}
