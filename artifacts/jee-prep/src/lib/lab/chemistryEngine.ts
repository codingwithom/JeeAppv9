/**
 * Chemistry & Solid State Calculation Engine.
 */

export function getShellCountsFromConfig(atomicNumber: number): number[] {
  // Standard shell maxima: 2, 8, 18, 32, 32, 18, 8 (subshell Aufbau fallback)
  const subshells: Array<[number, number]> = [
    [1, 2], [2, 2], [2, 6], [3, 2], [3, 6], [4, 2], [3, 10],
    [4, 6], [5, 2], [4, 10], [5, 6], [6, 2], [4, 14], [5, 10],
    [6, 6], [7, 2], [5, 14], [6, 10], [7, 6],
  ];
  const exceptions: Record<number, number[]> = {
    24: [2, 8, 13, 1],
    29: [2, 8, 18, 1],
    41: [2, 8, 18, 12, 1],
    42: [2, 8, 18, 13, 1],
    44: [2, 8, 18, 15, 1],
    45: [2, 8, 18, 16, 1],
    46: [2, 8, 18, 18],
    47: [2, 8, 18, 18, 1],
    57: [2, 8, 18, 18, 9, 2],
    58: [2, 8, 18, 19, 9, 2],
    64: [2, 8, 18, 25, 9, 2],
    78: [2, 8, 18, 32, 17, 1],
    79: [2, 8, 18, 32, 18, 1],
    89: [2, 8, 18, 32, 18, 9, 2],
    90: [2, 8, 18, 32, 18, 10, 2],
    91: [2, 8, 18, 32, 20, 9, 2],
    92: [2, 8, 18, 32, 21, 9, 2],
    93: [2, 8, 18, 32, 22, 9, 2],
    96: [2, 8, 18, 32, 25, 9, 2],
    103: [2, 8, 18, 32, 32, 8, 3],
  };
  if (exceptions[atomicNumber]) return exceptions[atomicNumber];

  const shells = [0, 0, 0, 0, 0, 0, 0];
  let rem = atomicNumber;
  for (const [n, cap] of subshells) {
    if (rem <= 0) break;
    const take = Math.min(rem, cap);
    shells[n - 1] += take;
    rem -= take;
  }
  while (shells.length > 0 && shells[shells.length - 1] === 0) shells.pop();
  return shells;
}

export function formatShellLabels(shells: number[]): Array<{ shell: string; n: number; count: number }> {
  const letters = ["K", "L", "M", "N", "O", "P", "Q"];
  return shells.map((count, idx) => ({
    shell: letters[idx] ?? `n=${idx + 1}`,
    n: idx + 1,
    count,
  }));
}

export function getValenceElectrons(group: number | null, category: string, shells: number[]): number {
  if (group !== null) {
    if (group >= 1 && group <= 2) return group;
    if (group >= 13 && group <= 18) return group - 10;
  }
  if (category === "lanthanide" || category === "actinide") return shells[shells.length - 1] ?? 2;
  return shells[shells.length - 1] ?? 0;
}

export type CrystalType = "SC" | "BCC" | "FCC" | "HCP";

export interface CrystalMetrics {
  type: CrystalType;
  name: string;
  atomsPerUnitCell: number;
  coordinationNumber: number;
  packingEfficiencyPct: number;
  voidFractionPct: number;
  radiusEdgeFormula: string;
  edgeFromRadius: (r: number) => number;
  radiusFromEdge: (a: number) => number;
  octahedralVoids: number;
  tetrahedralVoids: number;
  cOverA?: number;
  examples: string;
}

export function computeCrystalMetrics(type: CrystalType): CrystalMetrics {
  switch (type) {
    case "SC": {
      const pe = (Math.PI / 6) * 100;
      return {
        type: "SC",
        name: "Simple Cubic (Primitive)",
        atomsPerUnitCell: 1,
        coordinationNumber: 6,
        packingEfficiencyPct: pe,
        voidFractionPct: 100 - pe,
        radiusEdgeFormula: "a = 2r",
        edgeFromRadius: (r) => 2 * r,
        radiusFromEdge: (a) => a / 2,
        octahedralVoids: 0,
        tetrahedralVoids: 0,
        examples: "Polonium (α-Po)",
      };
    }
    case "BCC": {
      const pe = ((Math.PI * Math.sqrt(3)) / 8) * 100;
      return {
        type: "BCC",
        name: "Body-Centred Cubic",
        atomsPerUnitCell: 2,
        coordinationNumber: 8,
        packingEfficiencyPct: pe,
        voidFractionPct: 100 - pe,
        radiusEdgeFormula: "√3·a = 4r ⇒ r = (√3/4)a",
        edgeFromRadius: (r) => (4 * r) / Math.sqrt(3),
        radiusFromEdge: (a) => (Math.sqrt(3) * a) / 4,
        octahedralVoids: 0,
        tetrahedralVoids: 0,
        examples: "Fe (α), Cr, Na, K, W",
      };
    }
    case "FCC": {
      const pe = ((Math.PI * Math.sqrt(2)) / 6) * 100;
      return {
        type: "FCC",
        name: "Face-Centred Cubic (CCP)",
        atomsPerUnitCell: 4,
        coordinationNumber: 12,
        packingEfficiencyPct: pe,
        voidFractionPct: 100 - pe,
        radiusEdgeFormula: "√2·a = 4r ⇒ r = a/(2√2)",
        edgeFromRadius: (r) => 2 * Math.SQRT2 * r,
        radiusFromEdge: (a) => a / (2 * Math.SQRT2),
        octahedralVoids: 4,
        tetrahedralVoids: 8,
        examples: "Cu, Al, Ag, Au, Ni",
      };
    }
    case "HCP": {
      const pe = ((Math.PI * Math.sqrt(2)) / 6) * 100;
      const idealCA = Math.sqrt(8 / 3);
      return {
        type: "HCP",
        name: "Hexagonal Close-Packed (Idealized)",
        atomsPerUnitCell: 6,
        coordinationNumber: 12,
        packingEfficiencyPct: pe,
        voidFractionPct: 100 - pe,
        radiusEdgeFormula: "a = 2r, c = a√(8/3) ≈ 1.633a",
        edgeFromRadius: (r) => 2 * r,
        radiusFromEdge: (a) => a / 2,
        octahedralVoids: 6,
        tetrahedralVoids: 12,
        cOverA: idealCA,
        examples: "Mg, Zn, Ti, Co, Cd",
      };
    }
  }
}

export function computeVseprKey(bondPairs: number, lonePairs: number): string {
  return `${bondPairs + lonePairs}-${lonePairs}`;
}
