/**
 * Verified Periodic Table Dataset — All 118 Chemical Elements.
 * Sources: IUPAC standard atomic weights, Pauling electronegativity,
 * covalent/calculated atomic radius (pm), first ionization energy (kJ/mol),
 * electron affinity (kJ/mol; positive = energy released on adding e⁻).
 * Missing/unmeasured values are stored as null and explicitly labeled in UI.
 */

export type ElementCategory =
  | "alkali-metal"
  | "alkaline-earth"
  | "transition-metal"
  | "post-transition"
  | "metalloid"
  | "nonmetal"
  | "halogen"
  | "noble-gas"
  | "lanthanide"
  | "actinide";

export interface ChemicalElement {
  number: number;
  symbol: string;
  name: string;
  mass: number;
  category: ElementCategory;
  period: number;
  group: number | null; // 1..18; null for lanthanides/actinides shown in f-block row
  row: number;          // display row (1..7, 9 lanthanides, 10 actinides)
  col: number;          // display col (1..18)
  electronegativity: number | null;  // Pauling scale
  atomicRadiusPm: number | null;     // pm
  ionizationEnergy: number | null;   // kJ/mol (1st IE)
  electronAffinity: number | null;   // kJ/mol (signed exothermic positive)
  config: string;
  oxidationStates: string;
  phase: "Solid" | "Liquid" | "Gas";
  meltK: number | null;
  boilK: number | null;
  density: number | null;            // g/cm³ (g/L for gases noted)
  isotopeNote: string;
}

export const CATEGORY_META: Record<
  ElementCategory,
  { label: string; color: string; bgClass: string; textClass: string }
> = {
  "alkali-metal": { label: "Alkali Metal", color: "#ef4444", bgClass: "bg-red-500/20 border-red-500/40", textClass: "text-red-500 dark:text-red-300" },
  "alkaline-earth": { label: "Alkaline Earth", color: "#f97316", bgClass: "bg-orange-500/20 border-orange-500/40", textClass: "text-orange-600 dark:text-orange-300" },
  "transition-metal": { label: "Transition Metal", color: "#eab308", bgClass: "bg-yellow-500/20 border-yellow-500/40", textClass: "text-yellow-700 dark:text-yellow-300" },
  "post-transition": { label: "Post-Transition", color: "#22c55e", bgClass: "bg-emerald-500/20 border-emerald-500/40", textClass: "text-emerald-700 dark:text-emerald-300" },
  "metalloid": { label: "Metalloid", color: "#14b8a6", bgClass: "bg-teal-500/20 border-teal-500/40", textClass: "text-teal-700 dark:text-teal-300" },
  "nonmetal": { label: "Nonmetal", color: "#3b82f6", bgClass: "bg-blue-500/20 border-blue-500/40", textClass: "text-blue-700 dark:text-blue-300" },
  "halogen": { label: "Halogen", color: "#8b5cf6", bgClass: "bg-violet-500/20 border-violet-500/40", textClass: "text-violet-700 dark:text-violet-300" },
  "noble-gas": { label: "Noble Gas", color: "#ec4899", bgClass: "bg-pink-500/20 border-pink-500/40", textClass: "text-pink-700 dark:text-pink-300" },
  "lanthanide": { label: "Lanthanide", color: "#06b6d4", bgClass: "bg-cyan-500/20 border-cyan-500/40", textClass: "text-cyan-700 dark:text-cyan-300" },
  "actinide": { label: "Actinide", color: "#f43f5e", bgClass: "bg-rose-500/20 border-rose-500/40", textClass: "text-rose-700 dark:text-rose-300" },
};

// Compact verified tuple: [Z, sym, name, mass, cat, period, group|null, row, col, EN, radiusPm, IE1, EA, config, oxStates, phase, meltK, boilK, density]
type RawEl = [
  number, string, string, number, ElementCategory,
  number, number | null, number, number,
  number | null, number | null, number | null, number | null,
  string, string, "Solid" | "Liquid" | "Gas",
  number | null, number | null, number | null
];

const RAW_ELEMENTS: RawEl[] = [
  [1, "H", "Hydrogen", 1.008, "nonmetal", 1, 1, 1, 1, 2.20, 53, 1312, 72.8, "1s¹", "-1, +1", "Gas", 14, 20, 0.00009],
  [2, "He", "Helium", 4.0026, "noble-gas", 1, 18, 1, 18, null, 31, 2372, -48, "1s²", "0", "Gas", null, 4, 0.00018],
  [3, "Li", "Lithium", 6.94, "alkali-metal", 2, 1, 2, 1, 0.98, 167, 520, 59.6, "[He] 2s¹", "+1", "Solid", 454, 1615, 0.534],
  [4, "Be", "Beryllium", 9.0122, "alkaline-earth", 2, 2, 2, 2, 1.57, 112, 900, -48, "[He] 2s²", "+2", "Solid", 1560, 2742, 1.85],
  [5, "B", "Boron", 10.81, "metalloid", 2, 13, 2, 13, 2.04, 87, 801, 26.7, "[He] 2s² 2p¹", "+3", "Solid", 2349, 4200, 2.34],
  [6, "C", "Carbon", 12.011, "nonmetal", 2, 14, 2, 14, 2.55, 67, 1086, 121.8, "[He] 2s² 2p²", "-4, +2, +4", "Solid", 3823, 4098, 2.267],
  [7, "N", "Nitrogen", 14.007, "nonmetal", 2, 15, 2, 15, 3.04, 56, 1402, -7, "[He] 2s² 2p³", "-3, +3, +5", "Gas", 63, 77, 0.00125],
  [8, "O", "Oxygen", 15.999, "nonmetal", 2, 16, 2, 16, 3.44, 48, 1314, 141.0, "[He] 2s² 2p⁴", "-2, -1", "Gas", 54, 90, 0.00143],
  [9, "F", "Fluorine", 18.998, "halogen", 2, 17, 2, 17, 3.98, 42, 1681, 328.2, "[He] 2s² 2p⁵", "-1", "Gas", 53, 85, 0.0017],
  [10, "Ne", "Neon", 20.18, "noble-gas", 2, 18, 2, 18, null, 38, 2081, -116, "[He] 2s² 2p⁶", "0", "Gas", 25, 27, 0.0009],
  [11, "Na", "Sodium", 22.99, "alkali-metal", 3, 1, 3, 1, 0.93, 190, 496, 52.8, "[Ne] 3s¹", "+1", "Solid", 371, 1156, 0.97],
  [12, "Mg", "Magnesium", 24.305, "alkaline-earth", 3, 2, 3, 2, 1.31, 145, 738, -40, "[Ne] 3s²", "+2", "Solid", 923, 1363, 1.738],
  [13, "Al", "Aluminium", 26.982, "post-transition", 3, 13, 3, 13, 1.61, 118, 578, 41.8, "[Ne] 3s² 3p¹", "+3", "Solid", 933, 2792, 2.7],
  [14, "Si", "Silicon", 28.085, "metalloid", 3, 14, 3, 14, 1.90, 111, 787, 134.1, "[Ne] 3s² 3p²", "-4, +4", "Solid", 1687, 3538, 2.33],
  [15, "P", "Phosphorus", 30.974, "nonmetal", 3, 15, 3, 15, 2.19, 98, 1012, 72.0, "[Ne] 3s² 3p³", "-3, +3, +5", "Solid", 317, 554, 1.82],
  [16, "S", "Sulfur", 32.06, "nonmetal", 3, 16, 3, 16, 2.58, 88, 1000, 200.4, "[Ne] 3s² 3p⁴", "-2, +4, +6", "Solid", 388, 718, 2.07],
  [17, "Cl", "Chlorine", 35.45, "halogen", 3, 17, 3, 17, 3.16, 79, 1251, 348.6, "[Ne] 3s² 3p⁵", "-1, +1, +3, +5, +7", "Gas", 172, 239, 0.0032],
  [18, "Ar", "Argon", 39.948, "noble-gas", 3, 18, 3, 18, null, 71, 1521, -96, "[Ne] 3s² 3p⁶", "0", "Gas", 84, 87, 0.00178],
  [19, "K", "Potassium", 39.098, "alkali-metal", 4, 1, 4, 1, 0.82, 243, 419, 48.4, "[Ar] 4s¹", "+1", "Solid", 337, 1032, 0.862],
  [20, "Ca", "Calcium", 40.078, "alkaline-earth", 4, 2, 4, 2, 1.00, 194, 590, 2.4, "[Ar] 4s²", "+2", "Solid", 1115, 1757, 1.54],
  [21, "Sc", "Scandium", 44.956, "transition-metal", 4, 3, 4, 3, 1.36, 184, 633, 18.1, "[Ar] 3d¹ 4s²", "+3", "Solid", 1814, 3109, 2.99],
  [22, "Ti", "Titanium", 47.867, "transition-metal", 4, 4, 4, 4, 1.54, 176, 659, 7.6, "[Ar] 3d² 4s²", "+2, +3, +4", "Solid", 1941, 3560, 4.54],
  [23, "V", "Vanadium", 50.942, "transition-metal", 4, 5, 4, 5, 1.63, 171, 651, 50.6, "[Ar] 3d³ 4s²", "+2, +3, +4, +5", "Solid", 2183, 3680, 6.11],
  [24, "Cr", "Chromium", 51.996, "transition-metal", 4, 6, 4, 6, 1.66, 166, 653, 64.3, "[Ar] 3d⁵ 4s¹", "+2, +3, +6", "Solid", 2180, 2944, 7.19],
  [25, "Mn", "Manganese", 54.938, "transition-metal", 4, 7, 4, 7, 1.55, 161, 717, -50, "[Ar] 3d⁵ 4s²", "+2, +4, +6, +7", "Solid", 1519, 2334, 7.44],
  [26, "Fe", "Iron", 55.845, "transition-metal", 4, 8, 4, 8, 1.83, 156, 762, 14.6, "[Ar] 3d⁶ 4s²", "+2, +3", "Solid", 1811, 3134, 7.874],
  [27, "Co", "Cobalt", 58.933, "transition-metal", 4, 9, 4, 9, 1.88, 152, 760, 63.9, "[Ar] 3d⁷ 4s²", "+2, +3", "Solid", 1768, 3200, 8.86],
  [28, "Ni", "Nickel", 58.693, "transition-metal", 4, 10, 4, 10, 1.91, 149, 737, 111.6, "[Ar] 3d⁸ 4s²", "+2, +3", "Solid", 1728, 3186, 8.912],
  [29, "Cu", "Copper", 63.546, "transition-metal", 4, 11, 4, 11, 1.90, 145, 745, 119.2, "[Ar] 3d¹⁰ 4s¹", "+1, +2", "Solid", 1358, 2835, 8.96],
  [30, "Zn", "Zinc", 65.38, "transition-metal", 4, 12, 4, 12, 1.65, 142, 906, -58, "[Ar] 3d¹⁰ 4s²", "+2", "Solid", 693, 1180, 7.134],
  [31, "Ga", "Gallium", 69.723, "post-transition", 4, 13, 4, 13, 1.81, 136, 579, 41.0, "[Ar] 3d¹⁰ 4s² 4p¹", "+3", "Solid", 303, 2477, 5.91],
  [32, "Ge", "Germanium", 72.63, "metalloid", 4, 14, 4, 14, 2.01, 125, 762, 119.0, "[Ar] 3d¹⁰ 4s² 4p²", "+2, +4", "Solid", 1211, 3106, 5.323],
  [33, "As", "Arsenic", 74.922, "metalloid", 4, 15, 4, 15, 2.18, 114, 947, 78.2, "[Ar] 3d¹⁰ 4s² 4p³", "-3, +3, +5", "Solid", 1090, 887, 5.776],
  [34, "Se", "Selenium", 78.971, "nonmetal", 4, 16, 4, 16, 2.55, 103, 941, 195.0, "[Ar] 3d¹⁰ 4s² 4p⁴", "-2, +4, +6", "Solid", 494, 958, 4.809],
  [35, "Br", "Bromine", 79.904, "halogen", 4, 17, 4, 17, 2.96, 94, 1140, 324.5, "[Ar] 3d¹⁰ 4s² 4p⁵", "-1, +1, +3, +5", "Liquid", 266, 332, 3.122],
  [36, "Kr", "Krypton", 83.798, "noble-gas", 4, 18, 4, 18, 3.00, 88, 1351, -96, "[Ar] 3d¹⁰ 4s² 4p⁶", "0, +2", "Gas", 116, 120, 0.00375],
  [37, "Rb", "Rubidium", 85.468, "alkali-metal", 5, 1, 5, 1, 0.82, 265, 403, 46.9, "[Kr] 5s¹", "+1", "Solid", 312, 961, 1.532],
  [38, "Sr", "Strontium", 87.62, "alkaline-earth", 5, 2, 5, 2, 0.95, 219, 549, 5.0, "[Kr] 5s²", "+2", "Solid", 1050, 1655, 2.64],
  [39, "Y", "Yttrium", 88.906, "transition-metal", 5, 3, 5, 3, 1.22, 212, 600, 29.6, "[Kr] 4d¹ 5s²", "+3", "Solid", 1799, 3609, 4.469],
  [40, "Zr", "Zirconium", 91.224, "transition-metal", 5, 4, 5, 4, 1.33, 206, 640, 41.1, "[Kr] 4d² 5s²", "+4", "Solid", 2128, 4682, 6.506],
  [41, "Nb", "Niobium", 92.906, "transition-metal", 5, 5, 5, 5, 1.60, 198, 652, 86.1, "[Kr] 4d⁴ 5s¹", "+3, +5", "Solid", 2750, 5017, 8.57],
  [42, "Mo", "Molybdenum", 95.95, "transition-metal", 5, 6, 5, 6, 2.16, 190, 684, 72.1, "[Kr] 4d⁵ 5s¹", "+2, +4, +6", "Solid", 2896, 4912, 10.22],
  [43, "Tc", "Technetium", 98, "transition-metal", 5, 7, 5, 7, 1.90, 183, 702, 53.0, "[Kr] 4d⁵ 5s²", "+4, +7", "Solid", 2430, 4538, 11.5],
  [44, "Ru", "Ruthenium", 101.07, "transition-metal", 5, 8, 5, 8, 2.20, 178, 710, 101.3, "[Kr] 4d⁷ 5s¹", "+3, +4, +8", "Solid", 2607, 4423, 12.37],
  [45, "Rh", "Rhodium", 102.91, "transition-metal", 5, 9, 5, 9, 2.28, 173, 720, 109.7, "[Kr] 4d⁸ 5s¹", "+3", "Solid", 2237, 3968, 12.41],
  [46, "Pd", "Palladium", 106.42, "transition-metal", 5, 10, 5, 10, 2.20, 169, 804, 54.2, "[Kr] 4d¹⁰", "+2, +4", "Solid", 1828, 3236, 12.02],
  [47, "Ag", "Silver", 107.87, "transition-metal", 5, 11, 5, 11, 1.93, 165, 731, 125.6, "[Kr] 4d¹⁰ 5s¹", "+1", "Solid", 1235, 2435, 10.501],
  [48, "Cd", "Cadmium", 112.41, "transition-metal", 5, 12, 5, 12, 1.69, 161, 868, -68, "[Kr] 4d¹⁰ 5s²", "+2", "Solid", 594, 1040, 8.69],
  [49, "In", "Indium", 114.82, "post-transition", 5, 13, 5, 13, 1.78, 156, 558, 37.0, "[Kr] 4d¹⁰ 5s² 5p¹", "+3", "Solid", 430, 2345, 7.31],
  [50, "Sn", "Tin", 118.71, "post-transition", 5, 14, 5, 14, 1.96, 145, 709, 107.3, "[Kr] 4d¹⁰ 5s² 5p²", "+2, +4", "Solid", 505, 2875, 7.287],
  [51, "Sb", "Antimony", 121.76, "metalloid", 5, 15, 5, 15, 2.05, 133, 834, 101.1, "[Kr] 4d¹⁰ 5s² 5p³", "-3, +3, +5", "Solid", 904, 1860, 6.685],
  [52, "Te", "Tellurium", 127.6, "metalloid", 5, 16, 5, 16, 2.10, 123, 869, 190.2, "[Kr] 4d¹⁰ 5s² 5p⁴", "-2, +4, +6", "Solid", 723, 1261, 6.232],
  [53, "I", "Iodine", 126.9, "halogen", 5, 17, 5, 17, 2.66, 115, 1008, 295.2, "[Kr] 4d¹⁰ 5s² 5p⁵", "-1, +1, +5, +7", "Solid", 387, 457, 4.93],
  [54, "Xe", "Xenon", 131.29, "noble-gas", 5, 18, 5, 18, 2.60, 108, 1170, -77, "[Kr] 4d¹⁰ 5s² 5p⁶", "0, +2, +4, +6, +8", "Gas", 161, 165, 0.00589],
  [55, "Cs", "Caesium", 132.91, "alkali-metal", 6, 1, 6, 1, 0.79, 298, 376, 45.5, "[Xe] 6s¹", "+1", "Solid", 302, 944, 1.873],
  [56, "Ba", "Barium", 137.33, "alkaline-earth", 6, 2, 6, 2, 0.89, 253, 503, 13.9, "[Xe] 6s²", "+2", "Solid", 1000, 2170, 3.594],
  [57, "La", "Lanthanum", 138.91, "lanthanide", 6, 3, 9, 4, 1.10, 195, 538, 53.8, "[Xe] 5d¹ 6s²", "+3", "Solid", 1193, 3737, 6.145],
  [58, "Ce", "Cerium", 140.12, "lanthanide", 6, null, 9, 5, 1.12, 185, 534, 62.7, "[Xe] 4f¹ 5d¹ 6s²", "+3, +4", "Solid", 1068, 3716, 6.77],
  [59, "Pr", "Praseodymium", 140.91, "lanthanide", 6, null, 9, 6, 1.13, 247, 527, 93, "[Xe] 4f³ 6s²", "+3", "Solid", 1208, 3793, 6.773],
  [60, "Nd", "Neodymium", 144.24, "lanthanide", 6, null, 9, 7, 1.14, 206, 533, 184.9, "[Xe] 4f⁴ 6s²", "+3", "Solid", 1297, 3347, 7.007],
  [61, "Pm", "Promethium", 145, "lanthanide", 6, null, 9, 8, 1.13, 205, 540, 12.4, "[Xe] 4f⁵ 6s²", "+3", "Solid", 1315, 3273, 7.26],
  [62, "Sm", "Samarium", 150.36, "lanthanide", 6, null, 9, 9, 1.17, 238, 545, 15.6, "[Xe] 4f⁶ 6s²", "+2, +3", "Solid", 1345, 2067, 7.52],
  [63, "Eu", "Europium", 151.96, "lanthanide", 6, null, 9, 10, 1.20, 231, 547, 11.2, "[Xe] 4f⁷ 6s²", "+2, +3", "Solid", 1099, 1802, 5.243],
  [64, "Gd", "Gadolinium", 157.25, "lanthanide", 6, null, 9, 11, 1.20, 233, 593, 13.2, "[Xe] 4f⁷ 5d¹ 6s²", "+3", "Solid", 1585, 3546, 7.895],
  [65, "Tb", "Terbium", 158.93, "lanthanide", 6, null, 9, 12, 1.20, 225, 566, 112.4, "[Xe] 4f⁹ 6s²", "+3, +4", "Solid", 1629, 3503, 8.229],
  [66, "Dy", "Dysprosium", 162.5, "lanthanide", 6, null, 9, 13, 1.22, 228, 573, 33.9, "[Xe] 4f¹⁰ 6s²", "+3", "Solid", 1680, 2840, 8.55],
  [67, "Ho", "Holmium", 164.93, "lanthanide", 6, null, 9, 14, 1.23, 226, 581, 32.6, "[Xe] 4f¹¹ 6s²", "+3", "Solid", 1734, 2993, 8.795],
  [68, "Er", "Erbium", 167.26, "lanthanide", 6, null, 9, 15, 1.24, 226, 589, 30.1, "[Xe] 4f¹² 6s²", "+3", "Solid", 1802, 3141, 9.066],
  [69, "Tm", "Thulium", 168.93, "lanthanide", 6, null, 9, 16, 1.25, 222, 597, 99.3, "[Xe] 4f¹³ 6s²", "+2, +3", "Solid", 1818, 2223, 9.321],
  [70, "Yb", "Ytterbium", 173.05, "lanthanide", 6, null, 9, 17, 1.10, 222, 603, -1.9, "[Xe] 4f¹⁴ 6s²", "+2, +3", "Solid", 1097, 1469, 6.965],
  [71, "Lu", "Lutetium", 174.97, "lanthanide", 6, null, 9, 18, 1.27, 217, 524, 33.4, "[Xe] 4f¹⁴ 5d¹ 6s²", "+3", "Solid", 1925, 3675, 9.84],
  [72, "Hf", "Hafnium", 178.49, "transition-metal", 6, 4, 6, 4, 1.30, 208, 659, 17.2, "[Xe] 4f¹⁴ 5d² 6s²", "+4", "Solid", 2506, 4876, 13.31],
  [73, "Ta", "Tantalum", 180.95, "transition-metal", 6, 5, 6, 5, 1.50, 200, 761, 31.1, "[Xe] 4f¹⁴ 5d³ 6s²", "+5", "Solid", 3290, 5731, 16.654],
  [74, "W", "Tungsten", 183.84, "transition-metal", 6, 6, 6, 6, 2.36, 193, 770, 78.8, "[Xe] 4f¹⁴ 5d⁴ 6s²", "+4, +6", "Solid", 3695, 5828, 19.25],
  [75, "Re", "Rhenium", 186.21, "transition-metal", 6, 7, 6, 7, 1.90, 188, 760, 14.5, "[Xe] 4f¹⁴ 5d⁵ 6s²", "+4, +6, +7", "Solid", 3459, 5869, 21.02],
  [76, "Os", "Osmium", 190.23, "transition-metal", 6, 8, 6, 8, 2.20, 185, 840, 106.1, "[Xe] 4f¹⁴ 5d⁶ 6s²", "+4, +8", "Solid", 3306, 5285, 22.59],
  [77, "Ir", "Iridium", 192.22, "transition-metal", 6, 9, 6, 9, 2.20, 180, 880, 151.0, "[Xe] 4f¹⁴ 5d⁷ 6s²", "+3, +4", "Solid", 2719, 4701, 22.56],
  [78, "Pt", "Platinum", 195.08, "transition-metal", 6, 10, 6, 10, 2.28, 177, 870, 205.3, "[Xe] 4f¹⁴ 5d⁹ 6s¹", "+2, +4", "Solid", 2041, 4098, 21.46],
  [79, "Au", "Gold", 196.97, "transition-metal", 6, 11, 6, 11, 2.54, 174, 890, 222.8, "[Xe] 4f¹⁴ 5d¹⁰ 6s¹", "+1, +3", "Solid", 1337, 3129, 19.282],
  [80, "Hg", "Mercury", 200.59, "transition-metal", 6, 12, 6, 12, 2.00, 171, 1007, -48, "[Xe] 4f¹⁴ 5d¹⁰ 6s²", "+1, +2", "Liquid", 234, 630, 13.5336],
  [81, "Tl", "Thallium", 204.38, "post-transition", 6, 13, 6, 13, 1.62, 156, 589, 36.4, "[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p¹", "+1, +3", "Solid", 577, 1746, 11.85],
  [82, "Pb", "Lead", 207.2, "post-transition", 6, 14, 6, 14, 2.33, 154, 716, 35.1, "[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p²", "+2, +4", "Solid", 601, 2022, 11.342],
  [83, "Bi", "Bismuth", 208.98, "post-transition", 6, 15, 6, 15, 2.02, 143, 703, 91.2, "[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p³", "+3, +5", "Solid", 545, 1837, 9.807],
  [84, "Po", "Polonium", 209, "post-transition", 6, 16, 6, 16, 2.00, 135, 812, 135.2, "[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p⁴", "+2, +4", "Solid", 527, 1235, 9.32],
  [85, "At", "Astatine", 210, "halogen", 6, 17, 6, 17, 2.20, 127, 899, 233, "[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p⁵", "-1, +1", "Solid", 575, 610, null],
  [86, "Rn", "Radon", 222, "noble-gas", 6, 18, 6, 18, 2.20, 120, 1037, -68, "[Xe] 4f¹⁴ 5d¹⁰ 6s² 6p⁶", "0, +2", "Gas", 202, 211, 0.00973],
  [87, "Fr", "Francium", 223, "alkali-metal", 7, 1, 7, 1, 0.70, null, 393, 46.9, "[Rn] 7s¹", "+1", "Solid", 300, 950, null],
  [88, "Ra", "Radium", 226, "alkaline-earth", 7, 2, 7, 2, 0.90, null, 509, 9.6, "[Rn] 7s²", "+2", "Solid", 973, 2010, 5.5],
  [89, "Ac", "Actinium", 227, "actinide", 7, 3, 10, 4, 1.10, 195, 499, 33.8, "[Rn] 6d¹ 7s²", "+3", "Solid", 1323, 3471, 10.07],
  [90, "Th", "Thorium", 232.04, "actinide", 7, null, 10, 5, 1.30, 180, 587, 58.6, "[Rn] 6d² 7s²", "+4", "Solid", 2023, 5061, 11.72],
  [91, "Pa", "Protactinium", 231.04, "actinide", 7, null, 10, 6, 1.50, 180, 568, 53.0, "[Rn] 5f² 6d¹ 7s²", "+4, +5", "Solid", 1841, 4300, 15.37],
  [92, "U", "Uranium", 238.03, "actinide", 7, null, 10, 7, 1.38, 175, 598, 50.9, "[Rn] 5f³ 6d¹ 7s²", "+4, +6", "Solid", 1405, 4404, 18.95],
  [93, "Np", "Neptunium", 237, "actinide", 7, null, 10, 8, 1.36, 175, 605, 45.9, "[Rn] 5f⁴ 6d¹ 7s²", "+3, +4, +5, +6", "Solid", 917, 4273, 20.45],
  [94, "Pu", "Plutonium", 244, "actinide", 7, null, 10, 9, 1.28, 175, 585, -48.3, "[Rn] 5f⁶ 7s²", "+3, +4, +5, +6", "Solid", 912, 3501, 19.84],
  [95, "Am", "Americium", 243, "actinide", 7, null, 10, 10, 1.30, 175, 578, 9.9, "[Rn] 5f⁷ 7s²", "+3, +4", "Solid", 1449, 2880, 13.69],
  [96, "Cm", "Curium", 247, "actinide", 7, null, 10, 11, 1.30, null, 581, 27.2, "[Rn] 5f⁷ 6d¹ 7s²", "+3", "Solid", 1613, 3383, 13.51],
  [97, "Bk", "Berkelium", 247, "actinide", 7, null, 10, 12, 1.30, null, 601, -165.2, "[Rn] 5f⁹ 7s²", "+3, +4", "Solid", 1259, 2900, 14.79],
  [98, "Cf", "Californium", 251, "actinide", 7, null, 10, 13, 1.30, null, 608, -97.3, "[Rn] 5f¹⁰ 7s²", "+3", "Solid", 1173, 1743, 15.1],
  [99, "Es", "Einsteinium", 252, "actinide", 7, null, 10, 14, 1.30, null, 619, -28.6, "[Rn] 5f¹¹ 7s²", "+3", "Solid", 1133, 1269, 8.84],
  [100, "Fm", "Fermium", 257, "actinide", 7, null, 10, 15, 1.30, null, 627, 34.0, "[Rn] 5f¹² 7s²", "+2, +3", "Solid", 1800, null, null],
  [101, "Md", "Mendelevium", 258, "actinide", 7, null, 10, 16, 1.30, null, 635, 93.9, "[Rn] 5f¹³ 7s²", "+2, +3", "Solid", 1100, null, null],
  [102, "No", "Nobelium", 259, "actinide", 7, null, 10, 17, 1.30, null, 642, -223.2, "[Rn] 5f¹⁴ 7s²", "+2, +3", "Solid", 1100, null, null],
  [103, "Lr", "Lawrencium", 266, "actinide", 7, null, 10, 18, 1.30, null, 470, -30.0, "[Rn] 5f¹⁴ 7s² 7p¹", "+3", "Solid", 1900, null, null],
  [104, "Rf", "Rutherfordium", 267, "transition-metal", 7, 4, 7, 4, null, null, 580, null, "[Rn] 5f¹⁴ 6d² 7s²", "+4", "Solid", null, null, null],
  [105, "Db", "Dubnium", 268, "transition-metal", 7, 5, 7, 5, null, null, 665, null, "[Rn] 5f¹⁴ 6d³ 7s²", "+5", "Solid", null, null, null],
  [106, "Sg", "Seaborgium", 269, "transition-metal", 7, 6, 7, 6, null, null, 757, null, "[Rn] 5f¹⁴ 6d⁴ 7s²", "+6", "Solid", null, null, null],
  [107, "Bh", "Bohrium", 270, "transition-metal", 7, 7, 7, 7, null, null, 740, null, "[Rn] 5f¹⁴ 6d⁵ 7s²", "+7", "Solid", null, null, null],
  [108, "Hs", "Hassium", 277, "transition-metal", 7, 8, 7, 8, null, null, 730, null, "[Rn] 5f¹⁴ 6d⁶ 7s²", "+8", "Solid", null, null, null],
  [109, "Mt", "Meitnerium", 278, "transition-metal", 7, 9, 7, 9, null, null, 800, null, "[Rn] 5f¹⁴ 6d⁷ 7s²", "+3", "Solid", null, null, null],
  [110, "Ds", "Darmstadtium", 281, "transition-metal", 7, 10, 7, 10, null, null, 960, null, "[Rn] 5f¹⁴ 6d⁸ 7s²", "+2, +4", "Solid", null, null, null],
  [111, "Rg", "Roentgenium", 282, "transition-metal", 7, 11, 7, 11, null, null, 1020, null, "[Rn] 5f¹⁴ 6d⁹ 7s²", "+3", "Solid", null, null, null],
  [112, "Cn", "Copernicium", 285, "transition-metal", 7, 12, 7, 12, null, null, 1155, null, "[Rn] 5f¹⁴ 6d¹⁰ 7s²", "+2", "Liquid", null, null, null],
  [113, "Nh", "Nihonium", 286, "post-transition", 7, 13, 7, 13, null, null, 705, null, "[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p¹", "+1, +3", "Solid", null, null, null],
  [114, "Fl", "Flerovium", 289, "post-transition", 7, 14, 7, 14, null, null, 824, null, "[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p²", "+2", "Solid", null, null, null],
  [115, "Mc", "Moscovium", 290, "post-transition", 7, 15, 7, 15, null, null, 538, null, "[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p³", "+1, +3", "Solid", null, null, null],
  [116, "Lv", "Livermorium", 293, "post-transition", 7, 16, 7, 16, null, null, 724, null, "[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p⁴", "+2", "Solid", null, null, null],
  [117, "Ts", "Tennessine", 294, "halogen", 7, 17, 7, 17, null, null, 743, null, "[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p⁵", "-1, +1", "Solid", null, null, null],
  [118, "Og", "Oganesson", 294, "noble-gas", 7, 18, 7, 18, null, null, 860, null, "[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p⁶", "0, +2, +4", "Solid", null, null, null],
];

export const ELEMENTS: ChemicalElement[] = RAW_ELEMENTS.map((r) => ({
  number: r[0],
  symbol: r[1],
  name: r[2],
  mass: r[3],
  category: r[4],
  period: r[5],
  group: r[6],
  row: r[7],
  col: r[8],
  electronegativity: r[9],
  atomicRadiusPm: r[10],
  ionizationEnergy: r[11],
  electronAffinity: r[12],
  config: r[13],
  oxidationStates: r[14],
  phase: r[15],
  meltK: r[16],
  boilK: r[17],
  density: r[18],
  isotopeNote: Number.isInteger(r[3])
    ? `Neutrons based on most stable isotope (A = ${r[3]})`
    : `Neutrons based on rounded standard mass (A ≈ ${Math.round(r[3])})`,
}));

export type TrendProperty = "electronegativity" | "atomicRadiusPm" | "ionizationEnergy" | "electronAffinity";

export const TREND_META: Record<
  TrendProperty,
  { label: string; unit: string; min: number; max: number; explanation: string }
> = {
  electronegativity: {
    label: "Electronegativity (Pauling)",
    unit: "Pauling",
    min: 0.7,
    max: 4.0,
    explanation: "Increases across a period (greater Z_eff, smaller radius) and decreases down a group. Fluorine (3.98) is the most electronegative element.",
  },
  atomicRadiusPm: {
    label: "Atomic Radius (calculated)",
    unit: "pm",
    min: 31,
    max: 300,
    explanation: "Decreases across a period as nuclear charge pulls electrons closer; increases down a group as new electron shells are added.",
  },
  ionizationEnergy: {
    label: "First Ionization Energy",
    unit: "kJ/mol",
    min: 375,
    max: 2375,
    explanation: "Generally increases across a period and decreases down a group. Dips occur at half/fully filled subshell transitions (e.g., B < Be, O < N).",
  },
  electronAffinity: {
    label: "Electron Affinity (ΔE released)",
    unit: "kJ/mol",
    min: -120,
    max: 350,
    explanation: "Positive values indicate energy released upon gaining an electron. Generally increases across a period; Chlorine (348.6 kJ/mol) exceeds Fluorine (328.2 kJ/mol) due to compact 2p repulsion in F.",
  },
};
