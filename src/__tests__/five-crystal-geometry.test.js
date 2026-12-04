import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { createCrystalGeometry } from "../pages/home/five-crystal-geometry.js";

function insideContour(x, y, contour) {
  let inside = false;
  for (let i = 0, prev = contour.length - 1; i < contour.length; prev = i++) {
    const a = contour[prev], b = contour[i];
    if ((a.y > y) !== (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) inside = !inside;
  }
  return inside;
}

describe("cut crystal walls", () => {
  it("recesses every facet behind the photographed outline, including the two narrow notches", () => {
    const geometry = createCrystalGeometry(1);
    const { position, uv } = geometry.attributes;
    const front = new Map();
    const recessed = [];
    for (let i = 0; i < position.count; i++) {
      const p = new Vector3().fromBufferAttribute(position, i);
      if (p.z === 0 && uv.getX(i) < 1) front.set(uv.getX(i), p);
      if (p.z < 0) recessed.push(p);
    }
    const contour = [...front].sort(([a], [b]) => a - b).map(([, p]) => p);
    expect(contour.length).toBeGreaterThan(64);
    expect(recessed.every(p => insideContour(p.x, p.y, contour))).toBe(true);
    geometry.computeBoundingBox();
    expect(geometry.boundingBox.max.z).toBe(0);
    expect(geometry.boundingBox.min.z).toBeCloseTo(-.083, 6);
  });

  it("keeps the polished normals facing out across all bevels and maps depth continuously", () => {
    const geometry = createCrystalGeometry(1);
    const { normal, position, uv } = geometry.attributes;
    const getPoint = i => new Vector3().fromBufferAttribute(position, i);
    let minAlignment = 1, maxDepthError = 0;
    for (let i = 0; i < geometry.index.count; i += 3) {
      const ids = Array.from(geometry.index.array.slice(i, i + 3));
      const [a, b, c] = ids.map(getPoint);
      const face = b.sub(a).cross(c.sub(a)).normalize();
      for (const id of ids) {
        minAlignment = Math.min(minAlignment, face.dot(new Vector3().fromBufferAttribute(normal, id)));
        maxDepthError = Math.max(maxDepthError, Math.abs(uv.getY(id) + position.getZ(id) / .083));
      }
    }
    expect(minAlignment).toBeGreaterThan(.90);
    expect(maxDepthError).toBeLessThan(1e-6);
    const middleCut = new Set();
    for (let i = 0; i < uv.count; i++) {
      const depth = uv.getY(i);
      if (depth > .25 && depth < .75) middleCut.add(depth);
    }
    expect(middleCut.size).toBeGreaterThan(12);
  });
});
