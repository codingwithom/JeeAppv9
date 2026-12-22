import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  compileExpression,
  differentiateAst,
  evaluateAst,
  parseExpression,
  simpsonIntegral,
  findRoots,
  findCriticalPoints,
} from "../mathEngine.ts";
import {
  analyzeLineLine,
  analyzePlanePlane,
  analyzeLinePlane,
  parseSymmetricLine,
  parsePlaneString,
  computeConicMetrics,
} from "../geometryEngine.ts";
import {
  computeProjectileMetrics,
  computeOptics,
  computeOrganPipe,
  solveCircuitGraph,
} from "../physicsEngine.ts";
import {
  computeCrystalMetrics,
  getShellCountsFromConfig,
} from "../chemistryEngine.ts";

describe("mathEngine", () => {
  it("parses implicit multiplication and standard precedence safely", () => {
    const c = compileExpression("2x^2 - 3x + 1");
    assert.equal(c.ok, true);
    assert.equal(c.fn!(2), 3);
    assert.equal(c.fn!(0), 1);

    const neg = compileExpression("-x^2");
    assert.equal(neg.fn!(3), -9);
  });

  it("handles sin(x)/x near zero and invalid expressions", () => {
    const c = compileExpression("sin(x)/x");
    assert.equal(c.ok, true);
    assert.ok(Math.abs(c.fn!(1e-6) - 1) < 1e-6);
    assert.ok(Number.isNaN(c.fn!(0)));

    const bad = compileExpression("alert(1)");
    assert.equal(bad.ok, false);
  });

  it("computes symbolic derivative accurately", () => {
    const p = parseExpression("x^3 - 3x");
    assert.equal(p.ok, true);
    const d = differentiateAst(p.ast!);
    assert.ok(d !== null);
    assert.ok(Math.abs(evaluateAst(d!, 2) - 9) < 1e-9);
    assert.ok(Math.abs(evaluateAst(d!, 1) - 0) < 1e-9);
  });

  it("computes definite integrals via Simpson's rule", () => {
    const sq = compileExpression("x^2").fn!;
    const res = simpsonIntegral(sq, 0, 3);
    assert.equal(res.valid, true);
    assert.ok(Math.abs(res.value - 9) < 1e-6);
  });

  it("finds roots and critical points of x^3 - 3x", () => {
    const f = compileExpression("x^3 - 3x").fn!;
    const df = compileExpression("3x^2 - 3").fn!;
    const roots = findRoots(f, -3, 3);
    assert.equal(roots.length, 3);
    assert.ok(Math.abs(roots[1]) < 0.02);

    const crits = findCriticalPoints(f, df, -3, 3);
    assert.equal(crits.length, 2);
    assert.equal(crits[0].kind, "local_max");
    assert.equal(crits[1].kind, "local_min");
  });
});

describe("geometryEngine", () => {
  it("computes exact skew-line shortest distance", () => {
    const l1 = { point: { x: 0, y: 0, z: 0 }, dir: { x: 1, y: 0, z: 0 } };
    const l2 = { point: { x: 0, y: 0, z: 5 }, dir: { x: 0, y: 1, z: 0 } };
    const r = analyzeLineLine(l1, l2);
    assert.equal(r.valid, true);
    assert.equal(r.relation, "skew");
    assert.ok(Math.abs(r.shortestDistance! - 5) < 1e-6);
    assert.equal(r.isPerpendicular, true);
    assert.ok(Math.abs(r.angleDeg! - 90) < 1e-6);
  });

  it("computes distance between parallel planes", () => {
    const p1 = { a: 2, b: -1, c: 2, d: -3 };
    const p2 = { a: 4, b: -2, c: 4, d: 6 }; // equivalent to 2x-y+2z+3=0 => dist = 6/3 = 2
    const r = analyzePlanePlane(p1, p2);
    assert.equal(r.valid, true);
    assert.equal(r.relation, "parallel");
    assert.ok(Math.abs(r.distance! - 2) < 1e-6);
  });

  it("parses symmetric line and plane strings", () => {
    const l = parseSymmetricLine("(x-1)/2 = (y+3)/-1 = z/4");
    assert.equal(l.ok, true);
    assert.deepEqual(l.line!.point, { x: 1, y: -3, z: 0 });
    assert.deepEqual(l.line!.dir, { x: 2, y: -1, z: 4 });

    const p = parsePlaneString("2x - 3y + z = 5");
    assert.equal(p.ok, true);
    assert.deepEqual(p.plane, { a: 2, b: -3, c: 1, d: -5 });

    const lp = analyzeLinePlane(l.line!, p.plane!);
    assert.equal(lp.valid, true);
  });

  it("enforces conic parameter constraints", () => {
    const c = computeConicMetrics({ type: "circle", a: 3, b: 99, e: 0.9, h: 0, k: 0, orientation: "horizontal" });
    assert.equal(c.e, 0);
    assert.equal(c.b, 3);

    const el = computeConicMetrics({ type: "ellipse", a: 5, b: 1, e: 0.6, h: 0, k: 0, orientation: "horizontal" });
    assert.ok(Math.abs(el.b - 4) < 1e-6);
    assert.ok(Math.abs(el.c - 3) < 1e-6);

    const pa = computeConicMetrics({ type: "parabola", a: 2, b: 1, e: 0.4, h: 0, k: 0, orientation: "horizontal" });
    assert.equal(pa.e, 1);
    assert.equal(pa.latusRectum, 8);

    const hy = computeConicMetrics({ type: "hyperbola", a: 3, b: 1, e: 5 / 3, h: 0, k: 0, orientation: "horizontal" });
    assert.ok(Math.abs(hy.b - 4) < 1e-6);
  });
});

describe("physicsEngine", () => {
  it("computes projectile motion for zero and non-zero initial height", () => {
    const m0 = computeProjectileMetrics({ u: 20, angleDeg: 30, g: 10, h0: 0 });
    assert.ok(Math.abs(m0.timeOfFlight - 2) < 1e-6);
    assert.ok(Math.abs(m0.maxHeight - 5) < 1e-6);
    assert.ok(Math.abs(m0.range - 20 * Math.sqrt(3)) < 1e-6);

    const mh = computeProjectileMetrics({ u: 10, angleDeg: 0, g: 10, h0: 20 });
    assert.ok(Math.abs(mh.timeOfFlight - 2) < 1e-6);
    assert.ok(Math.abs(mh.range - 20) < 1e-6);
  });

  it("applies Cartesian sign convention in Ray Optics", () => {
    // Concave mirror f=-10, u=-20 => v=-20, m=-1 (real, inverted, same size)
    const r = computeOptics({ element: "concave_mirror", objectDist: 20, focalLength: 10, objectHeight: 4 });
    assert.equal(r.atInfinity, false);
    assert.ok(Math.abs(r.v! + 20) < 1e-6);
    assert.ok(Math.abs(r.m! + 1) < 1e-6);
    assert.equal(r.nature, "real");
    assert.equal(r.orientation, "inverted");
    assert.equal(r.size, "same");

    // Object at focus => infinity
    const inf = computeOptics({ element: "convex_lens", objectDist: 15, focalLength: 15, objectHeight: 3 });
    assert.equal(inf.atInfinity, true);
    assert.equal(inf.nature, "at_infinity");
  });

  it("computes open and closed organ pipe harmonics", () => {
    const open = computeOrganPipe("open", 1, 340, 2);
    assert.equal(open.harmonic, 2);
    assert.ok(Math.abs(open.frequencyHz - 340) < 1e-6);

    const closed = computeOrganPipe("closed", 1, 340, 2);
    assert.equal(closed.harmonic, 3);
    assert.ok(Math.abs(closed.frequencyHz - 255) < 1e-6);
  });

  it("solves series and parallel circuits via MNA", () => {
    // Series: 12V battery, 4Ω + 2Ω = 6Ω => I = 2A
    const s = solveCircuitGraph([
      { id: "V1", type: "battery", nodeA: "n1", nodeB: "n0", value: 12 },
      { id: "R1", type: "resistor", nodeA: "n1", nodeB: "n2", value: 4 },
      { id: "R2", type: "resistor", nodeA: "n2", nodeB: "n0", value: 2 },
    ]);
    assert.equal(s.ok, true);
    assert.ok(Math.abs(s.totalCurrent - 2) < 1e-3);
    assert.ok(Math.abs(s.equivalentResistance! - 6) < 1e-3);
    assert.ok(Math.abs(s.components.R1.voltageDrop - 8) < 1e-3);

    // Parallel: 12V battery, 6Ω || 3Ω = 2Ω => I = 6A + capacitor 10µF => Q = 120µC
    const p = solveCircuitGraph([
      { id: "V1", type: "battery", nodeA: "n1", nodeB: "n0", value: 12 },
      { id: "R1", type: "resistor", nodeA: "n1", nodeB: "n0", value: 6 },
      { id: "R2", type: "resistor", nodeA: "n1", nodeB: "n0", value: 3 },
      { id: "C1", type: "capacitor", nodeA: "n1", nodeB: "n0", value: 10 },
    ]);
    assert.equal(p.ok, true);
    assert.ok(Math.abs(p.totalCurrent - 6) < 1e-3);
    assert.ok(Math.abs(p.equivalentResistance! - 2) < 1e-3);
    assert.ok(Math.abs(p.components.C1.chargeMicroC! - 120) < 1e-3);
  });
});

describe("chemistryEngine", () => {
  it("computes accurate electron shell distributions including exceptions", () => {
    assert.deepEqual(getShellCountsFromConfig(6), [2, 4]);
    assert.deepEqual(getShellCountsFromConfig(24), [2, 8, 13, 1]); // Cr
    assert.deepEqual(getShellCountsFromConfig(29), [2, 8, 18, 1]); // Cu
    assert.deepEqual(getShellCountsFromConfig(79), [2, 8, 18, 32, 18, 1]); // Au
  });

  it("computes crystal lattice packing efficiencies", () => {
    assert.ok(Math.abs(computeCrystalMetrics("SC").packingEfficiencyPct - 52.36) < 0.05);
    assert.ok(Math.abs(computeCrystalMetrics("BCC").packingEfficiencyPct - 68.02) < 0.05);
    assert.ok(Math.abs(computeCrystalMetrics("FCC").packingEfficiencyPct - 74.05) < 0.05);
    assert.equal(computeCrystalMetrics("FCC").tetrahedralVoids, 8);
    assert.equal(computeCrystalMetrics("FCC").octahedralVoids, 4);
    assert.equal(computeCrystalMetrics("HCP").atomsPerUnitCell, 6);
  });
});
