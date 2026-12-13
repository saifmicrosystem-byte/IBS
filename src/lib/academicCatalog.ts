export type AcademicClassLevel = 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export type AcademicBoardId = 'NCERT' | 'CBSE' | 'ICSE_ISC' | 'STATE_BOARD';

export interface AcademicBoardOption {
  id: AcademicBoardId;
  label: string;
  shortDesc: string;
}

export interface AcademicSubjectItem {
  name: string;
  topicsPreview: string;
  streamTag?: string;
}

export interface AcademicSelection {
  classLevel: AcademicClassLevel;
  board: AcademicBoardId;
  boardLabel: string;
  subject: string;
}

export const ACADEMIC_CLASSES: Array<{
  level: AcademicClassLevel;
  label: string;
  stageLabel: string;
}> = [
  { level: 5, label: 'Class 5', stageLabel: 'Primary Foundation' },
  { level: 6, label: 'Class 6', stageLabel: 'Upper Primary' },
  { level: 7, label: 'Class 7', stageLabel: 'Middle Foundation' },
  { level: 8, label: 'Class 8', stageLabel: 'Middle Scholarship' },
  { level: 9, label: 'Class 9', stageLabel: 'Secondary Prep' },
  { level: 10, label: 'Class 10', stageLabel: 'Board Exam' },
  { level: 11, label: 'Class 11', stageLabel: 'Senior Secondary' },
  { level: 12, label: 'Class 12', stageLabel: 'Final Board' },
];

export function getBoardsForClass(classLevel: AcademicClassLevel): AcademicBoardOption[] {
  const cisceLabel = classLevel >= 11 ? 'ISC' : 'ICSE';
  return [
    { id: 'NCERT', label: 'NCERT', shortDesc: 'National Curriculum' },
    { id: 'CBSE', label: 'CBSE', shortDesc: 'Central Board' },
    { id: 'ICSE_ISC', label: cisceLabel, shortDesc: classLevel >= 11 ? 'CISCE Class 11–12' : 'CISCE Class 5–10' },
    { id: 'STATE_BOARD', label: 'State Board', shortDesc: 'UP / Bihar / MH / RBSE' },
  ];
}

export function getBoardDisplayLabel(classLevel: AcademicClassLevel, board: AcademicBoardId): string {
  if (board === 'ICSE_ISC') return classLevel >= 11 ? 'ISC' : 'ICSE';
  if (board === 'STATE_BOARD') return 'State Board';
  return board;
}

export function formatAcademicSubjectKey(
  classLevel: AcademicClassLevel | number,
  boardLabel: string,
  subjectName: string
): string {
  return `Class ${classLevel} · ${boardLabel} · ${subjectName}`;
}

export function getSubjectsForClassAndBoard(
  classLevel: AcademicClassLevel,
  board: AcademicBoardId
): AcademicSubjectItem[] {
  if (classLevel === 5 || classLevel === 6) {
    if (board === 'ICSE_ISC' && classLevel === 6) {
      return [
        {
          name: 'Mathematics',
          topicsPreview: 'Number System, Integers, Fractions, Ratio, Basic Algebra & Mensuration',
        },
        {
          name: 'Physics',
          topicsPreview: 'Physical Quantities & Measurement, Force, Friction, Light & Magnetism',
        },
        {
          name: 'Chemistry',
          topicsPreview: 'Matter, Elements & Compounds, Mixtures, Air & Atmosphere',
        },
        {
          name: 'Biology',
          topicsPreview: 'The Leaf & Flower, Cell Basics, Human Digestive & Respiratory System',
        },
        {
          name: 'History & Civics',
          topicsPreview: 'Mesopotamia, Indus Valley Civilisation, Vedic Age & Rural Self-Government',
        },
        {
          name: 'Geography',
          topicsPreview: 'Maps & Globes, Major Landforms, Water Bodies & Agriculture',
        },
        {
          name: 'English',
          topicsPreview: 'Parts of Speech, Tenses, Conjunctions, Vocabulary & Comprehension',
        },
        {
          name: 'Computer Applications',
          topicsPreview: 'Computer Languages, File Management, Flowcharts & Scratch Coding',
        },
      ];
    }

    if (board === 'ICSE_ISC') {
      return [
        {
          name: 'Mathematics',
          topicsPreview: 'Large Numbers, HCF & LCM, Fractions, Decimals, Percentage & Perimeter',
        },
        {
          name: 'Science',
          topicsPreview: 'Circulatory & Skeletal Systems, Plant Reproduction, Matter, Light & Simple Machines',
        },
        {
          name: 'Social Science',
          topicsPreview: 'Early Humans, Continents & Oceans, Climate Zones & Indian Constitution',
        },
        {
          name: 'English',
          topicsPreview: 'Nouns, Pronouns, Verbs, Tenses, Punctuation & Comprehension',
        },
        {
          name: 'Hindi',
          topicsPreview: 'Hindi Vyakaran, Sangya, Sarvanam, Visheshan, Vilom & Muhavare',
        },
        {
          name: 'Computer Applications',
          topicsPreview: 'Generations of Computers, MS PowerPoint, Scratch & Safe Internet',
        },
      ];
    }

    return [
      {
        name: 'Mathematics',
        topicsPreview:
          classLevel === 5
            ? 'Large Numbers, Factors & Multiples, Fractions, Decimals & Area'
            : 'Knowing Numbers, Integers, Fractions, Ratio-Proportion & Basic Geometry',
      },
      {
        name: 'Science',
        topicsPreview:
          classLevel === 5
            ? 'EVS & Basic Science: Digestion, Seed Germination, Water, Space & Simple Machines'
            : 'Food & Nutrients, Separation of Substances, Motion, Light, Electricity & Magnets',
      },
      {
        name: 'Social Science',
        topicsPreview:
          classLevel === 5
            ? 'Earth & Globes, Continents, Freedom Heroes, Farming & Heritage'
            : 'Harappan Civilisation, Vedic Period, Panchayati Raj, Motions of Earth & Maps',
      },
      {
        name: 'English',
        topicsPreview:
          classLevel === 5
            ? 'Parts of Speech, Articles, Simple Tenses, Synonyms & Antonyms'
            : 'Sentence Types, Active-Passive Basics, Prepositions & Vocabulary',
      },
      {
        name: 'Hindi',
        topicsPreview:
          classLevel === 5
            ? 'संज्ञा, सर्वनाम, लिंग, वचन, विलोम और पर्यायवाची शब्द'
            : 'संज्ञा, विशेषण, कारक, उपसर्ग-प्रत्यय, संधि एवं मुहावरे',
      },
      {
        name: 'Computer Science',
        topicsPreview:
          classLevel === 5
            ? 'Hardware & Software, Keyboard Shortcuts, MS Word & Internet Basics'
            : 'Binary Basics, Spreadsheets, Algorithms, Scratch & Cyber Safety',
      },
    ];
  }

  if (classLevel === 7 || classLevel === 8) {
    if (board === 'ICSE_ISC') {
      return [
        {
          name: 'Mathematics',
          topicsPreview:
            classLevel === 7
              ? 'Integers, Fractions, Linear Equations, Ratio & Triangles'
              : 'Rational Numbers, Exponents, Factorisation, Mensuration',
        },
        {
          name: 'Physics',
          topicsPreview:
            classLevel === 7
              ? 'Motion, Heat, Light, Sound & Electricity'
              : 'Force, Pressure, Refraction, Heat Transfer & Magnetism',
        },
        {
          name: 'Chemistry',
          topicsPreview:
            classLevel === 7
              ? 'Matter, Physical & Chemical Changes, Acids & Bases'
              : 'Atomic Structure, Chemical Reactions, Metals & Non-Metals',
        },
        {
          name: 'Biology',
          topicsPreview:
            classLevel === 7
              ? 'Plant & Animal Tissues, Photosynthesis, Classification'
              : 'Transport in Plants, Circulatory & Nervous System',
        },
        {
          name: 'History & Civics',
          topicsPreview:
            classLevel === 7
              ? 'Medieval India, Delhi Sultanate, Constitution Basics'
              : 'Modern India, 1857 Revolt, Union Legislature & Judiciary',
        },
        {
          name: 'Geography',
          topicsPreview:
            classLevel === 7
              ? 'Atmosphere, Weathering, Europe, Africa & Australia'
              : 'Population, Migration, Asia & Indian Natural Vegetation',
        },
        {
          name: 'English',
          topicsPreview: 'Grammar, Active-Passive Voice, Comprehension & Vocabulary',
        },
        {
          name: 'Computer Applications',
          topicsPreview: 'Number Systems, Spreadsheets, Algorithms & Coding Basics',
        },
      ];
    }

    return [
      {
        name: 'Mathematics',
        topicsPreview:
          classLevel === 7
            ? 'Integers, Fractions, Simple Equations, Triangles & Area'
            : 'Rational Numbers, Linear Equations, Squares, Mensuration',
      },
      {
        name: 'Science',
        topicsPreview:
          classLevel === 7
            ? 'Nutrition, Heat, Acids & Bases, Motion, Electric Current'
            : 'Microorganisms, Force & Pressure, Sound, Light & Combustion',
      },
      {
        name: 'Social Science',
        topicsPreview:
          classLevel === 7
            ? 'Medieval History, Equality, Democracy, Environment'
            : 'Colonial India, Indian Constitution, Resources & Agriculture',
      },
      {
        name: 'English',
        topicsPreview: 'Tenses, Prepositions, Active/Passive & Comprehension',
      },
      {
        name: 'Hindi',
        topicsPreview: 'Hindi Vyakaran, Sandhi, Samas, Muhavare & Sahitya',
      },
      {
        name: 'Computer Science',
        topicsPreview: 'Binary Basics, Cyber Safety, Logic & Flowchart Fundamentals',
      },
    ];
  }

  if (classLevel === 9 || classLevel === 10) {
    if (board === 'ICSE_ISC') {
      return [
        {
          name: 'Mathematics',
          topicsPreview:
            classLevel === 9
              ? 'Expansion, Factorisation, Trigonometry & Triangles'
              : 'GST, Quadratic Equations, Circles, Trigonometry & Probability',
        },
        {
          name: 'Physics',
          topicsPreview:
            classLevel === 9
              ? 'Laws of Motion, Gravitation, Fluids & Sound Waves'
              : 'Force, Work & Energy, Optics, Electromagnetism & Radioactivity',
        },
        {
          name: 'Chemistry',
          topicsPreview:
            classLevel === 9
              ? 'Atomic Structure, Periodic Table & Gas Laws'
              : 'Chemical Bonding, Acids/Bases, Metallurgy & Organic Chemistry',
        },
        {
          name: 'Biology',
          topicsPreview:
            classLevel === 9
              ? 'Cell Organelles, Flower Structure, Respiration & Hygiene'
              : 'Genetics, Transpiration, Circulatory & Endocrine Systems',
        },
        {
          name: 'History & Civics',
          topicsPreview:
            classLevel === 9
              ? 'Harappan & Vedic Age, Mauryan Empire, Indian Constitution'
              : 'Freedom Struggle, World Wars, Parliament & Supreme Court',
        },
        {
          name: 'Geography',
          topicsPreview:
            classLevel === 9
              ? 'Earth Structure, Rocks, Volcanoes & Natural Regions'
              : 'Climate of India, Soils, Water Resources & Industries',
      },
        {
          name: 'English',
          topicsPreview: 'Synthesis, Transformation of Sentences & Vocabulary',
        },
        {
          name: 'Computer Applications',
          topicsPreview: 'Java OOP Basics, Loops, Arrays & String Methods',
        },
      ];
    }

    return [
      {
        name: 'Mathematics',
        topicsPreview:
          classLevel === 9
            ? 'Number Systems, Polynomials, Coordinate Geometry & Heron Formula'
            : 'Real Numbers, Quadratics, Trigonometry, Circles & Statistics',
      },
      {
        name: 'Science',
        topicsPreview:
          classLevel === 9
            ? 'Laws of Motion, Atoms & Molecules, Tissues & Work-Energy'
            : 'Chemical Reactions, Electricity, Light, Life Processes & Heredity',
      },
      {
        name: 'Social Science',
        topicsPreview:
          classLevel === 9
            ? 'French Revolution, Indian Physical Features, Constitutional Design'
            : 'Nationalism in India, Federalism, Resources & Money-Credit',
      },
      {
        name: 'English',
        topicsPreview: 'Modals, Reported Speech, Determiners & Reading Skills',
      },
      {
        name: 'Hindi',
        topicsPreview: 'Vyakaran, Ras, Alankar, Pad Parichay & Rachna',
      },
      {
        name: 'Information Technology',
        topicsPreview: 'Digital Documentation, Spreadsheets, DBMS & Cyber Security',
      },
    ];
  }

  // Class 11 & Class 12 across NCERT / CBSE / ISC / State Board
  return [
    {
      name: 'Physics',
      streamTag: 'Science',
      topicsPreview:
        classLevel === 11
          ? 'Kinematics, Laws of Motion, Gravitation & Thermodynamics'
          : 'Electrostatics, Current Electricity, Optics & Semiconductors',
    },
    {
      name: 'Chemistry',
      streamTag: 'Science',
      topicsPreview:
        classLevel === 11
          ? 'Mole Concept, Atomic Structure, Chemical Bonding & Equilibrium'
          : 'Solutions, Electrochemistry, Coordination Compounds & Biomolecules',
    },
    {
      name: 'Mathematics',
      streamTag: 'Science / Commerce',
      topicsPreview:
        classLevel === 11
          ? 'Sets, Trigonometry, Complex Numbers, Conics & Limits'
          : 'Matrices, Determinants, Calculus, Vectors & Linear Programming',
    },
    {
      name: 'Biology',
      streamTag: 'Science',
      topicsPreview:
        classLevel === 11
          ? 'Biological Classification, Cell Cycle, Plant & Human Physiology'
          : 'Reproduction, Molecular Genetics, Biotechnology & Ecology',
    },
    {
      name: 'Computer Science',
      streamTag: 'Science / Tech',
      topicsPreview:
        classLevel === 11
          ? 'Python Programming, Boolean Logic, Lists & Cyber Ethics'
          : 'Functions, File Handling, Stack/Queue, SQL & Computer Networks',
    },
    {
      name: 'Accountancy',
      streamTag: 'Commerce',
      topicsPreview:
        classLevel === 11
          ? 'Accounting Principles, Journal, Trial Balance & Depreciation'
          : 'Partnership Accounts, Share Capital, Debentures & Cash Flow',
    },
    {
      name: 'Business Studies',
      streamTag: 'Commerce',
      topicsPreview:
        classLevel === 11
          ? 'Forms of Business, E-Business & Internal Trade'
          : 'Principles of Management, Planning, Staffing & Marketing',
    },
    {
      name: 'Economics',
      streamTag: 'Commerce / Arts',
      topicsPreview:
        classLevel === 11
          ? 'Microeconomics, Consumer Equilibrium, Demand & Cost Curves'
          : 'National Income, Money & Banking, Balance of Payments & GDP',
    },
    {
      name: 'History',
      streamTag: 'Arts / Humanities',
      topicsPreview:
        classLevel === 11
          ? 'Mesopotamia, Roman Empire, Nomadic Empires & Industrialisation'
          : 'Harappan Civilisation, Bhakti-Sufi Traditions, 1857 & Constitution',
    },
    {
      name: 'Political Science',
      streamTag: 'Arts / Humanities',
      topicsPreview:
        classLevel === 11
          ? 'Indian Constitution, Fundamental Rights, Federalism & Liberty'
          : 'Contemporary World Politics, Nation Building & Globalisation',
    },
    {
      name: 'Geography',
      streamTag: 'Arts / Humanities',
      topicsPreview:
        classLevel === 11
          ? 'Geomorphology, Climatology, Oceanography & India Physical'
          : 'Human Geography, Population, Transport & Resource Planning',
    },
    {
      name: 'English Core',
      streamTag: 'Compulsory',
      topicsPreview: 'Comprehension, Formal Writing, Literary Devices & Grammar',
    },
  ];
}
