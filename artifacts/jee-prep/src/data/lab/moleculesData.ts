/**
 * Verified VSEPR Geometries & Common JEE Molecules.
 */

export interface VseprGeometrySpec {
  electronDomains: number;
  bondPairs: number;
  lonePairs: number;
  domainGeometry: string;
  molecularGeometry: string;
  hybridization: string;
  idealAngle: string;
  bondDirs: Array<[number, number, number]>;
  loneDirs: Array<[number, number, number]>;
  explanation: string;
}

const TET = 1 / Math.sqrt(3);
const SQRT3_2 = Math.sqrt(3) / 2;

export const VSEPR_GEOMETRIES: Record<string, VseprGeometrySpec> = {
  "2-0": {
    electronDomains: 2, bondPairs: 2, lonePairs: 0,
    domainGeometry: "Linear", molecularGeometry: "Linear", hybridization: "sp",
    idealAngle: "180°",
    bondDirs: [[1, 0, 0], [-1, 0, 0]],
    loneDirs: [],
    explanation: "Two bonding regions arrange opposite each other at 180° to minimize electrostatic repulsion.",
  },
  "3-0": {
    electronDomains: 3, bondPairs: 3, lonePairs: 0,
    domainGeometry: "Trigonal planar", molecularGeometry: "Trigonal planar", hybridization: "sp²",
    idealAngle: "120°",
    bondDirs: [[0, 1, 0], [SQRT3_2, -0.5, 0], [-SQRT3_2, -0.5, 0]],
    loneDirs: [],
    explanation: "Three equivalent electron pairs occupy the corners of an equilateral triangle in one plane (120°).",
  },
  "3-1": {
    electronDomains: 3, bondPairs: 2, lonePairs: 1,
    domainGeometry: "Trigonal planar", molecularGeometry: "Bent (V-shaped)", hybridization: "sp²",
    idealAngle: "< 120° (~119° in SO₂)",
    bondDirs: [[SQRT3_2, -0.5, 0], [-SQRT3_2, -0.5, 0]],
    loneDirs: [[0, 1, 0]],
    explanation: "The lone pair occupies more angular space than a bonding pair (lp–bp > bp–bp repulsion), compressing the bond angle below 120°.",
  },
  "4-0": {
    electronDomains: 4, bondPairs: 4, lonePairs: 0,
    domainGeometry: "Tetrahedral", molecularGeometry: "Tetrahedral", hybridization: "sp³",
    idealAngle: "109.5°",
    bondDirs: [[TET, TET, TET], [TET, -TET, -TET], [-TET, TET, -TET], [-TET, -TET, TET]],
    loneDirs: [],
    explanation: "Four bonding pairs point to the vertices of a regular tetrahedron for symmetric 3D repulsion (109.5°).",
  },
  "4-1": {
    electronDomains: 4, bondPairs: 3, lonePairs: 1,
    domainGeometry: "Tetrahedral", molecularGeometry: "Trigonal pyramidal", hybridization: "sp³",
    idealAngle: "< 109.5° (~107° in NH₃)",
    bondDirs: [[0.94, -0.34, 0], [-0.47, -0.34, 0.815], [-0.47, -0.34, -0.815]],
    loneDirs: [[0, 1, 0]],
    explanation: "One lone pair pushes the three bonding pairs together (lp–bp > bp–bp), reducing the bond angle from 109.5° to ~107° in NH₃.",
  },
  "4-2": {
    electronDomains: 4, bondPairs: 2, lonePairs: 2,
    domainGeometry: "Tetrahedral", molecularGeometry: "Bent (Angular)", hybridization: "sp³",
    idealAngle: "< 109.5° (~104.5° in H₂O)",
    bondDirs: [[0.79, -0.61, 0], [-0.79, -0.61, 0]],
    loneDirs: [[0, 0.58, 0.81], [0, 0.58, -0.81]],
    explanation: "Two lone pairs create strong lp–lp and lp–bp repulsions, compressing the H–O–H bond angle to ~104.5°.",
  },
  "5-0": {
    electronDomains: 5, bondPairs: 5, lonePairs: 0,
    domainGeometry: "Trigonal bipyramidal", molecularGeometry: "Trigonal bipyramidal", hybridization: "sp³d",
    idealAngle: "90° (axial) & 120° (equatorial)",
    bondDirs: [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-0.5, 0, SQRT3_2], [-0.5, 0, -SQRT3_2]],
    loneDirs: [],
    explanation: "Three equatorial bonds lie in a plane at 120°; two axial bonds sit perpendicular at 90°. Axial bonds are slightly longer due to three 90° repulsions.",
  },
  "5-1": {
    electronDomains: 5, bondPairs: 4, lonePairs: 1,
    domainGeometry: "Trigonal bipyramidal", molecularGeometry: "See-saw", hybridization: "sp³d",
    idealAngle: "< 90° & < 120°",
    bondDirs: [[0, 1, 0], [0, -1, 0], [-0.5, 0, SQRT3_2], [-0.5, 0, -SQRT3_2]],
    loneDirs: [[1, 0, 0]],
    explanation: "Lone pairs prefer equatorial positions (only two 90° interactions instead of three), giving a see-saw shape (e.g., SF₄).",
  },
  "5-2": {
    electronDomains: 5, bondPairs: 3, lonePairs: 2,
    domainGeometry: "Trigonal bipyramidal", molecularGeometry: "T-shaped", hybridization: "sp³d",
    idealAngle: "< 90° (~87.5° in ClF₃)",
    bondDirs: [[0, 1, 0], [0, -1, 0], [1, 0, 0]],
    loneDirs: [[-0.5, 0, SQRT3_2], [-0.5, 0, -SQRT3_2]],
    explanation: "Both lone pairs occupy equatorial positions, yielding a slightly bent T-shape (e.g., ClF₃).",
  },
  "5-3": {
    electronDomains: 5, bondPairs: 2, lonePairs: 3,
    domainGeometry: "Trigonal bipyramidal", molecularGeometry: "Linear", hybridization: "sp³d",
    idealAngle: "180°",
    bondDirs: [[0, 1, 0], [0, -1, 0]],
    loneDirs: [[1, 0, 0], [-0.5, 0, SQRT3_2], [-0.5, 0, -SQRT3_2]],
    explanation: "All three lone pairs sit symmetrically in the equatorial plane at 120°, leaving the two bonded atoms perfectly linear at 180° (e.g., XeF₂, I₃⁻).",
  },
  "6-0": {
    electronDomains: 6, bondPairs: 6, lonePairs: 0,
    domainGeometry: "Octahedral", molecularGeometry: "Octahedral", hybridization: "sp³d²",
    idealAngle: "90°",
    bondDirs: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
    loneDirs: [],
    explanation: "Six equivalent bonding pairs point along ±x, ±y, ±z at 90° to one another (regular octahedron).",
  },
  "6-1": {
    electronDomains: 6, bondPairs: 5, lonePairs: 1,
    domainGeometry: "Octahedral", molecularGeometry: "Square pyramidal", hybridization: "sp³d²",
    idealAngle: "< 90° (~84.8° in BrF₅)",
    bondDirs: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]],
    loneDirs: [[0, -1, 0]],
    explanation: "One lone pair pushes the four equatorial bonds slightly away from it, yielding a square pyramid.",
  },
  "6-2": {
    electronDomains: 6, bondPairs: 4, lonePairs: 2,
    domainGeometry: "Octahedral", molecularGeometry: "Square planar", hybridization: "sp³d²",
    idealAngle: "90°",
    bondDirs: [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]],
    loneDirs: [[0, 1, 0], [0, -1, 0]],
    explanation: "Two lone pairs sit opposite each other (180° apart) to minimize lp–lp repulsion, placing all four bonded atoms in one square plane (e.g., XeF₄).",
  },
};

export interface MoleculePreset {
  formula: string;
  name: string;
  centralAtom: string;
  outerAtom: string;
  centralColor: string;
  outerColor: string;
  bondPairs: number;
  lonePairs: number;
  actualAngle: string;
  polar: boolean;
  dipoleVector: [number, number, number] | null; // net molecular dipole direction
  dipoleNote: string;
}

export const MOLECULE_PRESETS: MoleculePreset[] = [
  { formula: "BeCl₂", name: "Beryllium Chloride", centralAtom: "Be", outerAtom: "Cl", centralColor: "#a3e635", outerColor: "#22c55e", bondPairs: 2, lonePairs: 0, actualAngle: "180° (gas phase)", polar: false, dipoleVector: null, dipoleNote: "Non-polar (μ = 0): two equal opposing Be–Cl dipoles cancel." },
  { formula: "BF₃", name: "Boron Trifluoride", centralAtom: "B", outerAtom: "F", centralColor: "#f59e0b", outerColor: "#84cc16", bondPairs: 3, lonePairs: 0, actualAngle: "120°", polar: false, dipoleVector: null, dipoleNote: "Non-polar (μ = 0): three symmetric B–F bond dipoles sum to zero." },
  { formula: "CH₄", name: "Methane", centralAtom: "C", outerAtom: "H", centralColor: "#64748b", outerColor: "#e2e8f0", bondPairs: 4, lonePairs: 0, actualAngle: "109.5°", polar: false, dipoleVector: null, dipoleNote: "Non-polar (μ = 0): symmetric tetrahedral cancellation." },
  { formula: "NH₃", name: "Ammonia", centralAtom: "N", outerAtom: "H", centralColor: "#3b82f6", outerColor: "#e2e8f0", bondPairs: 3, lonePairs: 1, actualAngle: "107.0°", polar: true, dipoleVector: [0, 1, 0], dipoleNote: "Polar (μ ≈ 1.47 D): bond dipoles and lone-pair dipole reinforce upward toward N." },
  { formula: "H₂O", name: "Water", centralAtom: "O", outerAtom: "H", centralColor: "#ef4444", outerColor: "#e2e8f0", bondPairs: 2, lonePairs: 2, actualAngle: "104.5°", polar: true, dipoleVector: [0, 1, 0], dipoleNote: "Polar (μ ≈ 1.85 D): bent geometry prevents cancellation of O–H dipoles." },
  { formula: "PCl₅", name: "Phosphorus Pentachloride", centralAtom: "P", outerAtom: "Cl", centralColor: "#f97316", outerColor: "#22c55e", bondPairs: 5, lonePairs: 0, actualAngle: "90° / 120°", polar: false, dipoleVector: null, dipoleNote: "Non-polar (μ = 0): axial dipoles cancel and equatorial dipoles cancel." },
  { formula: "SF₆", name: "Sulfur Hexafluoride", centralAtom: "S", outerAtom: "F", centralColor: "#eab308", outerColor: "#84cc16", bondPairs: 6, lonePairs: 0, actualAngle: "90°", polar: false, dipoleVector: null, dipoleNote: "Non-polar (μ = 0): perfectly symmetric octahedron." },
  { formula: "XeF₂", name: "Xenon Difluoride", centralAtom: "Xe", outerAtom: "F", centralColor: "#06b6d4", outerColor: "#84cc16", bondPairs: 2, lonePairs: 3, actualAngle: "180°", polar: false, dipoleVector: null, dipoleNote: "Non-polar (μ = 0): two axial Xe–F dipoles cancel across Xe." },
  { formula: "XeF₄", name: "Xenon Tetrafluoride", centralAtom: "Xe", outerAtom: "F", centralColor: "#06b6d4", outerColor: "#84cc16", bondPairs: 4, lonePairs: 2, actualAngle: "90°", polar: false, dipoleVector: null, dipoleNote: "Non-polar (μ = 0): four planar Xe–F dipoles cancel pairwise." },
];
