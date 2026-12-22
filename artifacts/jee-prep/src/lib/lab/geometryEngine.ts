/**
 * 3D Coordinate Geometry, Vectors & Conic Sections Engine.
 * All calculations return exact values plus human-readable step-by-step derivations.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Line3D {
  point: Vec3;
  dir: Vec3;
}

export interface Plane3D {
  // ax + by + cz + d = 0
  a: number;
  b: number;
  c: number;
  d: number;
}

const EPS = 1e-9;

export const vecAdd = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const vecSub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const vecScale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const vecDot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const vecCross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const vecNorm = (a: Vec3): number => Math.sqrt(vecDot(a, a));
export const vecNormalize = (a: Vec3): Vec3 => {
  const n = vecNorm(a);
  return n < EPS ? { x: 0, y: 0, z: 0 } : vecScale(a, 1 / n);
};

export function fmtNum(n: number, digits = 3): string {
  if (!Number.isFinite(n)) return "undefined";
  const r = Math.abs(n) < 1e-10 ? 0 : n;
  return Number(r.toFixed(digits)).toString();
}

export function fmtVec(v: Vec3, digits = 2): string {
  return `(${fmtNum(v.x, digits)}, ${fmtNum(v.y, digits)}, ${fmtNum(v.z, digits)})`;
}

export function acuteAngleDeg(a: Vec3, b: Vec3): number {
  const na = vecNorm(a);
  const nb = vecNorm(b);
  if (na < EPS || nb < EPS) return NaN;
  const cos = Math.min(1, Math.max(-1, Math.abs(vecDot(a, b)) / (na * nb)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function analyzeLineLine(l1: Line3D, l2: Line3D) {
  const d1 = l1.dir;
  const d2 = l2.dir;
  const n1 = vecNorm(d1);
  const n2 = vecNorm(d2);
  if (n1 < EPS || n2 < EPS) {
    return {
      valid: false as const,
      error: "Direction vector cannot be the zero vector (0, 0, 0).",
    };
  }

  const p21 = vecSub(l2.point, l1.point);
  const cross = vecCross(d1, d2);
  const crossNorm = vecNorm(cross);
  const angleDeg = acuteAngleDeg(d1, d2);
  const isPerpendicular = Math.abs(vecDot(d1, d2)) < 1e-6 * n1 * n2;

  const steps: string[] = [
    `d₁ = ${fmtVec(d1)}, |d₁| = ${fmtNum(n1)}`,
    `d₂ = ${fmtVec(d2)}, |d₂| = ${fmtNum(n2)}`,
    `d₁ · d₂ = ${fmtNum(vecDot(d1, d2))}`,
    `cos θ = |d₁ · d₂| / (|d₁| |d₂|) ⇒ θ = ${fmtNum(angleDeg)}°`,
    `p₂ - p₁ = ${fmtVec(p21)}`,
    `d₁ × d₂ = ${fmtVec(cross)}, |d₁ × d₂| = ${fmtNum(crossNorm)}`,
  ];

  // Parallel or coincident
  if (crossNorm < 1e-6 * n1 * n2) {
    const dist = vecNorm(vecCross(p21, d1)) / n1;
    const isCoincident = dist < 1e-5;
    steps.push(
      isCoincident
        ? `|(p₂ - p₁) × d₁| / |d₁| = 0 ⇒ Lines are coincident.`
        : `d = |(p₂ - p₁) × d₁| / |d₁| = ${fmtNum(dist)} (parallel lines).`
    );
    const closest1 = l1.point;
    const t2 = vecDot(vecSub(closest1, l2.point), d2) / (n2 * n2);
    const closest2 = vecAdd(l2.point, vecScale(d2, t2));
    return {
      valid: true as const,
      relation: isCoincident ? ("coincident" as const) : ("parallel" as const),
      angleDeg,
      isParallel: true,
      isPerpendicular: false,
      shortestDistance: isCoincident ? 0 : dist,
      intersection: null as Vec3 | null,
      closestPoints: isCoincident ? null : ([closest1, closest2] as [Vec3, Vec3]),
      steps,
    };
  }

  // Non-parallel: compute closest points q1 = p1 + t*d1, q2 = p2 + s*d2
  const a = vecDot(d1, d1);
  const b = vecDot(d1, d2);
  const c = vecDot(d2, d2);
  const d = vecDot(d1, p21);
  const e = vecDot(d2, p21);
  const denom = a * c - b * b;

  const t = (d * c - b * e) / denom;
  const s = (b * d - a * e) / denom;
  const q1 = vecAdd(l1.point, vecScale(d1, t));
  const q2 = vecAdd(l2.point, vecScale(d2, s));
  const shortestDistance = Math.abs(vecDot(p21, cross)) / crossNorm;

  if (shortestDistance < 1e-5) {
    const mid = vecScale(vecAdd(q1, q2), 0.5);
    steps.push(`(p₂ - p₁) · (d₁ × d₂) = 0 ⇒ Lines intersect at ${fmtVec(mid)} (t = ${fmtNum(t)}, s = ${fmtNum(s)}).`);
    return {
      valid: true as const,
      relation: "intersecting" as const,
      angleDeg,
      isParallel: false,
      isPerpendicular,
      shortestDistance: 0,
      intersection: mid,
      closestPoints: null as [Vec3, Vec3] | null,
      steps,
    };
  }

  steps.push(
    `Shortest distance = |(p₂ - p₁) · (d₁ × d₂)| / |d₁ × d₂| = ${fmtNum(Math.abs(vecDot(p21, cross)))} / ${fmtNum(crossNorm)} = ${fmtNum(shortestDistance)}`,
    `Closest point on L₁: ${fmtVec(q1)} (t = ${fmtNum(t)})`,
    `Closest point on L₂: ${fmtVec(q2)} (s = ${fmtNum(s)})`
  );

  return {
    valid: true as const,
    relation: "skew" as const,
    angleDeg,
    isParallel: false,
    isPerpendicular,
    shortestDistance,
    intersection: null as Vec3 | null,
    closestPoints: [q1, q2] as [Vec3, Vec3],
    steps,
  };
}

export function analyzePlanePlane(p1: Plane3D, p2: Plane3D) {
  const n1: Vec3 = { x: p1.a, y: p1.b, z: p1.c };
  const n2: Vec3 = { x: p2.a, y: p2.b, z: p2.c };
  const len1 = vecNorm(n1);
  const len2 = vecNorm(n2);
  if (len1 < EPS || len2 < EPS) {
    return { valid: false as const, error: "Plane normal vector cannot be (0, 0, 0)." };
  }

  const cross = vecCross(n1, n2);
  const crossNorm = vecNorm(cross);
  const angleDeg = acuteAngleDeg(n1, n2);
  const isPerpendicular = Math.abs(vecDot(n1, n2)) < 1e-6 * len1 * len2;

  const steps: string[] = [
    `n₁ = ${fmtVec(n1)}, |n₁| = ${fmtNum(len1)}`,
    `n₂ = ${fmtVec(n2)}, |n₂| = ${fmtNum(len2)}`,
    `n₁ · n₂ = ${fmtNum(vecDot(n1, n2))}`,
    `cos θ = |n₁ · n₂| / (|n₁| |n₂|) ⇒ θ = ${fmtNum(angleDeg)}°`,
  ];

  if (crossNorm < 1e-6 * len1 * len2) {
    // Scale p2 so normals match p1
    const k = vecDot(n1, n2) / (len2 * len2);
    const d2Scaled = p2.d * k;
    const dist = Math.abs(p1.d - d2Scaled) / len1;
    const isCoincident = dist < 1e-5;
    steps.push(
      isCoincident
        ? `Scaled equations match ⇒ Planes are coincident.`
        : `Distance = |d₁ - d₂'| / |n₁| = |${fmtNum(p1.d)} - ${fmtNum(d2Scaled)}| / ${fmtNum(len1)} = ${fmtNum(dist)}`
    );
    return {
      valid: true as const,
      relation: isCoincident ? ("coincident" as const) : ("parallel" as const),
      angleDeg,
      isParallel: true,
      isPerpendicular: false,
      distance: isCoincident ? 0 : dist,
      intersectionLine: null as Line3D | null,
      steps,
    };
  }

  // Point on line of intersection closest to origin
  const c1 = -p1.d;
  const c2 = -p2.d;
  const denom = crossNorm * crossNorm;
  const pt = vecScale(
    vecAdd(
      vecScale(vecCross(n2, cross), c1),
      vecScale(vecCross(cross, n1), c2)
    ),
    1 / denom
  );

  steps.push(
    `Line of intersection direction: d = n₁ × n₂ = ${fmtVec(cross)}`,
    `Point on intersection line: ${fmtVec(pt)}`
  );

  return {
    valid: true as const,
    relation: "intersecting" as const,
    angleDeg,
    isParallel: false,
    isPerpendicular,
    distance: 0,
    intersectionLine: { point: pt, dir: vecNormalize(cross) },
    steps,
  };
}

export function analyzeLinePlane(l: Line3D, p: Plane3D) {
  const n: Vec3 = { x: p.a, y: p.b, z: p.c };
  const nLen = vecNorm(n);
  const dLen = vecNorm(l.dir);
  if (nLen < EPS) return { valid: false as const, error: "Plane normal cannot be (0, 0, 0)." };
  if (dLen < EPS) return { valid: false as const, error: "Line direction cannot be (0, 0, 0)." };

  const dn = vecDot(l.dir, n);
  const sinTheta = Math.min(1, Math.max(0, Math.abs(dn) / (dLen * nLen)));
  const angleDeg = (Math.asin(sinTheta) * 180) / Math.PI;
  const pVal = vecDot(n, l.point) + p.d;
  const isPerpendicular = Math.abs(vecNorm(vecCross(l.dir, n))) < 1e-6 * dLen * nLen;

  const steps: string[] = [
    `d = ${fmtVec(l.dir)}, n = ${fmtVec(n)}`,
    `d · n = ${fmtNum(dn)}`,
    `sin θ = |d · n| / (|d| |n|) = ${fmtNum(sinTheta)} ⇒ θ = ${fmtNum(angleDeg)}°`,
  ];

  if (Math.abs(dn) < 1e-6 * dLen * nLen) {
    const dist = Math.abs(pVal) / nLen;
    const isLying = dist < 1e-5;
    steps.push(
      isLying
        ? `d · n = 0 and line point satisfies plane equation ⇒ Line lies inside the plane.`
        : `d · n = 0 ⇒ Line is parallel to plane at distance |ax₁+by₁+cz₁+d|/|n| = ${fmtNum(dist)}.`
    );
    return {
      valid: true as const,
      relation: isLying ? ("lying_in_plane" as const) : ("parallel" as const),
      angleDeg: 0,
      isParallel: true,
      isPerpendicular: false,
      distance: isLying ? 0 : dist,
      intersection: null as Vec3 | null,
      steps,
    };
  }

  const t = -pVal / dn;
  const intersection = vecAdd(l.point, vecScale(l.dir, t));
  steps.push(
    `t = -(n · p₁ + d) / (n · d) = -(${fmtNum(pVal)}) / (${fmtNum(dn)}) = ${fmtNum(t)}`,
    `Intersection point: ${fmtVec(intersection)}`
  );

  return {
    valid: true as const,
    relation: "intersecting" as const,
    angleDeg,
    isParallel: false,
    isPerpendicular,
    distance: 0,
    intersection,
    steps,
  };
}

/**
 * Parses a symmetric line string like "(x-1)/2 = (y+3)/-1 = z/4" or "x/1=y/2=z/3"
 */
export function parseSymmetricLine(expr: string): { ok: true; line: Line3D } | { ok: false; error: string } {
  const parts = expr.split("=").map((s) => s.trim());
  if (parts.length !== 3) {
    return { ok: false, error: "Use format: (x - x1)/a = (y - y1)/b = (z - z1)/c" };
  }
  const vars: Array<"x" | "y" | "z"> = ["x", "y", "z"];
  const point = { x: 0, y: 0, z: 0 };
  const dir = { x: 1, y: 1, z: 1 };

  for (let i = 0; i < 3; i++) {
    const v = vars[i];
    const part = parts[i].replace(/\s+/g, "");
    const re = new RegExp(`^\\(?${v}([+-]\\d*\\.?\\d+)?\\)?(?:/([+-]?\\d*\\.?\\d+))?$`, "i");
    const m = part.match(re);
    if (!m) {
      return { ok: false, error: `Could not parse "${parts[i]}" for coordinate ${v}.` };
    }
    const shift = m[1] ? Number(m[1]) : 0;
    const denom = m[2] ? Number(m[2]) : 1;
    if (!Number.isFinite(shift) || !Number.isFinite(denom) || Math.abs(denom) < EPS) {
      return { ok: false, error: `Invalid denominator for ${v} (must be non-zero).` };
    }
    point[v] = shift === 0 ? 0 : -shift;
    dir[v] = denom;
  }

  return { ok: true, line: { point, dir } };
}

/**
 * Parses plane string like "2x - 3y + z - 5 = 0" or "x + y + z = 4".
 */
export function parsePlaneString(expr: string): { ok: true; plane: Plane3D } | { ok: false; error: string } {
  const sides = expr.split("=");
  if (sides.length !== 2) {
    return { ok: false, error: "Plane equation must contain '=', e.g. 2x - y + z - 3 = 0" };
  }
  const parseSide = (s: string) => {
    const clean = s.replace(/\s+/g, "").replace(/-/g, "+-");
    const terms = clean.split("+").filter(Boolean);
    let a = 0, b = 0, c = 0, d = 0;
    for (const t of terms) {
      const m = t.match(/^([+-]?\d*\.?\d*)([xyz])?$/i);
      if (!m) throw new Error(`Invalid term "${t}" in plane equation.`);
      const coefStr = m[1];
      const coef =
        coefStr === "" || coefStr === "+"
          ? 1
          : coefStr === "-"
            ? -1
            : Number(coefStr);
      if (!Number.isFinite(coef)) throw new Error(`Invalid coefficient "${coefStr}".`);
      const v = m[2]?.toLowerCase();
      if (v === "x") a += coef;
      else if (v === "y") b += coef;
      else if (v === "z") c += coef;
      else d += coef;
    }
    return { a, b, c, d };
  };

  try {
    const lhs = parseSide(sides[0]);
    const rhs = parseSide(sides[1]);
    const plane = {
      a: lhs.a - rhs.a,
      b: lhs.b - rhs.b,
      c: lhs.c - rhs.c,
      d: lhs.d - rhs.d,
    };
    if (vecNorm({ x: plane.a, y: plane.b, z: plane.c }) < EPS) {
      return { ok: false, error: "At least one of a, b, c must be non-zero." };
    }
    return { ok: true, plane };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Invalid plane equation." };
  }
}

// ─── CONIC SECTIONS ENGINE ──────────────────────────────────────────────────

export type ConicType = "circle" | "ellipse" | "parabola" | "hyperbola";

export interface ConicParams {
  type: ConicType;
  a: number; // semi-major / radius / focal distance p (for parabola: y^2 = 4ax)
  b: number; // semi-minor (derived when locked to eccentricity)
  e: number; // eccentricity
  h: number; // center / vertex x
  k: number; // center / vertex y
  orientation: "horizontal" | "vertical";
}

export interface ConicMetrics {
  type: ConicType;
  a: number;
  b: number;
  e: number;
  c: number;
  foci: Array<{ x: number; y: number }>;
  vertices: Array<{ x: number; y: number }>;
  coVertices: Array<{ x: number; y: number }>;
  directrices: Array<{ axis: "x" | "y"; value: number }>;
  latusRectum: number;
  equation: string;
  constraintNote?: string;
}

export function computeConicMetrics(params: ConicParams): ConicMetrics {
  const { h, k, orientation } = params;
  const isH = orientation === "horizontal";
  const a = Math.max(0.25, params.a);

  if (params.type === "circle") {
    const r = a;
    const hStr = h === 0 ? "x²" : `(x ${h > 0 ? "-" : "+"} ${fmtNum(Math.abs(h), 2)})²`;
    const kStr = k === 0 ? "y²" : `(y ${k > 0 ? "-" : "+"} ${fmtNum(Math.abs(k), 2)})²`;
    return {
      type: "circle",
      a: r,
      b: r,
      e: 0,
      c: 0,
      foci: [{ x: h, y: k }],
      vertices: [
        { x: h + r, y: k },
        { x: h - r, y: k },
        { x: h, y: k + r },
        { x: h, y: k - r },
      ],
      coVertices: [],
      directrices: [],
      latusRectum: 2 * r,
      equation: `${hStr} + ${kStr} = ${fmtNum(r * r, 2)}`,
      constraintNote: "Circle requires e = 0 and a = b = radius (directrix at ∞).",
    };
  }

  if (params.type === "parabola") {
    const p = a;
    const hStr = h === 0 ? "x" : `(x ${h > 0 ? "-" : "+"} ${fmtNum(Math.abs(h), 2)})`;
    const kStr = k === 0 ? "y" : `(y ${k > 0 ? "-" : "+"} ${fmtNum(Math.abs(k), 2)})`;
    return {
      type: "parabola",
      a: p,
      b: p,
      e: 1,
      c: p,
      foci: [isH ? { x: h + p, y: k } : { x: h, y: k + p }],
      vertices: [{ x: h, y: k }],
      coVertices: [],
      directrices: [{ axis: isH ? "x" : "y", value: isH ? h - p : k - p }],
      latusRectum: Math.abs(4 * p),
      equation: isH
        ? `${kStr}² = ${fmtNum(4 * p, 2)}${hStr}`
        : `${hStr}² = ${fmtNum(4 * p, 2)}${kStr}`,
      constraintNote: "Parabola strictly enforces e = 1 (distance to focus = distance to directrix).",
    };
  }

  if (params.type === "ellipse") {
    const e = Math.min(0.97, Math.max(0.05, params.e));
    const b = a * Math.sqrt(1 - e * e);
    const c = a * e;
    const hStr = h === 0 ? "x²" : `(x ${h > 0 ? "-" : "+"} ${fmtNum(Math.abs(h), 2)})²`;
    const kStr = k === 0 ? "y²" : `(y ${k > 0 ? "-" : "+"} ${fmtNum(Math.abs(k), 2)})²`;
    return {
      type: "ellipse",
      a,
      b,
      e,
      c,
      foci: isH
        ? [{ x: h + c, y: k }, { x: h - c, y: k }]
        : [{ x: h, y: k + c }, { x: h, y: k - c }],
      vertices: isH
        ? [{ x: h + a, y: k }, { x: h - a, y: k }]
        : [{ x: h, y: k + a }, { x: h, y: k - a }],
      coVertices: isH
        ? [{ x: h, y: k + b }, { x: h, y: k - b }]
        : [{ x: h + b, y: k }, { x: h - b, y: k }],
      directrices: [
        { axis: isH ? "x" : "y", value: (isH ? h : k) + a / e },
        { axis: isH ? "x" : "y", value: (isH ? h : k) - a / e },
      ],
      latusRectum: (2 * b * b) / a,
      equation: isH
        ? `${hStr}/${fmtNum(a * a, 2)} + ${kStr}/${fmtNum(b * b, 2)} = 1`
        : `${hStr}/${fmtNum(b * b, 2)} + ${kStr}/${fmtNum(a * a, 2)} = 1`,
      constraintNote: "Ellipse enforces 0 < e < 1 and b² = a²(1 − e²).",
    };
  }

  // Hyperbola
  const e = Math.max(1.05, params.e);
  const b = a * Math.sqrt(e * e - 1);
  const c = a * e;
  const hStr = h === 0 ? "x²" : `(x ${h > 0 ? "-" : "+"} ${fmtNum(Math.abs(h), 2)})²`;
  const kStr = k === 0 ? "y²" : `(y ${k > 0 ? "-" : "+"} ${fmtNum(Math.abs(k), 2)})²`;
  return {
    type: "hyperbola",
    a,
    b,
    e,
    c,
    foci: isH
      ? [{ x: h + c, y: k }, { x: h - c, y: k }]
      : [{ x: h, y: k + c }, { x: h, y: k - c }],
    vertices: isH
      ? [{ x: h + a, y: k }, { x: h - a, y: k }]
      : [{ x: h, y: k + a }, { x: h, y: k - a }],
    coVertices: isH
      ? [{ x: h, y: k + b }, { x: h, y: k - b }]
      : [{ x: h + b, y: k }, { x: h - b, y: k }],
    directrices: [
      { axis: isH ? "x" : "y", value: (isH ? h : k) + a / e },
      { axis: isH ? "x" : "y", value: (isH ? h : k) - a / e },
    ],
    latusRectum: (2 * b * b) / a,
    equation: isH
      ? `${hStr}/${fmtNum(a * a, 2)} − ${kStr}/${fmtNum(b * b, 2)} = 1`
      : `${kStr}/${fmtNum(a * a, 2)} − ${hStr}/${fmtNum(b * b, 2)} = 1`,
    constraintNote: "Hyperbola enforces e > 1 and b² = a²(e² − 1).",
  };
}
