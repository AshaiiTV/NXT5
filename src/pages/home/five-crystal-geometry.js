import { BufferGeometry, Float32BufferAttribute, Path, Vector2, Vector3 } from "three";
import cutout from "../../../tools/prisme/lueur-douce-cinq.svg?raw";

// Depth is a fraction of the wall, inset a fraction of the photograph height.
// The middle arris follows an oblique plane, like a cut through a stone.
const PROFILE = [
  { depth: 0, inset: 0 },
  { depth: .065, inset: .0016 },
  { depth: .15, inset: .0022 },
  { depth: .5, inset: .0006, oblique: true },
  { depth: .79, inset: .0034 },
  { depth: .91, inset: .0053 },
  { depth: 1, inset: .009 },
];
const MAX_INSET = PROFILE[PROFILE.length - 1].inset;
const DEPTH_TO_HEIGHT = .083;
const SMOOTH_CORNER = Math.cos(22 * Math.PI / 180);

function posterContour() {
  const [, masterWidth] = cutout.match(/viewBox="0 0 (\d+) \d+"/);
  const [sx, , , sy, tx, ty] = cutout.match(/matrix\(([^)]+)\)/)[1].split(/\s+/).map(Number);
  // Same inset and y flip as the photographic master in five-fine-rim.mjs.
  const x = value => ((value * sx + tx) / masterWidth - .5) * .75;
  const y = value => (.5 - (value * sy + ty) / masterWidth) * .75;
  const path = new Path();
  for (const [, command, args] of cutout.match(/ d="([^"]+)"/)[1].matchAll(/([MLQZ])([^MLQZ]*)/g)) {
    const [a, b, c, d] = args.trim().split(/\s+/).map(Number);
    if (command === "M") path.moveTo(x(a), y(b));
    if (command === "L") path.lineTo(x(a), y(b));
    if (command === "Q") path.quadraticCurveTo(x(a), y(b), x(c), y(d));
    if (command === "Z") path.closePath();
  }
  // The source is clockwise in world coordinates. Subdivide the long straight
  // cuts too, so smoothing at a rounded endpoint cannot bend an entire flat.
  return path.curves.flatMap(curve => {
    const segments = curve.isLineCurve ? Math.ceil(curve.getLength() / .055) : 16;
    return curve.getPoints(segments).slice(0, -1);
  });
}

function buildRings(points, posterHeight) {
  const count = points.length;
  const edges = points.map((p, i) => points[(i + 1) % count].clone().sub(p));
  const lengths = edges.map(edge => edge.length());
  const directions = edges.map(edge => edge.normalize());
  const inward = directions.map(t => new Vector2(t.y, -t.x));
  let perimeter = 0;
  const corners = points.map((p, i) => {
    const prev = (i + count - 1) % count;
    const cosine = directions[prev].dot(directions[i]);
    const miter = inward[prev].clone().add(inward[i]).divideScalar(1 + cosine);
    // Limit tangential displacement to one fifth of an adjacent edge. This
    // keeps the narrow, concave notches and the smallest rounded cuts open.
    const travel = Math.abs(miter.dot(directions[i]));
    const safeInset = travel > 1e-6 ? .20 * Math.min(lengths[prev], lengths[i]) / travel : MAX_INSET;
    const distance = perimeter;
    perimeter += lengths[i];
    return { miter, width: Math.min(MAX_INSET, safeInset), distance, smooth: cosine >= SMOOTH_CORNER };
  });
  // Ease a restricted bevel width into its neighbours. An abrupt change at
  // a short quadratic would otherwise scallop the back of the polished edge.
  const narrowest = corners.reduce((best, corner, i) => corner.width < corners[best].width ? i : best, 0);
  for (const direction of [1, -1]) {
    let previous = narrowest;
    for (let step = 1; step < count; step++) {
      const next = (previous + direction + count) % count;
      const span = direction > 0 ? lengths[previous] : lengths[next];
      corners[next].width = Math.min(corners[next].width, corners[previous].width + .13 * span);
      previous = next;
    }
  }
  const rings = PROFILE.map(({ depth, inset, oblique }) => points.map((p, i) => {
    const fraction = oblique ? depth + .27 * p.x - .18 * p.y : depth;
    const xy = p.clone().addScaledVector(corners[i].miter, corners[i].width * inset / MAX_INSET);
    return new Vector3(xy.x * posterHeight, xy.y * posterHeight, fraction ? -fraction * posterHeight * DEPTH_TO_HEIGHT : 0);
  }));
  return { rings, corners, perimeter };
}

export function createCrystalGeometry(posterHeight) {
  const { rings, corners, perimeter } = buildRings(posterContour(), posterHeight);
  const count = corners.length;
  const positions = [], normals = [], uvs = [], indices = [];
  const depth = posterHeight * DEPTH_TO_HEIGHT;
  function vertex(position, normal, u) {
    positions.push(position.x, position.y, position.z);
    normals.push(normal.x, normal.y, normal.z);
    uvs.push(u, -position.z / depth);
  }

  for (let band = 1; band < rings.length; band++) {
    const front = rings[band - 1], rear = rings[band];
    const faces = front.map((point, i) => {
      const next = (i + 1) % count;
      const along = front[next].clone().sub(point);
      const across = rear[i].clone().sub(point).add(rear[next]).sub(front[next]);
      return along.cross(across).normalize();
    });
    const rounded = faces.map((face, i) => face.clone().add(faces[(i + count - 1) % count]).normalize());
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      const a = corners[i].smooth ? rounded[i] : faces[i];
      const b = corners[next].smooth ? rounded[next] : faces[i];
      const u = corners[i].distance / perimeter;
      const uNext = next ? corners[next].distance / perimeter : 1;
      const start = positions.length / 3;
      vertex(front[i], a, u);
      vertex(front[next], b, uNext);
      vertex(rear[i], a, u);
      vertex(rear[next], b, uNext);
      indices.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}
