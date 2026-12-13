export type RevisionClassBand = 'Class 5–6' | 'Class 7–8' | 'Class 9–10' | 'Class 11–12';

export interface RevisionVaultCard {
  id: string;
  classBand: RevisionClassBand;
  subject: string;
  chapterTitle: string;
  formulas: string[];
  quickTip: string;
  practiceSubjectHint: string;
}

export const REVISION_CLASS_BANDS: RevisionClassBand[] = [
  'Class 5–6',
  'Class 7–8',
  'Class 9–10',
  'Class 11–12',
];

export const REVISION_VAULT_CARDS: RevisionVaultCard[] = [
  // Class 5-6
  {
    id: 'rv-56-math-frac',
    classBand: 'Class 5–6',
    subject: 'Mathematics',
    chapterTitle: 'Fractions, Decimals, LCM & HCF',
    formulas: [
      'Product of Two Numbers = HCF × LCM',
      'HCF of Fractions = HCF(Numerators) ÷ LCM(Denominators)',
      'LCM of Fractions = LCM(Numerators) ÷ HCF(Denominators)',
      'Fraction to % = (Numerator ÷ Denominator) × 100',
    ],
    quickTip: 'Always convert mixed fractions to improper fractions before multiplying or dividing.',
    practiceSubjectHint: 'Quantitative Aptitude',
  },
  {
    id: 'rv-56-math-mens',
    classBand: 'Class 5–6',
    subject: 'Mathematics',
    chapterTitle: 'Perimeter, Area & Unitary Method',
    formulas: [
      'Perimeter of Rectangle = 2 × (Length + Breadth)',
      'Area of Rectangle = Length × Breadth · Square = Side²',
      'Perimeter of Square = 4 × Side · Triangle = a + b + c',
      '1 Hectare = 10,000 m² · 1 km = 1,000 m',
    ],
    quickTip: 'Check units first — convert cm and m into the same unit before multiplying.',
    practiceSubjectHint: 'Quantitative Aptitude',
  },
  {
    id: 'rv-56-sci-food',
    classBand: 'Class 5–6',
    subject: 'Science',
    chapterTitle: 'Nutrients, Vitamins & Deficiency Diseases',
    formulas: [
      'Vitamin A → Night Blindness · Vitamin B1 → Beriberi',
      'Vitamin C → Scurvy · Vitamin D → Rickets',
      'Iodine Deficiency → Goitre · Iron → Anaemia',
      'Photosynthesis: 6CO₂ + 6H₂O (Sunlight/Chlorophyll) → C₆H₁₂O₆ + 6O₂',
    ],
    quickTip: 'Water-soluble vitamins are B-complex & C; fat-soluble are A, D, E, K.',
    practiceSubjectHint: 'General Science',
  },
  {
    id: 'rv-56-eng-grammar',
    classBand: 'Class 5–6',
    subject: 'English & Reasoning',
    chapterTitle: 'Parts of Speech, Articles & Number Series',
    formulas: [
      'Use "an" before vowel SOUNDS (an honest boy, an umbrella), not just vowel letters',
      'Subject-Verb Agreement: Singular subject + singular verb (He goes, They go)',
      'Odd-one-out & Pattern Series: Check difference (+d), square (n²), or alternate terms',
    ],
    quickTip: 'Pronounce the first syllable aloud mentally to pick "a" vs "an" accurately.',
    practiceSubjectHint: 'Logical Reasoning',
  },

  // Class 7-8
  {
    id: 'rv-78-math-pct',
    classBand: 'Class 7–8',
    subject: 'Mathematics',
    chapterTitle: 'Percentage, Profit-Loss & Compound Interest',
    formulas: [
      'Profit % = (Profit ÷ CP) × 100 · Loss % = (Loss ÷ CP) × 100',
      'Simple Interest (SI) = (P × R × T) ÷ 100',
      'Compound Amount A = P × (1 + R/100)ⁿ',
      'Successive Discount Equivalent = a + b − (ab ÷ 100)%',
    ],
    quickTip: 'For NMMS & Scholarship speed tests, memorize 1/4=25%, 1/5=20%, 1/8=12.5%, 1/3=33.33%.',
    practiceSubjectHint: 'Quantitative Aptitude',
  },
  {
    id: 'rv-78-math-alg',
    classBand: 'Class 7–8',
    subject: 'Mathematics',
    chapterTitle: 'Algebraic Identities & Exponents',
    formulas: [
      '(a + b)² = a² + 2ab + b² · (a − b)² = a² − 2ab + b²',
      'a² − b² = (a + b)(a − b)',
      'aᵐ × aⁿ = aᵐ⁺ⁿ · (aᵐ)ⁿ = aᵐⁿ · a⁰ = 1 (a ≠ 0)',
      'Sum of interior angles of an n-sided polygon = (n − 2) × 180°',
    ],
    quickTip: 'Use (a+b)(a−b) to multiply numbers fast: 97 × 103 = (100−3)(100+3) = 10000 − 9 = 9991.',
    practiceSubjectHint: 'Quantitative Aptitude',
  },
  {
    id: 'rv-78-sci-force',
    classBand: 'Class 7–8',
    subject: 'Science',
    chapterTitle: 'Force, Pressure, Light & Microorganisms',
    formulas: [
      'Pressure = Force ÷ Area (SI Unit: Pascal = N/m²)',
      'Laws of Reflection: Angle of Incidence (∠i) = Angle of Reflection (∠r)',
      'Speed of Sound increases in order: Gas < Liquid < Solid',
      'Rhizobium bacteria fix atmospheric Nitrogen in leguminous root nodules',
    ],
    quickTip: 'Smaller contact area produces higher pressure for the same applied force.',
    practiceSubjectHint: 'General Science',
  },
  {
    id: 'rv-78-sst-const',
    classBand: 'Class 7–8',
    subject: 'Social Science',
    chapterTitle: 'Indian Constitution & Freedom Movement Landmarks',
    formulas: [
      'Constitution Adopted: 26 Nov 1949 · Enforced: 26 Jan 1950',
      'Revolt of 1857 · Swadeshi 1905 · Non-Cooperation 1920 · Dandi March 1930 · Quit India 1942',
      'Fundamental Rights: Articles 14–32 (6 Rights, Right to Property removed by 44th Amendment)',
      'Parliament = President + Lok Sabha (Lower House) + Rajya Sabha (Upper House)',
    ],
    quickTip: 'NMMS SAT frequently tests chronological order of freedom struggle movements.',
    practiceSubjectHint: 'General Science',
  },

  // Class 9-10
  {
    id: 'rv-910-math-quad',
    classBand: 'Class 9–10',
    subject: 'Mathematics',
    chapterTitle: 'Quadratic Equations, AP & Trigonometry',
    formulas: [
      'Quadratic Roots: x = [−b ± √(b² − 4ac)] ÷ (2a) · Discriminant D = b² − 4ac',
      'AP nth Term: aₙ = a + (n − 1)d · Sum Sₙ = (n/2)[2a + (n − 1)d]',
      'sin²θ + cos²θ = 1 · sec²θ − tan²θ = 1 · csc²θ − cot²θ = 1',
      'Distance Formula: √[(x₂ − x₁)² + (y₂ − y₁)²]',
    ],
    quickTip: 'If D > 0 roots are real & distinct; D = 0 real & equal; D < 0 no real roots.',
    practiceSubjectHint: 'Quantitative Aptitude',
  },
  {
    id: 'rv-910-phy-elec',
    classBand: 'Class 9–10',
    subject: 'Physics & Chemistry',
    chapterTitle: 'Motion, Ohm Law, Optics & Chemical Reactions',
    formulas: [
      'Equations of Motion: v = u + at · s = ut + ½at² · v² = u² + 2as',
      'Ohm Law: V = I × R · Electric Power P = V×I = I²R = V²/R',
      'Mirror Formula: 1/f = 1/v + 1/u · Lens Formula: 1/f = 1/v − 1/u',
      'pH < 7 Acidic · pH = 7 Neutral · pH > 7 Basic (Alkaline)',
    ],
    quickTip: 'Remember New Cartesian Sign Convention: focal length of Convex mirror/lens is +ve, Concave is −ve.',
    practiceSubjectHint: 'General Science',
  },
  {
    id: 'rv-910-bio-life',
    classBand: 'Class 9–10',
    subject: 'Biology',
    chapterTitle: 'Cell Organelles, Life Processes & Heredity',
    formulas: [
      'Mitochondria = Powerhouse (ATP) · Ribosome = Protein Synthesis · Lysosome = Suicidal Bag',
      'Human Heart: 4 Chambers · Normal BP = 120/80 mmHg · Nephron = Unit of Kidney',
      'Xylem transports Water (unidirectional) · Phloem transports Food (bidirectional)',
      'Mendel Monohybrid Ratio: Phenotype 3:1 · Genotype 1:2:1',
    ],
    quickTip: 'Aerobic respiration yields 38 ATP per glucose, anaerobic yields only 2 ATP.',
    practiceSubjectHint: 'General Science',
  },
  {
    id: 'rv-910-cs-logic',
    classBand: 'Class 9–10',
    subject: 'Computer & Reasoning',
    chapterTitle: 'Binary Numbers, Logic Gates & Coding-Decoding',
    formulas: [
      'Binary to Decimal: Multiply bits by powers of 2 from right (2⁰, 2¹, 2², ...)',
      '1 Byte = 8 Bits · 1 KB = 1024 Bytes · 1 MB = 1024 KB',
      'Alphabet Reverse Pair Sum = 27 (A=1 & Z=26 → 1+26=27; M=13 & N=14)',
    ],
    quickTip: 'Use EJOTY (5, 10, 15, 20, 25) to decode any letter position in 1 second.',
    practiceSubjectHint: 'Computer Science & AI',
  },

  // Class 11-12
  {
    id: 'rv-1112-math-calc',
    classBand: 'Class 11–12',
    subject: 'Mathematics',
    chapterTitle: 'Calculus, Matrices, Vectors & Probability',
    formulas: [
      'd/dx (xⁿ) = n·xⁿ⁻¹ · d/dx (eˣ) = eˣ · d/dx (ln x) = 1/x · d/dx (sin x) = cos x',
      '∫ xⁿ dx = xⁿ⁺¹/(n+1) + C (n ≠ −1) · ∫ (1/x) dx = ln|x| + C',
      'Bayes Theorem: P(A|B) = [P(B|A)·P(A)] ÷ P(B)',
      'Dot Product: a·b = |a||b|cosθ · Cross Product: |a×b| = |a||b|sinθ',
    ],
    quickTip: 'Check L-Hôpital rule quickly whenever limits evaluate to 0/0 or ∞/∞.',
    practiceSubjectHint: 'Quantitative Aptitude',
  },
  {
    id: 'rv-1112-phy-modern',
    classBand: 'Class 11–12',
    subject: 'Physics',
    chapterTitle: 'Electrostatics, Magnetism, EM Waves & Modern Physics',
    formulas: [
      'Coulomb Force: F = k·q₁q₂ / r² (k = 9 × 10⁹ N·m²/C²)',
      'Einstein Photoelectric Eq: hν = φ₀ + Kₘₐₓ = hν₀ + eV₀',
      'de Broglie Wavelength: λ = h / p = h / (mv)',
      'Capacitor Energy: U = ½CV² = Q²/(2C) · Inductor Energy: U = ½LI²',
    ],
    quickTip: 'In series, Charge Q stays same on capacitors; in parallel, Voltage V stays same.',
    practiceSubjectHint: 'General Science',
  },
  {
    id: 'rv-1112-chem-phys',
    classBand: 'Class 11–12',
    subject: 'Chemistry',
    chapterTitle: 'Thermodynamics, Electrochemistry & Organic Reagents',
    formulas: [
      'First Law: ΔU = q + w · Gibbs Free Energy: ΔG = ΔH − TΔS (ΔG < 0 spontaneous)',
      'Nernst Eq (298K): E = E° − (0.0591/n) log₁₀([Products]/[Reactants])',
      'Ideal Gas: PV = nRT (R = 0.0821 L·atm·mol⁻¹·K⁻¹)',
      'pH + pOH = 14 at 298 K · Molarity M = moles of solute ÷ Volume(L)',
    ],
    quickTip: 'Markovnikov Rule: Negative part of addendum adds to the double-bond carbon with fewer hydrogens.',
    practiceSubjectHint: 'General Science',
  },
  {
    id: 'rv-1112-cs-ai',
    classBand: 'Class 11–12',
    subject: 'Computer Science & AI',
    chapterTitle: 'Time Complexity, SQL, Networking & AI Basics',
    formulas: [
      'Binary Search = O(log n) · Merge Sort = O(n log n) · Bubble/Insertion Worst = O(n²)',
      'Stack = LIFO (Last In First Out) · Queue = FIFO (First In First Out)',
      'SQL Order: SELECT → FROM → WHERE → GROUP BY → HAVING → ORDER BY',
      'TCP = Connection-oriented reliable · UDP = Fast connectionless · HTTPS Port = 443',
    ],
    quickTip: 'Remember WHERE filters rows BEFORE grouping, whereas HAVING filters groups AFTER GROUP BY.',
    practiceSubjectHint: 'Computer Science & AI',
  },
];
