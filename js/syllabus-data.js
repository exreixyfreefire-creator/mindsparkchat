/* ============================================================
   LUMINA EDU LK v3.0 — 2019 NEW A/L BILINGUAL SYLLABUS & REGISTRY
   - Every syllabus lesson named in BOTH English & Sinhala
   - Lesson IDs strictly preserved for 100% Firebase compatibility
   - Chemistry Unit 07 strictly ONE single unit: Organic Chemistry
   - Physics explicitly includes 04. Optics + Anuradha Perera Super Practicals
   - 5 Global Admin-Selectable UI Theme Designs
   ============================================================ */

window.LuminaSyllabus = {
  years: ["2026", "2027", "2028", "2029"],

  categories: [
    { id: "theory", label: "Theory", icon: "fa-book-open", desc: "Complete syllabus theory lessons & tutes" },
    { id: "revision", label: "Revision", icon: "fa-bolt", desc: "Fast-track revision recordings & unit reviews" },
    { id: "rapid_revision", label: "Rapid Revision", icon: "fa-forward-fast", desc: "Intensive Physics & Chemistry rapid revision lessons", years: ["2026", "2027"] },
    { id: "papers", label: "Papers", icon: "fa-file-lines", desc: "Full Papers, Main Papers & Markings" }
  ],

  uiColors: [
    { id: "ocean", name: "Ocean Cyan", accent: "#0a84ff", accent2: "#38bdf8", swatch: "linear-gradient(135deg,#0a84ff,#38bdf8)" },
    { id: "emerald", name: "Emerald Neon", accent: "#10b981", accent2: "#34d399", swatch: "linear-gradient(135deg,#10b981,#34d399)" },
    { id: "amethyst", name: "Royal Amethyst", accent: "#a855f7", accent2: "#c084fc", swatch: "linear-gradient(135deg,#8b5cf6,#c084fc)" },
    { id: "amber", name: "Sunset Amber", accent: "#f59e0b", accent2: "#fbbf24", swatch: "linear-gradient(135deg,#f59e0b,#fbbf24)" },
    { id: "crimson", name: "Crimson Rose", accent: "#f43f5e", accent2: "#fb7185", swatch: "linear-gradient(135deg,#e11d48,#fb7185)" }
  ],

  uiThemes: [
    { id: "liquid-glass", name: "01. Liquid Glass", desc: "Deep sapphire aurora glassmorphism with cyan & indigo orbs.", swatch: "linear-gradient(135deg,#070b14 0%,#0a84ff 55%,#5e5ce6 100%)", mode: "dark" },
    { id: "obsidian-gold", name: "02. Obsidian Gold", desc: "Luxury matte obsidian black paired with warm champagne gold.", swatch: "linear-gradient(135deg,#0b0907 0%,#c99738 55%,#f5d076 100%)", mode: "dark" },
    { id: "emerald-cyber", name: "03. Emerald Cyber", desc: "Crisp dark forest matrix with glowing emerald highlights.", swatch: "linear-gradient(135deg,#04130f 0%,#10b981 55%,#34d399 100%)", mode: "dark" },
    { id: "sunset-velvet", name: "04. Sunset Velvet", desc: "Rich midnight plum, rose-coral & warm amber twilight glass.", swatch: "linear-gradient(135deg,#170814 0%,#ec4899 55%,#f97316 100%)", mode: "dark" },
    { id: "aurora-prism", name: "05. Aurora Prism", desc: "Northern lights teal, violet & deep polar sky glow.", swatch: "linear-gradient(135deg,#061320 0%,#06b6d4 50%,#8b5cf6 100%)", mode: "dark" },
    { id: "frosted-pearl", name: "06. Frosted Pearl", desc: "Ultra-clean crystal light mode with Apple frosted glass.", swatch: "linear-gradient(135deg,#f8fafc 0%,#e0f2fe 55%,#bae6fd 100%)", mode: "light" },
    { id: "cyber-indigo", name: "07. Cyber Indigo", desc: "Deep neon indigo workspace built for late-night studying.", swatch: "linear-gradient(135deg,#09071c 0%,#6366f1 55%,#818cf8 100%)", mode: "dark" },
    { id: "velvet-noir", name: "08. Velvet Noir OLED", desc: "Pure pitch-black OLED battery-saving studio theme.", swatch: "linear-gradient(135deg,#000000 0%,#1f2937 60%,#38bdf8 100%)", mode: "dark" },
    { id: "solar-dawn", name: "09. Solar Dawn", desc: "Warm espresso & golden sunset glow with crisp readability.", swatch: "linear-gradient(135deg,#1a0f0a 0%,#ea580c 55%,#fbbf24 100%)", mode: "dark" },
    { id: "arctic-mist", name: "10. Arctic Mist", desc: "Minimalist icy silver-white glass with cool slate accents.", swatch: "linear-gradient(135deg,#f1f5f9 0%,#cbd5e1 55%,#3b82f6 100%)", mode: "light" }
  ],

  teachers: [
    {
      id: "bio_sashanka",
      name: "Sashanka Dhanujaya",
      subjectId: "biology",
      subjectName: "Biology",
      accent: "#22c55e",
      icon: "fa-dna",
      papersSinhalaOnly: true,
      splitFullMainPapers: false,
      paperStructure: "video_pdf_pair",
      supports: { theory: true, revision: true, rapid_revision: false, papers: true, fullPaper: true, mainPaper: true, halfPaper: true }
    },
    {
      id: "maths_ruwan",
      name: "Ruwan Darshana",
      subjectId: "combined_maths",
      subjectName: "Combined Mathematics",
      accent: "#3b82f6",
      icon: "fa-square-root-variable",
      papersSinhalaOnly: false,
      splitFullMainPapers: true,
      paperStructure: "video_pdf_pair",
      supports: { theory: true, revision: true, rapid_revision: false, papers: true, fullPaper: true, mainPaper: true, halfPaper: true }
    },
    {
      id: "chem_amila",
      name: "Amila Dasanayake",
      subjectId: "chemistry",
      subjectName: "Chemistry",
      accent: "#f59e0b",
      icon: "fa-flask",
      papersSinhalaOnly: false,
      splitFullMainPapers: true,
      paperStructure: "multi_medium_set",
      rapidRevisionTitle: "Chemistry Rapid Revision - Dr. Amila Dasanayake",
      supports: { theory: true, revision: true, rapid_revision: true, papers: true, fullPaper: true, mainPaper: true, halfPaper: true }
    },
    {
      id: "phy_anuradha",
      name: "Anuradha Perera",
      subjectId: "physics",
      subjectName: "Physics",
      accent: "#38bdf8",
      icon: "fa-atom",
      papersSinhalaOnly: false,
      splitFullMainPapers: true,
      hasSuperPracticals: true,
      hasShadowReviewBooks: true,
      paperStructure: "ap_main_full_set",
      rapidRevisionTitle: "Physics Rapid Revision - Anuradha Perera",
      supports: { theory: true, revision: true, rapid_revision: true, papers: true, fullPaper: true, mainPaper: true, halfPaper: true }
    },
    {
      id: "phy_darshana",
      name: "Darshana Ukuwela",
      subjectId: "physics",
      subjectName: "Physics",
      accent: "#a855f7",
      icon: "fa-wave-square",
      papersSinhalaOnly: false,
      splitFullMainPapers: true,
      paperStructure: "du_speed_tute_pair",
      supports: { theory: true, revision: true, rapid_revision: false, papers: true, fullPaper: true, mainPaper: true, halfPaper: true }
    }
  ],

  // 2019 New Sri Lanka A/L Syllabus — Bilingual English + Sinhala (IDs preserved!)
  defaultSyllabus: {
    biology: [
      { id: "bio_01", order: 1, title: "01. Introduction to Biology — ජීව විද්‍යාව හැඳින්වීම", hidden: false },
      { id: "bio_02", order: 2, title: "02. Chemical and Cellular Basis of Life — ජීවයේ රසායනික හා සෛලීය පදනම", hidden: false },
      { id: "bio_03", order: 3, title: "03. Evolution and Diversity of Organisms — ජීවීන්ගේ පරිණාමය සහ විවිධත්වය", hidden: false },
      { id: "bio_04", order: 4, title: "04. Plant Form and Function — ශාක ආකාරය සහ ක්‍රියාකාරිත්වය", hidden: false },
      { id: "bio_05", order: 5, title: "05. Animal Form and Function — සත්ත්ව ආකාරය සහ ක්‍රියාකාරිත්වය", hidden: false },
      { id: "bio_06", order: 6, title: "06. Genetics — ප්‍රවේණිය", hidden: false },
      { id: "bio_07", order: 7, title: "07. Molecular Biology and Recombinant DNA Technology — අණුක ජීව විද්‍යාව හා ප්‍රතිසංයෝජිත DNA තාක්ෂණය", hidden: false },
      { id: "bio_08", order: 8, title: "08. Environmental Biology — පාරිසරික ජීව විද්‍යාව", hidden: false },
      { id: "bio_09", order: 9, title: "09. Microbiology — ක්ෂුද්‍ර ජීව විද්‍යාව", hidden: false },
      { id: "bio_10", order: 10, title: "10. Applied Biology — ව්‍යවහාරික ජීව විද්‍යාව", hidden: false }
    ],
    chemistry: [
      { id: "chem_01", order: 1, title: "01. Atomic Structure — පරමාණුක ව්‍යුහය", hidden: false },
      { id: "chem_02", order: 2, title: "02. Structure and Bonding — ව්‍යුහය හා බන්ධන", hidden: false },
      { id: "chem_03", order: 3, title: "03. Chemical Calculations — රසායනික ගණනය කිරීම්", hidden: false },
      { id: "chem_04", order: 4, title: "04. Gaseous State of Matter — පදාර්ථයේ වායුමය අවස්ථාව", hidden: false },
      { id: "chem_05", order: 5, title: "05. Energetics — ශක්ති විද්‍යාව", hidden: false },
      { id: "chem_06", order: 6, title: "06. Chemistry of s, p and d Block Elements — s, p, d ගොනු මූලද්‍රව්‍ය රසායනය (Inorganic)", hidden: false },
      { id: "chem_07", order: 7, title: "07. Organic Chemistry — කාබනික රසායනය", hidden: false },
      { id: "chem_08", order: 8, title: "08. Chemical Kinetics — රසායනික චාලක විද්‍යාව", hidden: false },
      { id: "chem_09", order: 9, title: "09. Equilibrium — සමතුලිතතාවය", hidden: false },
      { id: "chem_10", order: 10, title: "10. Electrochemistry — විද්‍යුත් රසායනය", hidden: false },
      { id: "chem_11", order: 11, title: "11. Industrial Chemistry and Environmental Pollution — කාර්මික රසායනය හා පරිසර දූෂණය", hidden: false }
    ],
    physics: [
      { id: "phy_01", order: 1, title: "01. Measurement — මිනුම්", hidden: false },
      { id: "phy_02", order: 2, title: "02. Mechanics — යාන්ත්‍ර විද්‍යාව", hidden: false },
      { id: "phy_03", order: 3, title: "03. Oscillations and Waves — දෝලන හා තරංග", hidden: false },
      { id: "phy_04", order: 4, title: "04. Optics — ප්‍රකාශ විද්‍යාව", hidden: false },
      { id: "phy_05", order: 5, title: "05. Thermal Physics — තාප භෞතික විද්‍යාව", hidden: false },
      { id: "phy_06", order: 6, title: "06. Gravitational Fields — ගුරුත්වාකර්ෂණ ක්ෂේත්‍ර", hidden: false },
      { id: "phy_07", order: 7, title: "07. Electrostatic Fields — ස්ථිති විද්‍යුත් ක්ෂේත්‍ර", hidden: false },
      { id: "phy_08", order: 8, title: "08. Magnetic Fields — චුම්බක ක්ෂේත්‍ර", hidden: false },
      { id: "phy_09", order: 9, title: "09. Current Electricity — ධාරා විද්‍යුතය", hidden: false },
      { id: "phy_10", order: 10, title: "10. Electronics — ඉලෙක්ට්‍රොනික විද්‍යාව", hidden: false },
      { id: "phy_11", order: 11, title: "11. Mechanical Properties of Matter — පදාර්ථයේ යාන්ත්‍රික ගුණ", hidden: false },
      { id: "phy_12", order: 12, title: "12. Matter and Radiation — පදාර්ථය හා විකිරණ", hidden: false }
    ],
    combined_maths: [
      { id: "cm_01", order: 1, title: "01. Pure: Real Numbers, Functions & Inequalities — තාත්වික සංඛ්‍යා, ශ්‍රිත හා අසමානතා", hidden: false },
      { id: "cm_02", order: 2, title: "02. Pure: Quadratic Equations & Polynomials — වර්ගජ සමීකරණ හා බහුපද", hidden: false },
      { id: "cm_03", order: 3, title: "03. Pure: Trigonometry — ත්‍රිකෝණමිතිය", hidden: false },
      { id: "cm_04", order: 4, title: "04. Pure: Coordinate Geometry (Straight Line & Circle) — ඛණ්ඩාංක ජ්‍යාමිතිය (සරල රේඛාව හා වෘත්තය)", hidden: false },
      { id: "cm_05", order: 5, title: "05. Pure: Limits & Differentiation — සීමා හා අවකලනය", hidden: false },
      { id: "cm_06", order: 6, title: "06. Pure: Integration — අනුකලනය", hidden: false },
      { id: "cm_07", order: 7, title: "07. Pure: Series, Matrices & Determinants — ශ්‍රේණි, න්‍යාස හා නිශ්චායක", hidden: false },
      { id: "cm_08", order: 8, title: "08. Pure: Complex Numbers, Permutations & Binomial — සංකීර්ණ සංඛ්‍යා, සංකරණ හා ද්විපද ප්‍රමේයය", hidden: false },
      { id: "cm_09", order: 9, title: "09. Applied: Vectors & Kinematics — දෛශික හා චාලක විද්‍යාව", hidden: false },
      { id: "cm_10", order: 10, title: "10. Applied: Newton's Laws, Equilibrium & Friction — නිව්ටන් නියම, සමතුලිතතාවය හා ඝර්ෂණය", hidden: false },
      { id: "cm_11", order: 11, title: "11. Applied: Work, Power, Energy & Impulse — කාර්යය, ක්ෂමතාවය, ශක්තිය හා ආවේගය", hidden: false },
      { id: "cm_12", order: 12, title: "12. Applied: Circular Motion, SHM & Centre of Mass — වෘත්ත චලිතය, සරල අනුවර්තී චලිතය හා ස්කන්ධ කේන්ද්‍රය", hidden: false },
      { id: "cm_13", order: 13, title: "13. Applied: Probability & Statistics — සම්භාවිතාව හා සංඛ්‍යානය", hidden: false }
    ]
  },

  mediumLabels: {
    sm: "Sinhala Medium",
    em: "English Medium",
    tm: "Tamil Medium"
  },

  sampleResources: {}
};
