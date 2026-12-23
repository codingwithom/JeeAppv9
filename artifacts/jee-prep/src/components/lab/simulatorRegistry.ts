/**
 * Central Registry for all 11 Interactive Learning Lab Simulators.
 * Streamlined strictly to high-yield JEE Main & Advanced formulas (LaTeX) and key points.
 */

export type LabCategory = "3d-science" | "physics" | "chemistry" | "mathematics";

export interface LabChallengeTask {
  id: string;
  prompt: string;
  hint: string;
  solutionNote: string;
}

export interface SimulatorMeta {
  id: string;
  title: string;
  shortDesc: string;
  category: LabCategory;
  subject: string;
  topic: string;
  difficulty: "JEE Main" | "JEE Advanced";
  recommended?: boolean;
  tags: string[];
  accentColor: string;
  edu: {
    exploring: string;
    concept: string;
    formulas: Array<{ label: string; expr: string }>; // Valid LaTeX
    variables: string[];
    observations: string[];
    applications: string[];
    mistakes: string[];
    examNotes: string[];
  };
  learnSteps: string[];
  challenges: LabChallengeTask[];
}

export const LAB_CATEGORIES: Array<{ id: LabCategory | "all"; label: string }> = [
  { id: "all", label: "All Labs" },
  { id: "3d-science", label: "3D Science" },
  { id: "physics", label: "Physics" },
  { id: "chemistry", label: "Chemistry" },
  { id: "mathematics", label: "Mathematics" },
];

export const SIMULATOR_REGISTRY: SimulatorMeta[] = [
  {
    id: "periodic-table",
    title: "Periodic Table & 3D Atom",
    shortDesc: "Neon 118-element grid with Size, Valency, EN, IE₁, EA + live 3D atom & orbital view.",
    category: "3d-science",
    subject: "Chemistry",
    topic: "Periodicity & Atomic Structure",
    difficulty: "JEE Main",
    recommended: true,
    tags: ["Size", "Valency", "Orbitals", "Trends"],
    accentColor: "#00e5ff",
    edu: {
      exploring: "Periodic trends and valence-shell structure.",
      concept: "Properties recur with valence electron configuration.",
      formulas: [
        { label: "Effective Nuclear Charge", expr: "Z_{\\mathrm{eff}} = Z - \\sigma" },
        { label: "Bohr Energy (H-like)", expr: "E_n = -13.6\\,\\frac{Z^2}{n^2}\\;\\mathrm{eV}" },
        { label: "Bohr Radius (H-like)", expr: "r_n = 0.529\\,\\frac{n^2}{Z}\\;\\text{\\AA}" },
      ],
      variables: ["Z: atomic number", "n: shell number", "\\sigma: shielding constant"],
      observations: [],
      applications: [],
      mistakes: [
        "Electron Affinity order: $\\mathrm{Cl > F > Br > I}$ (compact $2p$ repulsion lowers $\\mathrm{F}$).",
        "Bohr orbits are simplified shell models; real electrons occupy quantum orbitals.",
      ],
      examNotes: [
        "Period 2 $\\mathrm{IE}_1$: $\\mathrm{Li < B < Be < C < O < N < F < Ne}$.",
        "Lanthanide contraction makes $\\mathrm{Zr \\approx Hf}$ and $\\mathrm{Nb \\approx Ta}$ in size.",
        "Aufbau exceptions: $\\mathrm{Cr}\\,[\\mathrm{Ar}]3d^5 4s^1$, $\\mathrm{Cu}\\,[\\mathrm{Ar}]3d^{10}4s^1$.",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "pt-1", prompt: "Select Electron Affinity view and find the highest element.", hint: "Check Group 17.", solutionNote: "Chlorine ($348.6\\;\\mathrm{kJ/mol}$) beats Fluorine ($328.2\\;\\mathrm{kJ/mol}$)." },
      { id: "pt-2", prompt: "Tap Cr ($Z=24$) and verify its M and N shell counts.", hint: "Half-filled $3d^5$ stability.", solutionNote: "M = 13, N = 1 ($[\\mathrm{Ar}]3d^5 4s^1$)." },
    ],
  },
  {
    id: "vsepr",
    title: "VSEPR & 3D Molecules",
    shortDesc: "3D shapes, lone-pair repulsion, bond angles, dipole vectors & compare mode.",
    category: "3d-science",
    subject: "Chemistry",
    topic: "Chemical Bonding",
    difficulty: "JEE Main",
    recommended: true,
    tags: ["VSEPR", "Dipole", "Hybridization"],
    accentColor: "#a855f7",
    edu: {
      exploring: "Electron-domain vs molecular geometry.",
      concept: "Repulsion order: $\\text{lp–lp} > \\text{lp–bp} > \\text{bp–bp}$.",
      formulas: [
        { label: "Steric Number", expr: "\\mathrm{SN} = \\mathrm{BP} + \\mathrm{LP}" },
        { label: "Dipole Moment", expr: "\\vec{\\mu} = \\sum_i q_i\\,\\vec{d}_i" },
      ],
      variables: [],
      observations: [],
      applications: [],
      mistakes: [
        "In $sp^3d$ ($\\mathrm{SN}=5$), lone pairs always take equatorial sites first.",
        "Confusing electron geometry (tetrahedral in $\\mathrm{H_2O}$) with shape (bent).",
      ],
      examNotes: [
        "$\\mathrm{CH_4}\\;(109.5^\\circ) > \\mathrm{NH_3}\\;(107^\\circ) > \\mathrm{H_2O}\\;(104.5^\\circ)$.",
        "$\\mu = 0$ for symmetric $\\mathrm{BeCl_2, BF_3, CH_4, PCl_5, SF_6, XeF_2, XeF_4}$.",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "vs-1", prompt: "Build $\\mathrm{BP}=4,\\,\\mathrm{LP}=2$ and identify electron vs molecular shape.", hint: "Check $\\mathrm{XeF_4}$.", solutionNote: "Octahedral domain, Square planar shape ($90^\\circ$)." },
    ],
  },
  {
    id: "orbital-bonding",
    title: "Sigma (σ) & Pi (π) Overlap Lab",
    shortDesc: "Interactive 3D s–s, s–p, p–p head-on σ & lateral π overlaps plus double (1σ+1π) & triple (1σ+2π) bonds.",
    category: "3d-science",
    subject: "Chemistry",
    topic: "Chemical Bonding (VBT)",
    difficulty: "JEE Main",
    recommended: true,
    tags: ["Sigma", "Pi", "Overlap", "Hybridization"],
    accentColor: "#6366f1",
    edu: {
      exploring: "Axial (σ) vs lateral (π) atomic orbital overlap and combined multiple bonds.",
      concept: "Greater overlap extent gives a stronger bond: $\\sigma > \\pi$ at comparable $n$.",
      formulas: [
        { label: "Bond Order", expr: "\\mathrm{BO} = 1\\;(\\sigma),\\quad 2\\;(1\\sigma+1\\pi),\\quad 3\\;(1\\sigma+2\\pi)" },
        { label: "Strength Order (same n)", expr: "p\\text{–}p\\,(\\sigma) > s\\text{–}p\\,(\\sigma) > s\\text{–}s\\,(\\sigma) > p\\text{–}p\\,(\\pi)" },
      ],
      variables: [],
      observations: [],
      applications: [],
      mistakes: [
        "A $\\pi$ bond cannot exist independently without a $\\sigma$ bond holding the nuclei together.",
        "Rotation around a double bond ($1\\sigma+1\\pi$) is restricted, enabling cis–trans isomerism.",
      ],
      examNotes: [
        "Ethene ($\\mathrm{C_2H_4}$): $sp^2$, $1\\sigma + 1\\pi$, bond length $\\approx 134\\;\\mathrm{pm}$.",
        "Ethyne ($\\mathrm{C_2H_2}$): $sp$, $1\\sigma + 2\\pi$ (orthogonal), bond length $\\approx 120\\;\\mathrm{pm}$.",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "ob-1", prompt: "Compare Triple Bond (1σ+2π) with Double Bond (1σ+1π) nodal planes.", hint: "Check orthogonal pᵧ and p_z clouds.", solutionNote: "Double bond has 1 nodal plane; triple bond has 2 orthogonal nodal planes." },
    ],
  },
  {
    id: "coordinate-geometry",
    title: "3D Coordinate Geometry",
    shortDesc: "3D lines, planes, angles, intersections & skew-line shortest distance.",
    category: "3d-science",
    subject: "Mathematics",
    topic: "Vectors & 3D",
    difficulty: "JEE Advanced",
    recommended: true,
    tags: ["Skew Lines", "Planes", "Angles"],
    accentColor: "#38bdf8",
    edu: {
      exploring: "Spatial geometry of lines and planes.",
      concept: "Direct vector formulas for angles, intersections, and distances.",
      formulas: [
        { label: "Angle (Lines / Planes)", expr: "\\cos\\theta = \\frac{|\\vec{u}\\cdot\\vec{v}|}{|\\vec{u}||\\vec{v}|}" },
        { label: "Angle (Line & Plane)", expr: "\\sin\\theta = \\frac{|\\vec{d}\\cdot\\vec{n}|}{|\\vec{d}||\\vec{n}|}" },
        { label: "Skew-Line Distance", expr: "D = \\frac{|(\\vec{p}_2 - \\vec{p}_1)\\cdot(\\vec{d}_1\\times\\vec{d}_2)|}{|\\vec{d}_1\\times\\vec{d}_2|}" },
        { label: "Parallel Planes Dist.", expr: "D = \\frac{|d_1 - d_2'|}{\\sqrt{a^2+b^2+c^2}}" },
      ],
      variables: [],
      observations: [],
      applications: [],
      mistakes: [
        "Using $\\cos\\theta$ instead of $\\sin\\theta$ for line–plane angle.",
        "Subtracting $d_1 - d_2$ before making $(a,b,c)$ identical in parallel planes.",
      ],
      examNotes: [
        "Lines are coplanar iff $(\\vec{p}_2 - \\vec{p}_1)\\cdot(\\vec{d}_1 \\times \\vec{d}_2) = 0$.",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "cg-1", prompt: "Set $L_1$: $(0,0,0)$ dir $(1,0,0)$ and $L_2$: $(0,0,4)$ dir $(0,1,0)$.", hint: "Read shortest distance.", solutionNote: "Skew, perpendicular ($90^\\circ$), $D = 4$." },
    ],
  },
  {
    id: "crystal-lattice",
    title: "Crystal Lattice (Solid State)",
    shortDesc: "3D SC, BCC, FCC & HCP unit cells with explode, slice & void highlights.",
    category: "3d-science",
    subject: "Chemistry",
    topic: "Solid State",
    difficulty: "JEE Main",
    tags: ["FCC", "BCC", "HCP", "Voids"],
    accentColor: "#f59e0b",
    edu: {
      exploring: "Unit-cell packing and voids.",
      concept: "Corner $=\\frac{1}{8}$, face $=\\frac{1}{2}$, edge $=\\frac{1}{4}$, body $=1$.",
      formulas: [
        { label: "SC / BCC / FCC", expr: "a=2r\\;(\\mathrm{SC}),\\quad \\sqrt{3}a=4r\\;(\\mathrm{BCC}),\\quad \\sqrt{2}a=4r\\;(\\mathrm{FCC})" },
        { label: "Crystal Density", expr: "\\rho = \\frac{Z\\,M}{N_A\\,a^3}" },
        { label: "Packing Efficiency", expr: "\\mathrm{SC}=52.4\\%,\\;\\mathrm{BCC}=68.0\\%,\\;\\mathrm{FCC/HCP}=74.0\\%" },
      ],
      variables: [],
      observations: [],
      applications: [],
      mistakes: [
        "Converting $a$ from $\\mathrm{pm}$ to $\\mathrm{cm}$: $1\\;\\mathrm{pm} = 10^{-10}\\;\\mathrm{cm}$.",
      ],
      examNotes: [
        "For close-packed $Z$ atoms: Octahedral voids $= Z$, Tetrahedral voids $= 2Z$.",
        "Ideal HCP has $Z=6$, $\\mathrm{CN}=12$, and $c/a = \\sqrt{8/3} \\approx 1.633$.",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "cl-1", prompt: "In FCC, turn on both void types and verify their counts.", hint: "Check $Z$ vs $2Z$.", solutionNote: "$4$ octahedral voids, $8$ tetrahedral voids." },
    ],
  },
  {
    id: "projectile-motion",
    title: "Projectile Motion",
    shortDesc: "Live trajectory, velocity vectors, elevated launch $h_0$, compare & synced graphs.",
    category: "physics",
    subject: "Physics",
    topic: "2D Kinematics",
    difficulty: "JEE Main",
    recommended: true,
    tags: ["Kinematics", "Vectors", "Graphs"],
    accentColor: "#10b981",
    edu: {
      exploring: "2D motion under uniform gravity.",
      concept: "$a_x = 0$, $a_y = -g$ independently.",
      formulas: [
        { label: "Max Height", expr: "H = h_0 + \\frac{u^2\\sin^2\\theta}{2g}" },
        { label: "Time of Flight", expr: "T = \\frac{u\\sin\\theta + \\sqrt{u^2\\sin^2\\theta + 2gh_0}}{g}" },
        { label: "Range", expr: "R = u\\cos\\theta \\cdot T" },
        { label: "Trajectory", expr: "y = x\\tan\\theta - \\frac{gx^2}{2u^2\\cos^2\\theta}" },
      ],
      variables: [],
      observations: [],
      applications: [],
      mistakes: [
        "Never use $R = \\frac{u^2\\sin 2\\theta}{g}$ when $h_0 > 0$.",
      ],
      examNotes: [
        "Equal height: complementary angles ($\\theta$ and $90^\\circ-\\theta$) give the same range.",
        "For $h_0 > 0$, max-range angle satisfies $\\tan\\theta = \\frac{u}{\\sqrt{u^2+2gh_0}} < 1$.",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "pm-1", prompt: "At $h_0 = 20\\;\\mathrm{m},\\, u = 20\\;\\mathrm{m/s}$, compare $30^\\circ$ vs $45^\\circ$.", hint: "Enable Compare Mode.", solutionNote: "$30^\\circ$ gives greater range than $45^\\circ$ from height." },
    ],
  },
  {
    id: "ray-optics",
    title: "Ray Optics Bench",
    shortDesc: "Draggable object, concave/convex mirrors & lenses with principal ray tracing.",
    category: "physics",
    subject: "Physics",
    topic: "Geometrical Optics",
    difficulty: "JEE Main",
    tags: ["Mirrors", "Lenses", "Rays"],
    accentColor: "#f97316",
    edu: {
      exploring: "Image formation via Cartesian sign convention.",
      concept: "Light travels left to right ($u < 0$ for real objects).",
      formulas: [
        { label: "Mirror Formula", expr: "\\frac{1}{f} = \\frac{1}{v} + \\frac{1}{u},\\quad m = -\\frac{v}{u}" },
        { label: "Thin Lens Formula", expr: "\\frac{1}{f} = \\frac{1}{v} - \\frac{1}{u},\\quad m = \\frac{v}{u}" },
      ],
      variables: [],
      observations: [],
      applications: [],
      mistakes: [
        "Sign flip between mirror ($+$) and lens ($-$) equations.",
      ],
      examNotes: [
        "Concave mirror & lens: $f < 0$. Convex mirror & lens: $f > 0$.",
        "Minimum real object–image distance for a convex lens is $4f$ (at $u=-2f$).",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "ro-1", prompt: "For convex lens $f=12\\;\\mathrm{cm}$, drag object to $u=-24\\;\\mathrm{cm}$.", hint: "$2F$ case.", solutionNote: "$v=+24\\;\\mathrm{cm}$, $m=-1$ (real, inverted, same size)." },
    ],
  },
  {
    id: "waves-shm",
    title: "Waves & Organ Pipes",
    shortDesc: "Superposition, interference, beats, standing waves & open/closed pipe harmonics.",
    category: "physics",
    subject: "Physics",
    topic: "Waves & Sound",
    difficulty: "JEE Main",
    tags: ["Beats", "Interference", "Pipes"],
    accentColor: "#ec4899",
    edu: {
      exploring: "Superposition and acoustic standing waves.",
      concept: "Resultant wave $y = y_1 + y_2$.",
      formulas: [
        { label: "Wave Speed & Beats", expr: "v = f\\lambda,\\quad f_{\\mathrm{beat}} = |f_1 - f_2|" },
        { label: "Open Organ Pipe", expr: "f_n = \\frac{nv}{2L},\\quad n = 1,2,3,\\dots" },
        { label: "Closed Organ Pipe", expr: "f_n = \\frac{nv}{4L},\\quad n = 1,3,5,\\dots" },
      ],
      variables: [],
      observations: [],
      applications: [],
      mistakes: [
        "Distance between consecutive nodes (or antinodes) is $\\lambda/2$, not $\\lambda$.",
      ],
      examNotes: [
        "Closed organ pipes produce only **odd** harmonics.",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "ws-1", prompt: "Switch to Closed Pipe Mode 2 ($L=1\\;\\mathrm{m}, v=340\\;\\mathrm{m/s}$).", hint: "Odd harmonics only.", solutionNote: "3rd harmonic ($1^{\\text{st}}$ overtone): $f_3 = 255\\;\\mathrm{Hz}$." },
    ],
  },
  {
    id: "circuit-builder",
    title: "DC Circuit Solver",
    shortDesc: "Real node-connectivity MNA solver with R, C, switches, ammeter & voltmeter.",
    category: "physics",
    subject: "Physics",
    topic: "Current Electricity & Capacitors",
    difficulty: "JEE Advanced",
    recommended: true,
    tags: ["MNA", "Ohm's Law", "Capacitors"],
    accentColor: "#eab308",
    edu: {
      exploring: "Kirchhoff's laws in series, parallel & mixed DC networks.",
      concept: "In DC steady state, capacitors behave as open circuits while storing charge.",
      formulas: [
        { label: "Ohm's Law & Power", expr: "V = IR,\\quad P = VI = I^2R = \\frac{V^2}{R}" },
        { label: "Resistors", expr: "R_s = \\sum R_i,\\quad \\frac{1}{R_p} = \\sum \\frac{1}{R_i}" },
        { label: "Capacitors", expr: "Q = CV,\\quad U = \\tfrac{1}{2}CV^2,\\quad C_p = \\sum C_i" },
      ],
      variables: [],
      observations: [],
      applications: [],
      mistakes: [
        "Reversing series/parallel rules between $R$ and $C$.",
      ],
      examNotes: [
        "Ideal ammeter: $R \\to 0$ (series). Ideal voltmeter: $R \\to \\infty$ (parallel).",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "cb-1", prompt: "Load Parallel RC preset ($12\\;\\mathrm{V}, 6\\,\\Omega\\parallel 3\\,\\Omega, 10\\;\\mu\\mathrm{F}$).", hint: "Check MNA summary.", solutionNote: "$R_{\\mathrm{eq}}=2\\,\\Omega,\\; I=6\\;\\mathrm{A},\\; Q=120\\;\\mu\\mathrm{C}$." },
    ],
  },
  {
    id: "organic-reactions",
    title: "Organic Reaction Map",
    shortDesc: "Clickable NCERT/JEE reaction network with reagents, bond changes & exceptions.",
    category: "chemistry",
    subject: "Chemistry",
    topic: "Organic Chemistry",
    difficulty: "JEE Main",
    recommended: true,
    tags: ["Reagents", "Mechanisms", "NCERT"],
    accentColor: "#14b8a6",
    edu: {
      exploring: "High-yield functional group interconversions.",
      concept: "Reagent conditions control regioselectivity, rearrangements, and oxidation stop points.",
      formulas: [
        { label: "Alcohol Dehydration", expr: "\\mathrm{C_2H_5OH} \\xrightarrow[443\\;\\mathrm{K}]{\\text{conc. }\\mathrm{H_2SO_4}} \\mathrm{C_2H_4 + H_2O}" },
        { label: "Controlled Oxidation", expr: "\\mathrm{RCH_2OH} \\xrightarrow{\\mathrm{PCC}/\\mathrm{CH_2Cl_2}} \\mathrm{RCHO}" },
        { label: "Esterification", expr: "\\mathrm{RCOOH + R'OH} \\xrightleftharpoons{\\mathrm{H^+}} \\mathrm{RCOOR' + H_2O}" },
      ],
      variables: [],
      observations: [],
      applications: [],
      mistakes: [
        "Fehling's test does NOT oxidize aromatic aldehydes (e.g. benzaldehyde).",
        "Gabriel synthesis fails for aryl and $3^\\circ$ alkyl halides.",
      ],
      examNotes: [
        "Hydration comparison: $\\mathrm{H^+/H_2O}$ (rearr. M) vs $\\mathrm{Hg(OAc)_2/NaBH_4}$ (no rearr. M) vs $\\mathrm{BH_3/H_2O_2/OH^-}$ (Anti-M).",
        "In Fischer esterification, the acyl $\\mathrm{C\\text{–}OH}$ bond of the acid breaks.",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "or-1", prompt: "Click Acid → Ester and check which bond breaks.", hint: "Check $^{18}\\mathrm{O}$ labeling note.", solutionNote: "Acyl $\\mathrm{C\\text{–}OH}$ bond of carboxylic acid breaks." },
    ],
  },
  {
    id: "function-grapher",
    title: "Function & Calculus Grapher",
    shortDesc: "Safe plotter with symbolic $f'(x)$, tangent slider, integrals, roots & extrema.",
    category: "mathematics",
    subject: "Mathematics",
    topic: "Calculus",
    difficulty: "JEE Main",
    recommended: true,
    tags: ["Graphs", "Derivatives", "Integrals"],
    accentColor: "#0ea5e9",
    edu: {
      exploring: "Visual link between $f(x)$, $f'(x)$, $f''(x)$, and $\\int_a^b f(x)\\,dx$.",
      concept: "Extrema occur at sign changes of $f'(x)$; inflections at sign changes of $f''(x)$.",
      formulas: [
        { label: "Tangent Line", expr: "y = f(x_0) + f'(x_0)(x - x_0)" },
        { label: "Definite Integral", expr: "\\int_a^b f(x)\\,dx = F(b) - F(a)" },
        { label: "Removable Limit", expr: "\\lim_{x\\to 0}\\frac{\\sin x}{x} = 1" },
      ],
      variables: [],
      observations: [],
      applications: [],
      mistakes: [
        "$f'(x)=0$ does not guarantee an extremum (e.g. $x^3$ at $x=0$).",
      ],
      examNotes: [
        "Distinguish net signed area $\\int_a^b f(x)\\,dx$ from geometric area $\\int_a^b |f(x)|\\,dx$.",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "fg-1", prompt: "Plot $x^3 - 3x$ and read its local max and min.", hint: "Solve $3x^2 - 3 = 0$.", solutionNote: "Max $(-1, 2)$, Min $(1, -2)$, Inflection $(0, 0)$." },
    ],
  },
  {
    id: "conic-sections",
    title: "Conic Sections Explorer",
    shortDesc: "Circle, Ellipse, Parabola & Hyperbola with valid $a,b,e$, foci & directrices.",
    category: "mathematics",
    subject: "Mathematics",
    topic: "Conic Sections",
    difficulty: "JEE Main",
    tags: ["Ellipse", "Parabola", "Hyperbola"],
    accentColor: "#c084fc",
    edu: {
      exploring: "Eccentricity $e = PF / PM$ across all non-degenerate conics.",
      concept: "Algebraic constraints between $a$, $b$, and $e$ are strictly enforced.",
      formulas: [
        { label: "Ellipse ($0<e<1$)", expr: "\\frac{x^2}{a^2} + \\frac{y^2}{b^2} = 1,\\quad b^2 = a^2(1 - e^2)" },
        { label: "Parabola ($e=1$)", expr: "y^2 = 4ax,\\quad \\mathrm{LR} = 4a" },
        { label: "Hyperbola ($e>1$)", expr: "\\frac{x^2}{a^2} - \\frac{y^2}{b^2} = 1,\\quad b^2 = a^2(e^2 - 1)" },
      ],
      variables: [],
      observations: [],
      applications: [],
      mistakes: [
        "Confusing directrix ($a/e$) with focus distance ($ae$).",
      ],
      examNotes: [
        "Ellipse: $PF_1 + PF_2 = 2a$. Hyperbola: $|PF_1 - PF_2| = 2a$.",
      ],
    },
    learnSteps: [],
    challenges: [
      { id: "cs-1", prompt: "Set Ellipse $a=5,\\, e=0.6$. Verify $b$, $c$, and LR.", hint: "$\\mathrm{LR} = 2b^2/a$.", solutionNote: "$b=4,\\; c=3,\\; \\mathrm{LR}=6.4$." },
    ],
  },
];

export function getSimulatorById(id: string): SimulatorMeta | undefined {
  return SIMULATOR_REGISTRY.find((s) => s.id === id);
}
