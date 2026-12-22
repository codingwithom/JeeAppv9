/**
 * JEE-Focused Typed Dataset for all 118 Chemical Elements.
 * Built cleanly on top of the verified IUPAC raw data in src/data/lab/elementsData.ts
 * with high-yield NCERT / JEE Main & Advanced notes, valency, block, Aufbau exception flags,
 * and common vs anomalous oxidation states.
 */
import { ELEMENTS as RAW_ELEMENTS, type ElementCategory } from "./lab/elementsData";
import { getShellCountsFromConfig } from "@/lib/lab/chemistryEngine";

export type ElementBlock = "s" | "p" | "d" | "f";

export interface JeeElement {
  z: number;
  symbol: string;
  name: string;
  mass: number;
  group: number | null;
  period: number;
  block: ElementBlock;
  category: ElementCategory;
  categoryLabel: string;
  shells: number[];
  config: string;
  isException: boolean;
  radiusPm: number | null;
  valency: number;
  enPauling: number | null;
  ie1KjMol: number | null;
  eaKjMol: number | null;
  oxidationStates: string[];
  commonOxStates: string[];
  phase: "Solid" | "Liquid" | "Gas";
  jeeNotes: string[];
  ieExceptionNote?: string;
}

export const CATEGORY_CONFIG: Record<
  ElementCategory,
  { label: string; color: string; pillClass: string }
> = {
  "alkali-metal": { label: "Alkali metals", color: "#a61c8f", pillClass: "border-[#c73cb0]/60 text-[#f08be0]" },
  "alkaline-earth": { label: "Alkaline earth metals", color: "#1d5ec4", pillClass: "border-[#4b8bf5]/60 text-[#8ab4ff]" },
  "transition-metal": { label: "Transition metals", color: "#b62040", pillClass: "border-[#e04868]/60 text-[#ff8fa6]" },
  "post-transition": { label: "Post-transition metals", color: "#52418a", pillClass: "border-[#7d68c4]/60 text-[#baa8ff]" },
  "nonmetal": { label: "Other nonmetals", color: "#1f7e4d", pillClass: "border-[#3cb878]/60 text-[#7be3ad]" },
  "metalloid": { label: "Metalloids", color: "#c46b1a", pillClass: "border-[#e89143]/60 text-[#ffc085]" },
  "halogen": { label: "Halogens", color: "#0b7c8a", pillClass: "border-[#2ab0c0]/60 text-[#7ce8f5]" },
  "noble-gas": { label: "Noble gases", color: "#23632e", pillClass: "border-[#459c54]/60 text-[#8ee09c]" },
  "lanthanide": { label: "Lanthanides", color: "#a87e0e", pillClass: "border-[#d4a82a]/60 text-[#ffdf7a]" },
  "actinide": { label: "Actinides", color: "#686250", pillClass: "border-[#999078]/60 text-[#d6cdb8]" },
};

export const ORDERED_CATEGORIES: ElementCategory[] = [
  "alkali-metal",
  "alkaline-earth",
  "transition-metal",
  "post-transition",
  "nonmetal",
  "metalloid",
  "halogen",
  "noble-gas",
  "lanthanide",
  "actinide",
];

// Aufbau / Hund electronic configuration exceptions (critical for JEE)
const EXCEPTION_Z = new Set([24, 29, 41, 42, 44, 45, 46, 47, 57, 58, 64, 78, 79, 89, 90, 91, 92, 93, 96, 103]);

// High-yield IE1 anomaly markers
const IE_EXCEPTIONS: Record<number, string> = {
  4: "IE₁(Be) > IE₁(B): full 2s² subshell resists removal.",
  5: "IE₁(B) < IE₁(Be): removing a lone 2p¹ e⁻ is easier.",
  7: "IE₁(N) > IE₁(O): half-filled 2p³ stability.",
  8: "IE₁(O) < IE₁(N): paired 2p⁴ electron repulsion eases removal.",
  12: "IE₁(Mg) > IE₁(Al): full 3s² subshell stability.",
  13: "IE₁(Al) < IE₁(Mg): lone 3p¹ electron is easier to remove.",
  15: "IE₁(P) > IE₁(S): half-filled 3p³ stability.",
  16: "IE₁(S) < IE₁(P): paired 3p⁴ repulsion lowers IE₁.",
};

// Curated NCERT / Class 12 Board / JEE Main & Advanced must-know bullets
const SPECIFIC_JEE_NOTES: Record<number, string[]> = {
  1: [
    "Resembles both Group 1 (1s¹) and Group 17 (needs 1 e⁻ for He config).",
    "Smallest atomic radius among neutral s-block elements; forms H⁺ (never free) and H⁻ (ionic hydrides).",
    "High bond dissociation enthalpy of H–H (~436 kJ/mol); ortho & para spin isomers.",
  ],
  2: [
    "Highest IE₁ of all elements (2372 kJ/mol) and positive electron gain enthalpy (+48 kJ/mol).",
    "1s² valence shell — placed in s-block by config, Group 18 by inert chemical behavior.",
  ],
  3: [
    "Diagonal relationship with Mg (forms normal oxide Li₂O, covalent LiCl, decomposes Li₂CO₃/LiNO₃).",
    "Flame test: Crimson red; smallest alkali ion but largest hydrated radius → lowest ionic mobility in water.",
    "Strongest reducing agent in aqueous solution (high hydration enthalpy compensates high IE₁).",
  ],
  4: [
    "Diagonal relationship with Al (amphoteric BeO/Be(OH)₂, covalent BeCl₂ forms polymeric chains/dimers).",
    "Does NOT impart flame color (very high IE₁). Never forms [Be(H₂O)₆]²⁺; max covalency = 4.",
  ],
  5: [
    "Diagonal relationship with Si (both form acidic oxides, covalent hydrides, hard refractory solids).",
    "BF₃ is a classic Lewis acid (electron-deficient sextet); B₂H₆ has two 3c–2e banana bonds.",
    "H₃BO₃ (boric acid) is a weak monobasic Lewis acid accepting OH⁻.",
  ],
  6: [
    "Anomalous 2nd-period member: extreme catenation and strong pπ–pπ multiple bonding (C=C, C≡C).",
    "Allotropes: diamond (sp³, insulator), graphite (sp², conductor), fullerenes (C₆₀).",
    "CO is a neutral ligand & strong π-acceptor; CO₂ is acidic and linear (sp).",
  ],
  7: [
    "N≡N triple bond (945 kJ/mol) makes N₂ inert at room temp; max covalency = 4 (no d-orbitals).",
    "Forms pπ–pπ bonds easily (unlike P). NH₃ has higher BP than PH₃ due to H-bonding.",
    "HNO₃ is a strong oxidizing acid; Brown ring test detects NO₃⁻ via [Fe(H₂O)₅(NO)]²⁺.",
  ],
  8: [
    "O₂ is paramagnetic (2 unpaired π* electrons in MO theory); O₃ (ozone) is bent, diamagnetic & powerful oxidant.",
    "H₂O has anomalously high BP & H-bonding compared to H₂S. Shows +2 only in OF₂.",
  ],
  9: [
    "Most electronegative element (3.98); shows ONLY −1 oxidation state (no d-orbitals, cannot expand octet).",
    "EA(F) < EA(Cl) due to strong inter-electronic repulsion in compact 2p shell.",
    "F₂ is strongest oxidant (low F–F bond enthalpy + high hydration energy of F⁻). HF is liquid (H-bonding).",
  ],
  11: [
    "Flame test: Golden yellow. Stored in kerosene; reacts vigorously with water to release H₂.",
    "NaHCO₃ (baking soda), Na₂CO₃·10H₂O (washing soda), NaOH (Castner-Kellner) — key s-block compounds.",
  ],
  12: [
    "Diagonal relationship with Li. Grignard reagent (RMgX) is a cornerstone nucleophile in organic synthesis.",
    "Present at the center of chlorophyll; MgSO₄·7H₂O is Epsom salt.",
  ],
  13: [
    "Diagonal relationship with Be. Amphoteric oxide Al₂O₃ & hydroxide Al(OH)₃.",
    "AlCl₃ is covalent & dimerizes (Al₂Cl₆) with 3c–4e chloro bridges; acts as Friedel-Crafts Lewis acid.",
  ],
  14: [
    "Forms silicones, silicates (SiO₄⁴⁻ tetrahedral unit), and giant covalent network SiO₂ (quartz).",
    "SiCl₄ hydrolyzes readily (vacant 3d orbitals), unlike CCl₄ which resists hydrolysis.",
  ],
  15: [
    "White P₄ (reactive, tetrahedral, chemiluminescent) vs Red P (polymeric, stable) vs Black P.",
    "Oxoacids: H₃PO₂ (monobasic, reducing), H₃PO₃ (dibasic), H₃PO₄ (tribasic) — count P–OH groups!",
  ],
  16: [
    "EA(S) > EA(O) due to compact 2p repulsion in oxygen; S₈ adopts puckered crown ring.",
    "H₂SO₄ (Contact process, V₂O₅ catalyst) is dibasic, dehydrating & oxidizing agent. SO₂ acts as reducing/bleaching agent.",
  ],
  17: [
    "HIGHEST Electron Affinity of all elements (348.6 kJ/mol); Cl > F > Br > I.",
    "Cl₂ + cold dil. NaOH → Cl⁻ + OCl⁻; hot conc. NaOH → Cl⁻ + ClO₃⁻ (disproportionation).",
    "Oxoacid acidity & oxidizing power: HOCl < HClO₂ < HClO₃ < HClO₄.",
  ],
  19: [
    "Flame test: Lilac / violet. KO₂ (potassium superoxide) is paramagnetic (O₂⁻ has 1 unpaired e⁻).",
  ],
  20: [
    "Flame test: Brick red. Key compounds: CaO (quicklime), Ca(OH)₂, CaSO₄·½H₂O (Plaster of Paris).",
  ],
  24: [
    "Aufbau exception: [Ar] 3d⁵ 4s¹ (extra stability of half-filled 3d⁵ subshell).",
    "K₂Cr₂O₇ (orange) ⇌ CrO₄²⁻ (yellow) pH-dependent interconversion; Chromyl chloride test detects Cl⁻.",
    "Cr²⁺ is a strong reducing agent (t₂g³ configuration upon oxidation to Cr³⁺).",
  ],
  25: [
    "Shows highest oxidation state in 3d series (+7 in KMnO₄, deep purple due to LMCT).",
    "KMnO₄ eq. weight depends on medium: acidic (÷5 → Mn²⁺), neutral (÷3 → MnO₂), basic (÷1 → MnO₄²⁻).",
  ],
  26: [
    "K₄[Fe(CN)₆] (diamagnetic, d²sp³) vs K₃[Fe(CN)₆] (paramagnetic, 1 unpaired e⁻).",
    "Fe²⁺/Fe³⁺ redox couple and Prussian blue Fe₄[Fe(CN)₆]₃ test for N in Lassaigne's test.",
  ],
  29: [
    "Aufbau exception: [Ar] 3d¹⁰ 4s¹ (fully filled 3d¹⁰ subshell).",
    "Cu²⁺(aq) is blue (d⁹, d–d transition) while Cu⁺(d¹⁰) is colorless and disproportionates in water.",
    "Key reagent in Fehling's/Benedict's tests (Cu₂O brick-red ppt) and Sandmeyer reactions.",
  ],
  30: [
    "Not a typical transition element (full d¹⁰ in both Zn and Zn²⁺); colorless & diamagnetic compounds.",
    "Lower melting point & softer than neighboring d-block metals due to weak metallic bonding.",
  ],
  35: [
    "Reddish-brown liquid at room temp. Br₂/CCl₄ test detects unsaturation (decolorization).",
    "Br₂ is far more regioselective than Cl₂ in free-radical alkane halogenation.",
  ],
  40: [
    "Lanthanide contraction makes Zr (160 pm covalent) nearly identical in radius to Hf (159 pm).",
  ],
  47: [
    "Aufbau exception: [Kr] 4d¹⁰ 5s¹. Ag⁺ forms linear [Ag(NH₃)₂]⁺ in Tollens' reagent.",
    "AgCl (white, soluble in NH₃), AgBr (pale yellow), AgI (yellow, insoluble in NH₃).",
  ],
  53: [
    "Sublimes to violet vapor; forms deep-blue complex with starch. I⁻ forms linear I₃⁻ (sp³d, 3 lone pairs).",
    "Iodoform test (I₂/NaOH) yields yellow CHI₃ ppt with methyl ketones & CH₃CH(OH)– groups.",
  ],
  54: [
    "Only noble gas forming extensive stable fluorides/oxides (XeF₂ linear, XeF₄ square planar, XeF₆ distorted octahedral).",
    "First noble-gas compound ever synthesized: Xe⁺[PtF₆]⁻ (Bartlett, similar IE₁ to O₂).",
  ],
  57: [
    "Aufbau exception: [Xe] 5d¹ 6s² (zero 4f electrons). Precedes 14 lanthanides showing lanthanide contraction.",
  ],
  64: [
    "Aufbau exception: [Xe] 4f⁷ 5d¹ 6s² — half-filled 4f⁷ subshell stability!",
  ],
  72: [
    "Virtually identical radius & chemistry to Zr due to Lanthanide Contraction (poor 4f shielding).",
  ],
  78: [
    "Aufbau exception: [Xe] 4f¹⁴ 5d⁹ 6s¹. Classic hydrogenation catalyst; forms square-planar cis-platin.",
  ],
  79: [
    "Aufbau exception: [Xe] 4f¹⁴ 5d¹⁰ 6s¹. Noble metal soluble only in aqua regia (3 HCl : 1 HNO₃ → H[AuCl₄]).",
  ],
  80: [
    "Only liquid metal at room temp (relativistic stabilization of 6s² weakens Hg–Hg metallic bond).",
    "Hg₂²⁺ (mercurous) exists as a covalent [Hg–Hg]²⁺ dimer; Nessler's reagent (K₂HgI₄) detects NH₄⁺.",
  ],
  81: [
    "Strong Inert Pair Effect: +1 oxidation state (Tl⁺) is much more stable than +3 (Tl³⁺).",
  ],
  82: [
    "Strong Inert Pair Effect: Pb²⁺ is more stable than Pb⁴⁺; PbO₂ is a powerful oxidizing agent.",
    "PbCrO₄ (chrome yellow) and PbSO₄ (white ppt) are standard salt-analysis tests.",
  ],
  83: [
    "Strong Inert Pair Effect: Bi³⁺ is strongly favored over Bi⁵⁺ (BiF₅/sodium bismuthate are strong oxidants).",
  ],
};

function getBlock(z: number, group: number | null, category: ElementCategory): ElementBlock {
  if (category === "lanthanide" || category === "actinide") return "f";
  if (z === 2 || (group !== null && group <= 2)) return "s";
  if (group !== null && group >= 13) return "p";
  return "d";
}

function getValency(group: number | null, category: ElementCategory, z: number): number {
  if (category === "noble-gas") return 0;
  if (group === 1) return 1;
  if (group === 2) return 2;
  if (group === 13) return 3;
  if (group === 14) return 4;
  if (group === 15) return 3;
  if (group === 16) return 2;
  if (group === 17) return 1;
  if (category === "lanthanide" || category === "actinide") return 3;
  if ([21, 39, 57, 89].includes(z)) return 3;
  if ([22, 40, 72].includes(z)) return 4;
  if ([23, 41, 73].includes(z)) return 5;
  return 2;
}

function fallbackJeeNotes(el: (typeof RAW_ELEMENTS)[number], block: ElementBlock, valency: number): string[] {
  const notes: string[] = [];
  if (block === "s") {
    notes.push(`Group ${el.group} s-block metal: low IE₁, strong reducing tendency, forms predominantly ionic compounds.`);
    notes.push(`Common group valency = ${valency} (${el.oxidationStates}). Size increases down the group.`);
  } else if (block === "p") {
    notes.push(`Group ${el.group} p-block element: electronegativity & non-metallic character decrease down the group.`);
    if (el.period >= 6) notes.push("Period 6 element shows Inert Pair Effect — lower oxidation state (group − 2) is stabilized.");
    else notes.push(`Common valency = ${valency}; oxidation states span ${el.oxidationStates}.`);
  } else if (block === "d") {
    notes.push(`d-block transition element (${el.period === 4 ? "3d" : el.period === 5 ? "4d" : el.period === 6 ? "5d" : "6d"} series) with variable oxidation states: ${el.oxidationStates}.`);
    if (EXCEPTION_Z.has(el.number)) notes.push(`Aufbau exception (${el.config}) driven by half/fully-filled d-subshell exchange energy.`);
    notes.push("Forms colored hydrated ions, paramagnetic complexes, and acts as industrial catalysts.");
  } else {
    notes.push(`${el.category === "lanthanide" ? "4f Lanthanide" : "5f Actinide"}: poor f-electron shielding drives gradual radius shrinkage (contraction).`);
    notes.push(`Most stable oxidation state is +3 (additional states: ${el.oxidationStates}).`);
  }
  return notes;
}

export const JEE_ELEMENTS: JeeElement[] = RAW_ELEMENTS.map((el) => {
  const block = getBlock(el.number, el.group, el.category);
  const valency = getValency(el.group, el.category, el.number);
  const oxList = el.oxidationStates.split(",").map((s) => s.trim()).filter(Boolean);
  const commonOx = el.category === "lanthanide" ? ["+3"] : oxList.slice(0, 2);

  return {
    z: el.number,
    symbol: el.symbol,
    name: el.name,
    mass: el.mass,
    group: el.group,
    period: el.period,
    block,
    category: el.category,
    categoryLabel: CATEGORY_CONFIG[el.category].label,
    shells: getShellCountsFromConfig(el.number),
    config: el.config,
    isException: EXCEPTION_Z.has(el.number),
    radiusPm: el.atomicRadiusPm,
    valency,
    enPauling: el.electronegativity,
    ie1KjMol: el.ionizationEnergy,
    eaKjMol: el.electronAffinity,
    oxidationStates: oxList,
    commonOxStates: commonOx,
    phase: el.phase,
    jeeNotes: SPECIFIC_JEE_NOTES[el.number] ?? fallbackJeeNotes(el, block, valency),
    ieExceptionNote: IE_EXCEPTIONS[el.number],
  };
});

export const JEE_ELEMENTS_BY_Z = new Map<number, JeeElement>(
  JEE_ELEMENTS.map((e) => [e.z, e])
);
