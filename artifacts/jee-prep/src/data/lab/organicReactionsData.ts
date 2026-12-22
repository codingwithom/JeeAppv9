/**
 * Verified JEE / NCERT Organic Chemistry Reaction Network & Database.
 */

export type FunctionalGroup =
  | "Hydrocarbon"
  | "Haloalkane"
  | "Alcohol / Phenol / Ether"
  | "Aldehyde / Ketone"
  | "Carboxylic Acid"
  | "Ester"
  | "Amine";

export interface ReactionNode {
  id: string;
  label: string;
  formula: string;
  group: FunctionalGroup;
  x: number; // SVG network coords (0..900)
  y: number; // SVG network coords (0..460)
  color: string;
  oxidationNote: string;
}

export interface OrganicReaction {
  id: string;
  from: string;
  to: string;
  name: string;
  reactant: string;
  product: string;
  reagents: string;
  conditions: string;
  reactionType: string;
  mechanism: string;
  equation: string;
  bondsBroken: string;
  bondsFormed: string;
  exceptions: string;
  jeeNote: string;
  group: FunctionalGroup;
}

export const REACTION_NODES: ReactionNode[] = [
  { id: "alkane", label: "Alkane", formula: "R–H", group: "Hydrocarbon", x: 90, y: 120, color: "#64748b", oxidationNote: "Lowest C oxidation state (-4 in CH₄)" },
  { id: "haloalkane", label: "Haloalkane", formula: "R–X", group: "Haloalkane", x: 250, y: 55, color: "#8b5cf6", oxidationNote: "Electrophilic α-carbon" },
  { id: "alkene", label: "Alkene", formula: "R–CH=CH₂", group: "Hydrocarbon", x: 250, y: 210, color: "#06b6d4", oxidationNote: "π-bond rich nucleophile" },
  { id: "alcohol", label: "Alcohol", formula: "R–OH", group: "Alcohol / Phenol / Ether", x: 455, y: 210, color: "#10b981", oxidationNote: "1° → Aldehyde/Acid, 2° → Ketone" },
  { id: "ketone", label: "Ketone", formula: "R–CO–R'", group: "Aldehyde / Ketone", x: 455, y: 375, color: "#f59e0b", oxidationNote: "Resists mild oxidation" },
  { id: "aldehyde", label: "Aldehyde", formula: "R–CHO", group: "Aldehyde / Ketone", x: 645, y: 210, color: "#f97316", oxidationNote: "Gives Tollens' & Fehling's tests" },
  { id: "acid", label: "Carboxylic Acid", formula: "R–COOH", group: "Carboxylic Acid", x: 810, y: 210, color: "#ef4444", oxidationNote: "Highest common org. C state (+3)" },
  { id: "ester", label: "Ester", formula: "R–COOR'", group: "Ester", x: 810, y: 375, color: "#ec4899", oxidationNote: "Acid derivative (fruity odor)" },
  { id: "amine", label: "Amine", formula: "R–NH₂", group: "Amine", x: 90, y: 350, color: "#3b82f6", oxidationNote: "Basic Lewis base" },
];

export const ORGANIC_REACTIONS: OrganicReaction[] = [
  {
    id: "alkane-to-haloalkane",
    from: "alkane",
    to: "haloalkane",
    name: "Free Radical Halogenation",
    reactant: "Alkane (R–H)",
    product: "Alkyl Halide (R–X)",
    reagents: "Cl₂ / Br₂",
    conditions: "UV light (hν) or Δ (250–400 °C)",
    reactionType: "Substitution",
    mechanism: "Free-radical chain substitution (Initiation, Propagation, Termination)",
    equation: "CH₄ + Cl₂ —(hν)→ CH₃Cl + HCl",
    bondsBroken: "C–H, X–X",
    bondsFormed: "C–X, H–X",
    exceptions: "F₂ reacts explosively; I₂ is reversible/unfavorable without oxidizing agents (HIO₃/HNO₃). Br₂ is far more regioselective (3° > 2° > 1°) than Cl₂.",
    jeeNote: "Classic NCERT Hydrocarbon reaction: rate of abstraction follows radical stability (allylic/benzylic > 3° > 2° > 1°).",
    group: "Hydrocarbon",
  },
  {
    id: "haloalkane-to-alkene",
    from: "haloalkane",
    to: "alkene",
    name: "β-Elimination (Dehydrohalogenation)",
    reactant: "Haloalkane (R–CH₂–CH₂–X)",
    product: "Alkene (R–CH=CH₂)",
    reagents: "Alcoholic KOH (alc. KOH)",
    conditions: "Heat (Δ)",
    reactionType: "Elimination",
    mechanism: "E2 concerted anti-periplanar elimination",
    equation: "CH₃–CH₂–Br + alc. KOH —(Δ)→ CH₂=CH₂ + KBr + H₂O",
    bondsBroken: "Cα–X, Cβ–H",
    bondsFormed: "C=C (π), O–H",
    exceptions: "Bulky base (t-BuOK) or poor leaving group (F⁻) favors Hofmann (less substituted) product over Zaitsev (more substituted) product.",
    jeeNote: "Do not confuse alc. KOH (elimination → alkene) with aq. KOH (SN2 substitution → alcohol).",
    group: "Haloalkane",
  },
  {
    id: "haloalkane-to-alcohol",
    from: "haloalkane",
    to: "alcohol",
    name: "Nucleophilic Substitution (Hydrolysis)",
    reactant: "Haloalkane (R–X)",
    product: "Alcohol (R–OH)",
    reagents: "Aqueous KOH / NaOH (or moist Ag₂O)",
    conditions: "Warm / Δ",
    reactionType: "Substitution",
    mechanism: "SN2 (1° halides, Walden inversion) or SN1 (3° halides, racemization)",
    equation: "R–CH₂–Cl + aq. KOH —(Δ)→ R–CH₂–OH + KCl",
    bondsBroken: "C–X",
    bondsFormed: "C–OH",
    exceptions: "Aryl and vinyl halides resist SN1/SN2 under mild conditions due to partial double-bond character from resonance.",
    jeeNote: "Polar aprotic solvents (DMSO, acetone) accelerate SN2; polar protic solvents accelerate SN1.",
    group: "Haloalkane",
  },
  {
    id: "alkene-to-alkane",
    from: "alkene",
    to: "alkane",
    name: "Catalytic Hydrogenation",
    reactant: "Alkene (R–CH=CH₂)",
    product: "Alkane (R–CH₂–CH₃)",
    reagents: "H₂",
    conditions: "Ni / Pd / Pt catalyst (Raney Ni at 200 °C or Pd/Pt at RT)",
    reactionType: "Addition (Reduction)",
    mechanism: "Heterogeneous syn-addition on metal surface",
    equation: "CH₂=CH₂ + H₂ —(Ni/Δ)→ CH₃–CH₃",
    bondsBroken: "C=C (π), H–H",
    bondsFormed: "Two C–H bonds (syn)",
    exceptions: "Strongly hindered alkenes react slower. Lindlar's catalyst stops alkynes at cis-alkene rather than alkane.",
    jeeNote: "Exothermic reaction — heat of hydrogenation is inversely proportional to alkene stability (hyperconjugation).",
    group: "Hydrocarbon",
  },
  {
    id: "alkene-to-alcohol",
    from: "alkene",
    to: "alcohol",
    name: "Hydration of Alkenes",
    reactant: "Alkene",
    product: "Alcohol",
    reagents: "H₂O / H₂SO₄ (acid-cat.) OR BH₃·THF then H₂O₂/OH⁻",
    conditions: "Dilute H₂SO₄ (Markovnikov) or Hydroboration-Oxidation (Anti-Markovnikov)",
    reactionType: "Addition",
    mechanism: "Electrophilic addition (carbocation, rearrangement possible) vs concerted syn-HBO (no rearrangement)",
    equation: "CH₃–CH=CH₂ + H₂O —(H⁺)→ CH₃–CH(OH)–CH₃",
    bondsBroken: "C=C (π), H–OH",
    bondsFormed: "C–H, C–OH",
    exceptions: "Acid-catalyzed hydration undergoes 1,2-hydride/methyl shifts. Use Oxymercuration-Demercuration (Hg(OAc)₂/H₂O then NaBH₄) for Markovnikov WITHOUT rearrangement.",
    jeeNote: "Top JEE favorite comparison: H⁺/H₂O (rearranged M) vs Hg(OAc)₂/NaBH₄ (no rearr. M) vs BH₃/H₂O₂/OH⁻ (syn Anti-M).",
    group: "Hydrocarbon",
  },
  {
    id: "alcohol-to-alkene",
    from: "alcohol",
    to: "alkene",
    name: "Acid-Catalyzed Dehydration",
    reactant: "Alcohol (R–CH₂–CH₂–OH)",
    product: "Alkene",
    reagents: "Conc. H₂SO₄ or H₃PO₄ (or Al₂O₃)",
    conditions: "170 °C (443 K) for 1° alcohols; lower T for 2°/3°",
    reactionType: "Elimination",
    mechanism: "E1 (via carbocation, rearrangement possible) for 2°/3°; E2/E1 for 1°",
    equation: "CH₃–CH₂–OH —(conc. H₂SO₄, 443 K)→ CH₂=CH₂ + H₂O",
    bondsBroken: "Cα–O, Cβ–H",
    bondsFormed: "C=C (π), H–OH",
    exceptions: "At 140 °C (413 K), ethanol gives diethyl ether (Williamson-like SN2 dehydration) instead of ethene!",
    jeeNote: "Ease of dehydration follows carbocation stability: 3° > 2° > 1°. Watch out for ring expansion (e.g. 5→6 membered).",
    group: "Alcohol / Phenol / Ether",
  },
  {
    id: "alcohol-to-aldehyde",
    from: "alcohol",
    to: "aldehyde",
    name: "Controlled Oxidation (1° Alcohol)",
    reactant: "1° Alcohol (R–CH₂–OH)",
    product: "Aldehyde (R–CHO)",
    reagents: "PCC (Pyridinium Chlorochromate) in CH₂Cl₂",
    conditions: "Anhydrous conditions, room temperature",
    reactionType: "Oxidation",
    mechanism: "Chromate ester formation followed by E2-like elimination",
    equation: "R–CH₂–OH —(PCC / CH₂Cl₂)→ R–CHO",
    bondsBroken: "O–H, Cα–H",
    bondsFormed: "C=O (π)",
    exceptions: "Using aqueous strong oxidants (KMnO₄, Jones CrO₃/H₂SO₄, K₂Cr₂O₇/H⁺) over-oxidizes 1° alcohols all the way to carboxylic acids.",
    jeeNote: "Cu/573 K (catalytic dehydrogenation) also converts 1° alcohols → aldehydes and 2° → ketones, while 3° dehydrates to alkenes.",
    group: "Alcohol / Phenol / Ether",
  },
  {
    id: "alcohol-to-ketone",
    from: "alcohol",
    to: "ketone",
    name: "Oxidation of 2° Alcohol",
    reactant: "2° Alcohol (R–CH(OH)–R')",
    product: "Ketone (R–CO–R')",
    reagents: "PCC, CrO₃, or K₂Cr₂O₇ / H₂SO₄",
    conditions: "Room temp to gentle warming",
    reactionType: "Oxidation",
    mechanism: "Chromate ester elimination",
    equation: "CH₃–CH(OH)–CH₃ —(CrO₃)→ CH₃–CO–CH₃",
    bondsBroken: "O–H, Cα–H",
    bondsFormed: "C=O (π)",
    exceptions: "3° alcohols lack an α-hydrogen and do not oxidize under mild conditions.",
    jeeNote: "Methyl ketones (CH₃–CO–R) and ethanol/2-alkanols (CH₃–CH(OH)–R) give positive yellow Iodoform test (I₂/NaOH → CHI₃).",
    group: "Alcohol / Phenol / Ether",
  },
  {
    id: "aldehyde-to-acid",
    from: "aldehyde",
    to: "acid",
    name: "Aldehyde Oxidation",
    reactant: "Aldehyde (R–CHO)",
    product: "Carboxylic Acid (R–COOH)",
    reagents: "KMnO₄/H⁺, K₂Cr₂O₇/H⁺, Tollens' [Ag(NH₃)₂]⁺, or Fehling's Cu²⁺",
    conditions: "Warming",
    reactionType: "Oxidation",
    mechanism: "Hydrate oxidation / single-electron or hydride transfer",
    equation: "R–CHO + 2[Ag(NH₃)₂]⁺ + 3OH⁻ → R–COO⁻ + 2Ag↓ + 4NH₃ + 2H₂O",
    bondsBroken: "C–H (aldehydic)",
    bondsFormed: "C–O (hydroxyl)",
    exceptions: "Fehling's solution oxidizes aliphatic aldehydes but does NOT oxidize aromatic aldehydes (like benzaldehyde).",
    jeeNote: "Tollens' test gives a silver mirror with both aliphatic and aromatic aldehydes (and HCOOH), distinguishing them from ketones.",
    group: "Aldehyde / Ketone",
  },
  {
    id: "acid-to-ester",
    from: "acid",
    to: "ester",
    name: "Fischer Esterification",
    reactant: "Carboxylic Acid + Alcohol",
    product: "Ester + Water",
    reagents: "R'–OH, catalytic conc. H₂SO₄",
    conditions: "Reflux (Δ); equilibrium-controlled",
    reactionType: "Nucleophilic Acyl Substitution (Condensation)",
    mechanism: "Tetrahedral intermediate formation + proton transfers + H₂O loss",
    equation: "CH₃COOH + C₂H₅OH ⇌(H⁺, Δ) CH₃COOC₂H₅ + H₂O",
    bondsBroken: "C–OH (from acid!), O–H (from alcohol!)",
    bondsFormed: "C–OR', H–OH",
    exceptions: "Sterically hindered alcohols or acids react slowly. Confirmed by ¹⁸O isotopic labeling: the ¹⁸O from R'–¹⁸OH ends up in the ester.",
    jeeNote: "JEE frequently tests the mechanism question: which bond breaks? The acyl C–OH bond of the acid breaks, NOT the alcohol C–O bond.",
    group: "Carboxylic Acid",
  },
  {
    id: "haloalkane-to-amine",
    from: "haloalkane",
    to: "amine",
    name: "Gabriel Phthalimide / Ammonolysis",
    reactant: "1° Haloalkane (R–X)",
    product: "1° Amine (R–NH₂)",
    reagents: "Potassium phthalimide → aq. NaOH (Gabriel) or excess NH₃",
    conditions: "Heat (Δ)",
    reactionType: "Nucleophilic Substitution (SN2)",
    mechanism: "SN2 displacement followed by hydrolysis",
    equation: "R–X + excess NH₃ —(Δ)→ R–NH₂ + NH₄X",
    bondsBroken: "C–X, N–H",
    bondsFormed: "C–N",
    exceptions: "Gabriel synthesis yields pure 1° aliphatic amines only — aryl halides (e.g. bromobenzene) and 3° alkyl halides do NOT work.",
    jeeNote: "Direct ammonolysis with limited NH₃ produces a mixture of 1°, 2°, 3° amines and quaternary ammonium salt.",
    group: "Amine",
  },
  {
    id: "amine-to-alcohol",
    from: "amine",
    to: "alcohol",
    name: "Diazotization & Hydrolysis (1° Aliphatic Amine)",
    reactant: "1° Aliphatic Amine (R–NH₂)",
    product: "Alcohol (R–OH) + N₂↑",
    reagents: "NaNO₂ + dil. HCl (HNO₂)",
    conditions: "0–5 °C then warm",
    reactionType: "Diazotization / Substitution",
    mechanism: "Unstable alkyl diazonium ion loses N₂ → carbocation → trapped by H₂O",
    equation: "R–NH₂ + HNO₂ → R–OH + N₂↑ + H₂O",
    bondsBroken: "C–N",
    bondsFormed: "C–O, N≡N",
    exceptions: "Carbocation rearrangements can occur! Contrast with aniline (Ph–NH₂), which forms a stable benzene diazonium salt (PhN₂⁺Cl⁻) at 0–5 °C.",
    jeeNote: "Classic NCERT test to distinguish aliphatic 1° amines (effervescence of N₂) from aromatic 1° amines (dye test after coupling).",
    group: "Amine",
  },
];
