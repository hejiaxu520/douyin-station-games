export interface Pt {
  x: number;
  y: number;
}

export function polygonArea(poly: Pt[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

export function polygonCentroid(poly: Pt[]): Pt {
  if (poly.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  let area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const cross = a.x * b.y - b.x * a.y;
    area2 += cross;
    sx += (a.x + b.x) * cross;
    sy += (a.y + b.y) * cross;
  }
  if (Math.abs(area2) < 1e-6) {
    const avg = poly.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
    return { x: avg.x / poly.length, y: avg.y / poly.length };
  }
  return { x: sx / (3 * area2), y: sy / (3 * area2) };
}

/** Clip convex polygon to half-plane where dot(p - lineOrigin, normal) >= 0 */
export function clipHalfPlane(poly: Pt[], origin: Pt, normal: Pt): Pt[] {
  const out: Pt[] = [];
  if (poly.length === 0) return out;

  const dist = (p: Pt) => (p.x - origin.x) * normal.x + (p.y - origin.y) * normal.y;

  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const dc = dist(curr);
    const dp = dist(prev);
    const currIn = dc >= -1e-6;
    const prevIn = dp >= -1e-6;

    if (currIn !== prevIn) {
      const t = dp / (dp - dc);
      out.push({
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
      });
    }
    if (currIn) {
      out.push(curr);
    }
  }
  return out;
}

export function splitPolygonByLine(
  poly: Pt[],
  p1: Pt,
  p2: Pt,
): {
  valid: boolean;
  normal: Pt;
  sideA: Pt[];
  sideB: Pt[];
  areaA: number;
  areaB: number;
  totalArea: number;
  cutStart: Pt;
  cutEnd: Pt;
} {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  const totalArea = polygonArea(poly);

  if (len < 16 || totalArea < 1) {
    return {
      valid: false,
      normal: { x: 1, y: 0 },
      sideA: [],
      sideB: [],
      areaA: 0,
      areaB: 0,
      totalArea,
      cutStart: p1,
      cutEnd: p2,
    };
  }

  const ux = dx / len;
  const uy = dy / len;
  const normal = { x: -uy, y: ux };
  const negNormal = { x: uy, y: -ux };

  const sideA = clipHalfPlane(poly, p1, normal);
  const sideB = clipHalfPlane(poly, p1, negNormal);
  const areaA = polygonArea(sideA);
  const areaB = polygonArea(sideB);

  // Find seam endpoints by intersecting the line with polygon edges
  const hits: { t: number; p: Pt }[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = (a.x - p1.x) * normal.x + (a.y - p1.y) * normal.y;
    const db = (b.x - p1.x) * normal.x + (b.y - p1.y) * normal.y;
    if ((da >= 0 && db < 0) || (da <= 0 && db > 0)) {
      const s = da / (da - db);
      const px = a.x + (b.x - a.x) * s;
      const py = a.y + (b.y - a.y) * s;
      const t = (px - p1.x) * ux + (py - p1.y) * uy;
      hits.push({ t, p: { x: px, y: py } });
    }
  }
  hits.sort((a, b) => a.t - b.t);
  const cutStart = hits[0]?.p ?? p1;
  const cutEnd = hits[hits.length - 1]?.p ?? p2;

  const valid =
    sideA.length >= 3 &&
    sideB.length >= 3 &&
    areaA > totalArea * 0.015 &&
    areaB > totalArea * 0.015;

  return { valid, normal, sideA, sideB, areaA, areaB, totalArea, cutStart, cutEnd };
}
