/**
 * Crystallographic Unit Cell Fractional Coordinates (centered at origin for 3D viewer).
 */
import type { CrystalType } from "@/lib/lab/chemistryEngine";

export interface LatticeAtom {
  pos: [number, number, number];
  role: "corner" | "body" | "face" | "hcp-layer";
}

export interface CrystalStructureCoords {
  type: CrystalType;
  atoms: LatticeAtom[];
  octahedralVoids: Array<[number, number, number]>;
  tetrahedralVoids: Array<[number, number, number]>;
  edges: Array<[[number, number, number], [number, number, number]]>;
}

const C = 0.5;
const CORNERS: Array<[number, number, number]> = [
  [-C, -C, -C], [C, -C, -C], [C, C, -C], [-C, C, -C],
  [-C, -C, C],  [C, -C, C],  [C, C, C],  [-C, C, C],
];

const CUBE_EDGES: Array<[[number, number, number], [number, number, number]]> = [
  [[-C, -C, -C], [C, -C, -C]], [[C, -C, -C], [C, C, -C]], [[C, C, -C], [-C, C, -C]], [[-C, C, -C], [-C, -C, -C]],
  [[-C, -C, C], [C, -C, C]],   [[C, -C, C], [C, C, C]],   [[C, C, C], [-C, C, C]],   [[-C, C, C], [-C, -C, C]],
  [[-C, -C, -C], [-C, -C, C]], [[C, -C, -C], [C, -C, C]], [[C, C, -C], [C, C, C]],   [[-C, C, -C], [-C, C, C]],
];

const FACES: Array<[number, number, number]> = [
  [C, 0, 0], [-C, 0, 0],
  [0, C, 0], [0, -C, 0],
  [0, 0, C], [0, 0, -C],
];

// FCC octahedral voids: body center + 12 edge centers
const FCC_OCTA_VOIDS: Array<[number, number, number]> = [
  [0, 0, 0],
  [C, C, 0], [C, -C, 0], [-C, C, 0], [-C, -C, 0],
  [C, 0, C], [C, 0, -C], [-C, 0, C], [-C, 0, -C],
  [0, C, C], [0, C, -C], [0, -C, C], [0, -C, -C],
];

// FCC tetrahedral voids: 8 octant centers (±1/4, ±1/4, ±1/4)
const FCC_TETRA_VOIDS: Array<[number, number, number]> = [
  [-0.25, -0.25, -0.25], [0.25, -0.25, -0.25], [0.25, 0.25, -0.25], [-0.25, 0.25, -0.25],
  [-0.25, -0.25, 0.25],  [0.25, -0.25, 0.25],  [0.25, 0.25, 0.25],  [-0.25, 0.25, 0.25],
];

// Idealized HCP hexagonal prism (a = 0.62, ideal c = a*sqrt(8/3))
function buildHcp(): CrystalStructureCoords {
  const a = 0.62;
  const c = a * Math.sqrt(8 / 3);
  const halfC = c / 2;

  const ring = (y: number): Array<[number, number, number]> =>
    Array.from({ length: 6 }, (_, i) => {
      const ang = (i * Math.PI) / 3;
      return [a * Math.cos(ang), y, a * Math.sin(ang)];
    });

  const bot = ring(-halfC);
  const top = ring(halfC);

  const mid: Array<[number, number, number]> = [0, 1, 2].map((i) => {
    const ang = (i * 2 * Math.PI) / 3 + Math.PI / 6;
    const r = a / Math.sqrt(3);
    return [r * Math.cos(ang), 0, r * Math.sin(ang)];
  });

  const atoms: LatticeAtom[] = [
    ...bot.map((pos) => ({ pos, role: "corner" as const })),
    ...top.map((pos) => ({ pos, role: "corner" as const })),
    { pos: [0, -halfC, 0], role: "face" },
    { pos: [0, halfC, 0], role: "face" },
    ...mid.map((pos) => ({ pos, role: "hcp-layer" as const })),
  ];

  const edges: Array<[[number, number, number], [number, number, number]]> = [];
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    edges.push([bot[i], bot[j]]);
    edges.push([top[i], top[j]]);
    edges.push([bot[i], top[i]]);
  }

  const octa: Array<[number, number, number]> = [0, 1, 2].map((i) => {
    const ang = (i * 2 * Math.PI) / 3 + Math.PI / 2;
    const r = a / Math.sqrt(3);
    return [r * Math.cos(ang), halfC * 0.5, r * Math.sin(ang)];
  });
  const tetra: Array<[number, number, number]> = [
    ...mid.map(([x, , z]): [number, number, number] => [x, halfC * 0.72, z]),
    ...mid.map(([x, , z]): [number, number, number] => [x, -halfC * 0.72, z]),
  ];

  return { type: "HCP", atoms, octahedralVoids: octa, tetrahedralVoids: tetra, edges };
}

export function getCrystalCoords(type: CrystalType): CrystalStructureCoords {
  if (type === "SC") {
    return {
      type: "SC",
      atoms: CORNERS.map((pos) => ({ pos, role: "corner" })),
      octahedralVoids: [],
      tetrahedralVoids: [],
      edges: CUBE_EDGES,
    };
  }
  if (type === "BCC") {
    return {
      type: "BCC",
      atoms: [
        ...CORNERS.map((pos) => ({ pos, role: "corner" as const })),
        { pos: [0, 0, 0], role: "body" },
      ],
      octahedralVoids: [],
      tetrahedralVoids: [],
      edges: CUBE_EDGES,
    };
  }
  if (type === "FCC") {
    return {
      type: "FCC",
      atoms: [
        ...CORNERS.map((pos) => ({ pos, role: "corner" as const })),
        ...FACES.map((pos) => ({ pos, role: "face" as const })),
      ],
      octahedralVoids: FCC_OCTA_VOIDS,
      tetrahedralVoids: FCC_TETRA_VOIDS,
      edges: CUBE_EDGES,
    };
  }
  return buildHcp();
}
