export type LookupLang = 'en' | 'hi' | 'gu';

export interface ConceptEntry {
  term: string;
  partOfSpeech: string;
  phonetic?: string;
  definition: string;
  example?: string;
  hindi?: string;
  gujarati?: string;
  related?: string[];
  source: 'offline-glossary' | 'dictionary-api' | 'wikipedia' | 'fallback';
}

export interface CaptionSegment {
  type: 'cue' | 'word' | 'space';
  text: string;
  cleanWord?: string;
}

const SOUND_CUE_RE = /(\[[^\]]+\]|\([^)]+\)|♪[^♪]+♪)/g;

/** Splits caption text into clickable words and styled non-speech sound cues like [music] or [applause]. */
export function tokenizeCaptionLine(text: string): CaptionSegment[] {
  const out: CaptionSegment[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  SOUND_CUE_RE.lastIndex = 0;

  const pushPlain = (chunk: string) => {
    const parts = chunk.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        out.push({ type: 'space', text: part });
      } else {
        const clean = normalizeLookupTerm(part);
        if (clean.length >= 2) {
          out.push({ type: 'word', text: part, cleanWord: clean });
        } else {
          out.push({ type: 'space', text: part });
        }
      }
    }
  };

  while ((match = SOUND_CUE_RE.exec(text)) !== null) {
    if (match.index > lastIdx) {
      pushPlain(text.slice(lastIdx, match.index));
    }
    out.push({ type: 'cue', text: match[0] });
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) {
    pushPlain(text.slice(lastIdx));
  }
  return out;
}

export function normalizeLookupTerm(raw: string): string {
  return raw
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .replace(/\s+/g, ' ');
}

interface OfflineDef {
  pos: string;
  phonetic?: string;
  def: string;
  ex?: string;
  hi: string;
  gu: string;
  related?: string[];
}

// Curated 100% offline study glossary (100+ terms & multi-word concepts across SSC Maths, Reasoning, Science, Polity, Economy, English & CS)
const OFFLINE_GLOSSARY: Record<string, OfflineDef> = {
  // === MATHEMATICS / QUANT ===
  trigonometry: {
    pos: 'Mathematics',
    phonetic: '/ˌtrɪɡ.əˈnɒm.ə.tri/',
    def: 'Branch of mathematics dealing with relationships between side lengths and angles of triangles (sin, cos, tan).',
    ex: 'sin²θ + cos²θ = 1 | tan θ = sin θ / cos θ',
    hi: 'त्रिकोणमिति — त्रिभुज की भुजाओं और कोणों के संबंध का अध्ययन।',
    gu: 'ત્રિકોણમિતિ — ત્રિકોણની બાજુઓ અને ખૂણાઓ વચ્ચેના સંબંધનો અભ્યાસ.',
    related: ['hypotenuse', 'pythagoras theorem', 'tangent'],
  },
  hypotenuse: {
    pos: 'Geometry',
    phonetic: '/haɪˈpɒt.ə.njuːz/',
    def: 'The longest side of a right-angled triangle, always opposite the 90° right angle.',
    ex: 'h² = base² + perpendicular²',
    hi: 'कर्ण — समकोण त्रिभुज की सबसे लंबी भुजा (90° कोण के सामने)।',
    gu: 'કર્ણ — કાટકોણ ત્રિકોણની સૌથી લાંબી બાજુ (90° ખૂણાની સામે).',
    related: ['pythagoras theorem', 'perpendicular', 'trigonometry'],
  },
  'pythagoras theorem': {
    pos: 'Geometry',
    def: 'In any right-angled triangle, the square of the hypotenuse equals the sum of the squares of the other two sides.',
    ex: 'a² + b² = c² (e.g., 3-4-5, 5-12-13, 8-15-17 triplets)',
    hi: 'पाइथागोरस प्रमेय — समकोण त्रिभुज में कर्ण² = आधार² + लम्ब²।',
    gu: 'પાયથાગોરસ પ્રમેય — કાટકોણ ત્રિકોણમાં કર્ણ² = પાયો² + વેધ².',
    related: ['hypotenuse', 'trigonometry'],
  },
  algebra: {
    pos: 'Mathematics',
    phonetic: '/ˈæl.dʒɪ.brə/',
    def: 'Area of mathematics using letters and symbols to represent numbers and quantities in formulas and equations.',
    ex: '(a + b)² = a² + 2ab + b² | a² - b² = (a-b)(a+b)',
    hi: 'बीजगणित — समीकरणों में संख्याओं के स्थान पर अक्षरों/प्रतीकों का उपयोग।',
    gu: 'બીજગણિત — સમીકરણોમાં સંખ્યાઓને બદલે અક્ષરો અને ચિહ્નોનો ઉપયોગ.',
    related: ['quadratic', 'polynomial', 'equation'],
  },
  equation: {
    pos: 'Algebra',
    phonetic: '/ɪˈkweɪ.ʒən/',
    def: 'Mathematical statement asserting that two expressions are equal, connected by an equals sign (=).',
    ex: '2x + 5 = 15 ⇒ x = 5',
    hi: 'समीकरण — दो बीजीय व्यंजकों की बराबरी (=) दर्शाने वाला गणितीय कथन।',
    gu: 'સમીકરણ — બે પદાવલિઓ સમાન (=) છે તે દર્શાવતું ગાણિતિક વિધાન.',
    related: ['quadratic', 'algebra', 'polynomial'],
  },
  geometry: {
    pos: 'Mathematics',
    phonetic: '/dʒiˈɒm.ə.tri/',
    def: 'Study of shapes, sizes, angles, positions, and properties of 2D/3D space.',
    hi: 'ज्यामिति — आकृतियों, कोणों और स्थान के गुणों का अध्ययन।',
    gu: 'ભૂમિતિ — આકારો, ખૂણાઓ અને જગ્યાના ગુણધર્મોનો અભ્યાસ.',
    related: ['congruent', 'tangent', 'chord'],
  },
  mensuration: {
    pos: 'Mathematics',
    def: 'Branch of mathematics measuring geometric lengths, perimeters, surface areas, and volumes of 2D and 3D figures.',
    ex: 'Cylinder Volume = πr²h | Sphere = (4/3)πr³',
    hi: 'क्षेत्रमिति — 2D व 3D आकृतियों का परिमाप, क्षेत्रफल और आयतन निकालना।',
    gu: 'ક્ષેત્રમિતિ — 2D અને 3D આકારોની પરિમિતિ, ક્ષેત્રફળ અને ઘનફળ શોધવું.',
    related: ['perimeter', 'circumference', 'volume'],
  },
  percentage: {
    pos: 'Arithmetic',
    phonetic: '/pəˈsen.tɪdʒ/',
    def: 'A number or ratio expressed as a fraction of 100 (symbol %).',
    ex: '25% = 1/4 | 16.66% = 1/6 | 12.5% = 1/8',
    hi: 'प्रतिशत — प्रति सौ (100) पर व्यक्त की जाने वाली संख्या या अनुपात।',
    gu: 'ટકાવારી — 100 ના ભાગ તરીકે દર્શાવાતી સંખ્યા કે ગુણોત્તર.',
    related: ['ratio', 'profit and loss', 'discount'],
  },
  ratio: {
    pos: 'Arithmetic',
    def: 'Comparison of two quantities of the same unit showing how many times one contains the other (a : b).',
    hi: 'अनुपात — समान इकाई वाली दो मात्राओं की तुलना (a : b)।',
    gu: 'ગુણોત્તર — સમાન એકમ ધરાવતા બે જથ્થાઓની સરખામણી (a : b).',
    related: ['proportion', 'percentage', 'mixture'],
  },
  proportion: {
    pos: 'Arithmetic',
    def: 'An equation stating that two ratios are equal (a : b :: c : d, so product of extremes a×d = product of means b×c).',
    ex: 'Mean proportional of a & b = √(ab)',
    hi: 'समानुपात — जब दो अनुपात आपस में बराबर हों (a×d = b×c)।',
    gu: 'પ્રમાણ — જ્યારે બે ગુણોત્તર સમાન હોય (a×d = b×c).',
    related: ['ratio', 'average'],
  },
  'profit and loss': {
    pos: 'Arithmetic',
    def: 'Calculation of financial gain (SP > CP) or loss (CP > SP) relative to Cost Price.',
    ex: 'Profit% = ((SP - CP) / CP) × 100',
    hi: 'लाभ और हानि — क्रय मूल्य (CP) व विक्रय मूल्य (SP) के अंतर की गणना।',
    gu: 'નફો અને નુકસાન — ખરીદ કિંમત (CP) અને વેચાણ કિંમત (SP) વચ્ચેના તફાવતની ગણતરી.',
    related: ['discount', 'percentage'],
  },
  discount: {
    pos: 'Arithmetic',
    def: 'Reduction offered on the Marked Price (MP) of an item before selling.',
    ex: 'Discount% = ((MP - SP) / MP) × 100',
    hi: 'बट्टा / छूट — अंकित मूल्य (MP) पर दी जाने वाली कमी।',
    gu: 'વળતર (ડિસ્કાઉન્ટ) — છાપેલી કિંમત (MP) પર અપાતો ઘટાડો.',
    related: ['profit and loss', 'percentage'],
  },
  'simple interest': {
    pos: 'Arithmetic',
    def: 'Interest calculated strictly on the original Principal (P) for a given Rate (R) and Time (T).',
    ex: 'SI = (P × R × T) / 100',
    hi: 'साधारण ब्याज — केवल मूलधन (P) पर प्रति वर्ष लगने वाला स्थिर ब्याज।',
    gu: 'સાદું વ્યાજ — માત્ર મૂળ રકમ (P) પર ગણાતું નિશ્ચિત વ્યાજ.',
    related: ['compound interest', 'percentage'],
  },
  'compound interest': {
    pos: 'Arithmetic',
    def: 'Interest calculated on the initial principal plus all accumulated interest from previous periods ("interest on interest").',
    ex: 'A = P(1 + R/100)ᵀ | CI = A - P',
    hi: 'चक्रवृद्धि ब्याज — मूलधन के साथ पिछले ब्याज पर भी ब्याज लगना।',
    gu: 'ચક્રવૃદ્ધિ વ્યાજ — મૂળ રકમ ઉપરાંત અગાઉના વ્યાજ પર પણ વ્યાજ ગણાવું.',
    related: ['simple interest', 'percentage'],
  },
  compound: {
    pos: 'Finance / Chemistry',
    def: 'In maths: interest calculated on principal plus accumulated interest. In chemistry: substance formed by chemically bonded elements.',
    ex: 'CI = P(1 + R/100)ᵀ - P',
    hi: 'चक्रवृद्धि / यौगिक — ब्याज पर ब्याज लगना (गणित) या तत्वों का रासायनिक मेल (रसायन)।',
    gu: 'ચક્રવૃદ્ધિ / સંયોજન — વ્યાજ પર વ્યાજ (ગણિત) અથવા તત્વોનું રાસાયણિક જોડાણ.',
    related: ['compound interest', 'simple interest'],
  },
  'time and work': {
    pos: 'Arithmetic',
    def: 'Relationship between efficiency (work per day), total work (usually LCM of days), and time taken.',
    ex: 'Work = Efficiency × Time | M₁D₁H₁ / W₁ = M₂D₂H₂ / W₂',
    hi: 'समय और कार्य — कार्यक्षमता (Efficiency) × समय = कुल कार्य।',
    gu: 'સમય અને કાર્ય — કાર્યક્ષમતા × સમય = કુલ કાર્ય.',
    related: ['lcm', 'ratio'],
  },
  mixture: {
    pos: 'Arithmetic',
    def: 'Combining two or more ingredients of different prices or concentrations; solved fast via Alligation cross-method.',
    ex: 'Cheaper : Dearer = (D - Mean) : (Mean - C)',
    hi: 'मिश्रण — अलग-अलग मात्रा या दर वाली वस्तुओं को मिलाने की गणना।',
    gu: 'મિશ્રણ — અલગ-અલગ ભાવ કે પ્રમાણ ધરાવતા પદાર્થોને ભેળવવાની ગણતરી.',
    related: ['alligation', 'ratio', 'average'],
  },
  alligation: {
    pos: 'Arithmetic',
    def: 'Shortcut rule to find the ratio in which two ingredients at given prices/averages must be mixed to obtain a desired mean.',
    ex: 'Ratio = (High - Mean) : (Mean - Low)',
    hi: 'पृथ्थीकरण (एलिगेशन) — दो दरों को मिलाकर औसत प्राप्त करने का अनुपात नियम।',
    gu: 'એલિગેશન — બે અલગ સરેરાશને ભેળવીને ઇચ્છિત સરેરાશ મેળવવાનો ગુણોત્તર નિયમ.',
    related: ['mixture', 'average'],
  },
  lcm: {
    pos: 'Number System',
    def: 'Least Common Multiple — the smallest positive integer divisible by all given numbers.',
    ex: 'LCM(a, b) × HCF(a, b) = a × b',
    hi: 'लघुत्तम समापवर्त्य (ल.स.) — वह सबसे छोटी संख्या जो दी गई सभी संख्याओं से विभाजित हो।',
    gu: 'લ.સા.અ. (લઘુતમ સામાન્ય અવયવી) — આપેલી બધી સંખ્યાઓ વડે ભાગી શકાય તેવી નાનામાં નાની સંખ્યા.',
    related: ['hcf', 'prime number'],
  },
  hcf: {
    pos: 'Number System',
    def: 'Highest Common Factor (GCD) — the largest positive integer that divides all given numbers without remainder.',
    ex: 'HCF of fractions = HCF(numerators) / LCM(denominators)',
    hi: 'महत्तम समापवर्तक (म.स.) — वह सबसे बड़ी संख्या जो दी गई सभी संख्याओं को पूरा विभाजित करे।',
    gu: 'ગુ.સા.અ. (ગુરુતમ સામાન્ય અવયવ) — આપેલી બધી સંખ્યાઓને નિઃશેષ ભાગી શકે તેવી મોટામાં મોટી સંખ્યા.',
    related: ['lcm', 'dividend'],
  },
  'prime number': {
    pos: 'Number System',
    def: 'A natural number greater than 1 having exactly two factors: 1 and itself (2 is the only even prime).',
    ex: '2, 3, 5, 7, 11, 13, 17, 19, 23, 29... (25 primes from 1 to 100)',
    hi: 'अभाज्य संख्या — 1 से बड़ी संख्या जो केवल 1 और स्वयं से विभाजित हो।',
    gu: 'અવિભાજ્ય સંખ્યા — 1 થી મોટી સંખ્યા જે માત્ર 1 અને પોતાના વડે જ ભાગી શકાય.',
    related: ['lcm', 'hcf'],
  },
  factorial: {
    pos: 'Mathematics',
    def: 'Product of all positive integers from 1 up to n, written as n! (with 0! = 1).',
    ex: '5! = 5 × 4 × 3 × 2 × 1 = 120',
    hi: 'क्रमगुणित (फैक्टोरियल) — 1 से n तक की सभी प्राकृत संख्याओं का गुणनफल (n!)।',
    gu: 'ફેક્ટોરિયલ (n!) — 1 થી n સુધીની તમામ પ્રાકૃતિક સંખ્યાઓનો ગુણાકાર.',
    related: ['permutation', 'combination'],
  },
  permutation: {
    pos: 'Mathematics',
    def: 'Arrangement of items in a specific order where order matters: nPr = n! / (n - r)!',
    ex: 'nPr = n! / (n - r)!',
    hi: 'क्रमचय — वस्तुओं को एक निश्चित क्रम में सजाने के तरीके (क्रम महत्वपूर्ण है)।',
    gu: 'ક્રમચય — વસ્તુઓને ચોક્કસ ક્રમમાં ગોઠવવાની રીતો (ક્રમ મહત્વનો છે).',
    related: ['combination', 'factorial', 'probability'],
  },
  combination: {
    pos: 'Mathematics',
    def: 'Selection of items from a group where order does NOT matter: nCr = n! / (r!(n - r)!)',
    ex: 'nCr = n! / (r! × (n - r)!)',
    hi: 'संचय — वस्तुओं का चयन जहाँ क्रम महत्वपूर्ण नहीं होता।',
    gu: 'સંચય — વસ્તુઓની પસંદગી જ્યાં ક્રમ મહત્વનો નથી.',
    related: ['permutation', 'probability'],
  },
  probability: {
    pos: 'Mathematics',
    def: 'Measure of how likely an event is to occur: P(E) = Favorable outcomes / Total outcomes (0 to 1).',
    ex: '0 ≤ P(E) ≤ 1 | P(not E) = 1 - P(E)',
    hi: 'प्रायिकता — किसी घटना के घटित होने की संभावना का माप।',
    gu: 'સંભાવના — કોઈ ઘટના બનવાની શક્યતાનું માપ (0 થી 1 વચ્ચે).',
    related: ['combination', 'permutation'],
  },
  polynomial: {
    pos: 'Algebra',
    def: 'Mathematical expression made of variables and coefficients using addition, subtraction, multiplication, and non-negative integer exponents.',
    hi: 'बहुपद — चर और गुणांकों से बना बीजीय व्यंजक।',
    gu: 'બહુપદી — ચલ અને સહગુણકોથી બનેલી બીજગણિતીય પદાવલિ.',
    related: ['quadratic', 'algebra'],
  },
  quadratic: {
    pos: 'Algebra',
    def: 'Equation of degree 2 in the form ax² + bx + c = 0; roots given by (-b ± √(b²-4ac)) / 2a.',
    ex: 'Sum of roots = -b/a | Product = c/a | D = b² - 4ac',
    hi: 'द्विघात समीकरण — घात 2 वाला समीकरण (ax² + bx + c = 0)।',
    gu: 'દ્વિઘાત સમીકરણ — 2 ઘાત ધરાવતું સમીકરણ (ax² + bx + c = 0).',
    related: ['polynomial', 'equation'],
  },
  logarithm: {
    pos: 'Mathematics',
    def: 'The exponent to which a base must be raised to produce a given number: log_b(x) = y means bʸ = x.',
    ex: 'log(ab) = log a + log b | log(a/b) = log a - log b',
    hi: 'लघुगणक (लॉग) — वह घातांक जिस पर आधार को बढ़ाने से दी गई संख्या मिले।',
    gu: 'લઘુગણક (લોગ) — આધારની તે ઘાત જેનાથી આપેલી સંખ્યા મળે.',
    related: ['exponent', 'algebra'],
  },
  exponent: {
    pos: 'Mathematics',
    def: 'Power indicating how many times a base number is multiplied by itself.',
    ex: 'aᵐ × aⁿ = aᵐ⁺ⁿ | a⁰ = 1 | a⁻ⁿ = 1/aⁿ',
    hi: 'घातांक — यह दर्शाता है कि आधार संख्या को स्वयं से कितनी बार गुणा किया गया है।',
    gu: 'ઘાતાંક — આધાર સંખ્યાને પોતાની સાથે કેટલી વાર ગુણવી તે દર્શાવતો અંક.',
    related: ['logarithm', 'algebra'],
  },
  theorem: {
    pos: 'Mathematics',
    def: 'A mathematical statement proven to be true using previously established definitions and axioms.',
    hi: 'प्रमेय — तर्क और प्रमाण द्वारा सिद्ध किया गया गणितीय कथन।',
    gu: 'પ્રમેય — તર્ક અને સાબિતી દ્વારા સિદ્ધ કરાયેલું ગાણિતિક વિધાન.',
    related: ['pythagoras theorem', 'geometry'],
  },
  dividend: {
    pos: 'Arithmetic / Finance',
    def: 'In division: the number being divided (Dividend = Divisor × Quotient + Remainder). In finance: profit share paid to shareholders.',
    ex: 'Dividend = Divisor × Quotient + Remainder',
    hi: 'भाज्य / लाभांश — भाग में वह संख्या जिसे भाग दिया जाए।',
    gu: 'ભાજ્ય / ડિવિડન્ડ — ભાગાકારમાં જે સંખ્યાને ભાગવામાં આવે તે.',
    related: ['divisor', 'quotient', 'remainder'],
  },
  divisor: {
    pos: 'Arithmetic',
    def: 'The number by which another number (the dividend) is divided.',
    hi: 'भाजक — वह संख्या जिससे भाग दिया जाता है।',
    gu: 'ભાજક — જે સંખ્યા વડે ભાગાકાર કરવામાં આવે તે.',
    related: ['dividend', 'quotient', 'remainder'],
  },
  quotient: {
    pos: 'Arithmetic',
    def: 'The integer result obtained when dividing one quantity by another.',
    hi: 'भागफल — भाग देने पर प्राप्त होने वाला उत्तर।',
    gu: 'ભાગફળ — ભાગાકાર કર્યા પછી મળતું પરિણામ.',
    related: ['dividend', 'divisor', 'remainder'],
  },
  remainder: {
    pos: 'Arithmetic',
    def: 'The amount left over after integer division when the dividend is not exactly divisible by the divisor.',
    hi: 'शेषफल — भाग देने के बाद बचा हुआ मान।',
    gu: 'શેષ — ભાગાકાર પછી વધેલી રકમ.',
    related: ['dividend', 'divisor'],
  },
  average: {
    pos: 'Arithmetic',
    def: 'Arithmetic mean equal to the sum of all observations divided by the total count of observations.',
    ex: 'Average = Sum of Values / Number of Values',
    hi: 'औसत — सभी संख्याओं के योग को उनकी कुल संख्या से भाग देने पर प्राप्त मान।',
    gu: 'સરેરાશ — બધી સંખ્યાઓના સરવાળાને કુલ સંખ્યા વડે ભાગવાથી મળતું મૂલ્ય.',
    related: ['median', 'mode'],
  },
  median: {
    pos: 'Statistics',
    def: 'The middle value in a dataset when arranged in ascending or descending order.',
    ex: 'Mode = 3 × Median - 2 × Mean',
    hi: 'माध्यिका — आरोही क्रम में सजाए गए आँकड़ों का ठीक बीच वाला मान।',
    gu: 'મધ્યસ્થ — ચડતા ક્રમમાં ગોઠવેલી માહિતીની બરાબર વચ્ચેની કિંમત.',
    related: ['average', 'mode'],
  },
  mode: {
    pos: 'Statistics',
    def: 'The value that appears most frequently in a dataset.',
    ex: 'Empirical formula: Mode = 3 Median - 2 Mean',
    hi: 'बहुलक — आँकड़ों में सबसे अधिक बार आने वाला मान।',
    gu: 'બહુલક — માહિતીમાં સૌથી વધુ વખત આવતી કિંમત.',
    related: ['median', 'average'],
  },
  perimeter: {
    pos: 'Geometry',
    def: 'Total distance around the outer boundary of a 2D closed shape.',
    ex: 'Rectangle = 2(l + b) | Square = 4a',
    hi: 'परिमाप — किसी 2D आकृति की सभी बाहरी भुजाओं की कुल लंबाई।',
    gu: 'પરિમિતિ — કોઈપણ 2D આકારની બધી બાહ્ય બાજુઓની કુલ લંબાઈ.',
    related: ['circumference', 'mensuration'],
  },
  circumference: {
    pos: 'Geometry',
    def: 'The complete outer boundary length (perimeter) of a circle.',
    ex: 'C = 2πr = πd',
    hi: 'परिधि — वृत्त के चारों ओर की कुल लंबाई (2πr)।',
    gu: 'પરિઘ — વર્તુળની ફરતેની કુલ લંબાઈ (2πr).',
    related: ['radius', 'diameter', 'chord'],
  },
  radius: {
    pos: 'Geometry',
    def: 'Distance from the center of a circle or sphere to any point on its circumference (half the diameter).',
    ex: 'r = d / 2 | Area = πr²',
    hi: 'त्रिज्या — वृत्त के केंद्र से परिधि तक की दूरी (व्यास की आधी)।',
    gu: 'ત્રિજ્યા — વર્તુળના કેન્દ્રથી પરિઘ સુધીનું અંતર (વ્યાસનું અડધું).',
    related: ['diameter', 'circumference'],
  },
  diameter: {
    pos: 'Geometry',
    def: 'Longest chord of a circle, passing straight through its center (equals 2 × radius).',
    ex: 'd = 2r',
    hi: 'व्यास — वृत्त के केंद्र से होकर जाने वाली सबसे बड़ी जीवा (2 × त्रिज्या)।',
    gu: 'વ્યાસ — વર્તુળના કેન્દ્રમાંથી પસાર થતી સૌથી મોટી જીવા (2 × ત્રિજ્યા).',
    related: ['radius', 'chord', 'circumference'],
  },
  volume: {
    pos: 'Mensuration',
    def: 'Amount of 3D space enclosed inside a solid object, measured in cubic units.',
    ex: 'Cube = a³ | Cuboid = l×b×h | Cone = (1/3)πr²h',
    hi: 'आयतन — किसी 3D ठोस वस्तु द्वारा घेरा गया कुल स्थान।',
    gu: 'ઘનફળ — કોઈ 3D ઘન પદાર્થે રોકેલી કુલ જગ્યા.',
    related: ['mensuration', 'perimeter'],
  },
  isosceles: {
    pos: 'Geometry',
    def: 'A triangle that has two sides of equal length and two equal base angles.',
    hi: 'समद्विबाहु त्रिभुज — वह त्रिभुज जिसकी दो भुजाएँ बराबर हों।',
    gu: 'સમદ્વિબાજુ ત્રિકોણ — જે ત્રિકોણની બે બાજુઓ સમાન હોય.',
    related: ['equilateral', 'congruent'],
  },
  equilateral: {
    pos: 'Geometry',
    def: 'A triangle with all three sides equal and every interior angle equal to 60°.',
    ex: 'Area = (√3 / 4) a² | Height = (√3 / 2) a',
    hi: 'समबाहु त्रिभुज — जिसकी तीनों भुजाएँ बराबर और प्रत्येक कोण 60° हो।',
    gu: 'સમબાજુ ત્રિકોણ — જેની ત્રણેય બાજુઓ સમાન અને દરેક ખૂણો 60° હોય.',
    related: ['isosceles', 'geometry'],
  },
  congruent: {
    pos: 'Geometry',
    def: 'Geometric figures that have the exact same shape and size (SSS, SAS, ASA, RHS rules).',
    hi: 'सर्वांगसम — ऐसी आकृतियाँ जिनका आकार और माप बिल्कुल समान हो।',
    gu: 'એકરૂપ — એવા આકારો જેમના માપ અને આકાર બિલકુલ સમાન હોય.',
    related: ['geometry', 'isosceles'],
  },
  tangent: {
    pos: 'Geometry / Trig',
    def: 'A straight line that touches a circle or curve at exactly one point, perpendicular to the radius at that point.',
    ex: 'Tangent ⊥ Radius at point of contact',
    hi: 'स्पर्श रेखा — वृत्त को केवल एक बिंदु पर छूने वाली रेखा (त्रिज्या पर लंबवत)।',
    gu: 'સ્પર્શક — વર્તુળને માત્ર એક જ બિંદુએ સ્પર્શતી રેખા (ત્રિજ્યાને લંબ).',
    related: ['chord', 'secant', 'trigonometry'],
  },
  chord: {
    pos: 'Geometry',
    def: 'A line segment whose both endpoints lie on the circumference of a circle (diameter is the longest chord).',
    hi: 'जीवा — वृत्त की परिधि के किन्हीं दो बिंदुओं को मिलाने वाला रेखाखंड।',
    gu: 'જીવા — વર્તુળના પરિઘ પરના કોઈપણ બે બિંદુઓને જોડતો રેખાખંડ.',
    related: ['diameter', 'tangent', 'secant'],
  },
  secant: {
    pos: 'Geometry / Trig',
    def: 'A line that intersects a circle at two distinct points; in trigonometry, sec θ = 1 / cos θ.',
    hi: 'छेदक रेखा — वृत्त को दो बिंदुओं पर काटने वाली रेखा (sec θ = 1/cos θ)।',
    gu: 'છેદિકા — વર્તુળને બે બિંદુએ છેદતી રેખા (sec θ = 1/cos θ).',
    related: ['tangent', 'chord'],
  },
  perpendicular: {
    pos: 'Geometry',
    def: 'Two lines or surfaces intersecting at a right angle (90°).',
    hi: 'लंबवत — जब दो रेखाएँ 90° का समकोण बनाती हुई मिलें।',
    gu: 'લંબ — જ્યારે બે રેખાઓ 90° નો કાટખૂણો બનાવીને મળે.',
    related: ['hypotenuse', 'parallel', 'bisector'],
  },
  parallel: {
    pos: 'Geometry',
    def: 'Lines in the same plane that remain equidistant and never intersect.',
    hi: 'समानांतर — एक ही तल में स्थित रेखाएँ जो कभी एक-दूसरे को नहीं काटतीं।',
    gu: 'સમાંતર — એક જ સમતલમાં રહેલી રેખાઓ જે ક્યારેય એકબીજાને છેદતી નથી.',
    related: ['perpendicular', 'geometry'],
  },
  bisector: {
    pos: 'Geometry',
    def: 'A line, ray, or segment that divides an angle or line segment into two equal halves.',
    hi: 'समद्विभाजक — किसी कोण या रेखाखंड को दो बराबर भागों में बाँटने वाली रेखा।',
    gu: 'દ્વિભાજક — કોઈ ખૂણા કે રેખાખંડના બે સરખા ભાગ કરતી રેખા.',
    related: ['perpendicular', 'geometry'],
  },

  // === REASONING ===
  syllogism: {
    pos: 'Reasoning',
    phonetic: '/ˈsɪl.ə.dʒɪ.zəm/',
    def: 'Logical argument that applies deductive reasoning to arrive at a conclusion from two or more statements (premises).',
    ex: 'All A are B + All B are C ⇒ All A are C (solve via Venn diagrams)',
    hi: 'न्याय निगमन — दिए गए कथनों से तार्किक निष्कर्ष निकालने की विधि।',
    gu: 'તર્કશાસ્ત્ર (સિલોજિઝમ) — આપેલા વિધાનો પરથી તાર્કિક નિષ્કર્ષ કાઢવાની રીત.',
    related: ['venn diagram', 'analogy', 'conclusion'],
  },
  coding: {
    pos: 'Reasoning / CS',
    def: 'Converting letters, numbers, or instructions into a secret pattern or structured rule (e.g., EJOTY = 5-10-15-20-25).',
    hi: 'कोडिंग — अक्षरों या संख्याओं को किसी विशेष नियम/कोड में बदलना।',
    gu: 'કોડિંગ — અક્ષરો અથવા સંખ્યાઓને ચોક્કસ નિયમ મુજબ કોડમાં બદલવું.',
    related: ['decoding', 'analogy'],
  },
  decoding: {
    pos: 'Reasoning / CS',
    def: 'Reversing a coding rule to recover the original word, number, or message.',
    hi: 'डिकोडिंग — कोड से मूल शब्द या संदेश का पता लगाना।',
    gu: 'ડિકોડિંગ — કોડમાંથી મૂળ શબ્દ કે સંદેશ શોધવો.',
    related: ['coding', 'series'],
  },
  analogy: {
    pos: 'Reasoning',
    def: 'Comparison between two pairs based on a shared logical relationship (A : B :: C : ?).',
    hi: 'सादृश्यता — दो युग्मों के बीच समान तार्किक संबंध पहचानना।',
    gu: 'સમાનતા (એનાલોજી) — બે જોડીઓ વચ્ચેનો સમાન તાર્કિક સંબંધ ઓળખવો.',
    related: ['syllogism', 'series'],
  },
  'venn diagram': {
    pos: 'Reasoning / Maths',
    def: 'Overlapping circular diagrams used to represent logical relationships between sets and syllogism statements.',
    hi: 'वेन आरेख — समुच्चयों और कथनों के संबंध दर्शाने वाले गोलाकार चित्र।',
    gu: 'વેન આકૃતિ — ગણ અને વિધાનો વચ્ચેના સંબંધો દર્શાવતી વર્તુળાકાર આકૃતિ.',
    related: ['syllogism'],
  },
  'blood relation': {
    pos: 'Reasoning',
    def: 'Family-tree logic puzzles determining relationships across generations (+ male, - female, = married couple).',
    hi: 'रक्त संबंध — परिवार की पीढ़ियों के आधार पर रिश्तों की तार्किक पहचान।',
    gu: 'લોહીના સંબંધો — પેઢીઓના વંશવેલા પરથી સંબંધો નક્કી કરવાની તાર્કિક રીત.',
    related: ['seating arrangement', 'syllogism'],
  },
  'seating arrangement': {
    pos: 'Reasoning',
    def: 'Placing people in linear rows or circular tables based on directional left/right clues.',
    hi: 'बैठक व्यवस्था — दिए गए संकेतों के अनुसार पंक्ति या वृत्त में बैठने का क्रम तय करना।',
    gu: 'બેઠક વ્યવસ્થા — આપેલી શરતો મુજબ હરોળ કે વર્તુળમાં બેસવાનો ક્રમ નક્કી કરવો.',
    related: ['blood relation'],
  },
  series: {
    pos: 'Reasoning / Maths',
    def: 'Ordered sequence of numbers or letters following a mathematical difference, ratio, square/cube, or alternating rule.',
    hi: 'श्रृंखला (सीरीज़) — निश्चित नियम या अंतर का पालन करने वाली संख्याओं/अक्षरों की कड़ी।',
    gu: 'શ્રેણી (સિરીઝ) — ચોક્કસ નિયમ કે તફાવત અનુસરતી સંખ્યાઓ કે અક્ષરોની ક્રમિક હાર.',
    related: ['analogy', 'coding'],
  },
  inequality: {
    pos: 'Reasoning / Algebra',
    def: 'Comparison between values using >, <, ≥, ≤, or ≠ symbols to test definite or either-or conclusions.',
    hi: 'असमानता — >, <, ≥, ≤ चिह्नों द्वारा दो मानों की तुलना।',
    gu: 'અસમાનતા — >, <, ≥, ≤ ચિહ્નો વડે બે મૂલ્યોની સરખામણી.',
    related: ['equation', 'syllogism'],
  },
  conclusion: {
    pos: 'Reasoning',
    def: 'A logical judgment that definitely follows from the given premises without outside assumptions.',
    hi: 'निष्कर्ष — दिए गए कथनों से निश्चित रूप से निकलने वाला तार्किक परिणाम।',
    gu: 'નિષ્કર્ષ — આપેલા વિધાનોમાંથી ચોક્કસપણે નીકળતું તાર્કિક પરિણામ.',
    related: ['syllogism', 'assumption'],
  },
  assumption: {
    pos: 'Reasoning',
    def: 'An unstated belief taken for granted behind a statement before it is spoken or written.',
    hi: 'पूर्वधारणा — किसी कथन के पीछे छिपी हुई मान ली गई बात।',
    gu: 'પૂર્વધારણા — કોઈ વિધાન પાછળ પહેલેથી માની લેવામાં આવેલી અપ્રગટ બાબત.',
    related: ['conclusion', 'syllogism'],
  },

  // === POLITY / ECONOMY / GK ===
  constitution: {
    pos: 'Polity',
    def: 'Supreme law of a nation defining the structure of government, fundamental rights, and duties of citizens.',
    ex: 'Adopted 26 Nov 1949 | Enforced 26 Jan 1950',
    hi: 'संविधान — किसी देश का सर्वोच्च कानून जो शासन और नागरिकों के अधिकार तय करता है।',
    gu: 'બંધારણ — દેશનો સર્વોચ્ચ કાયદો જે સરકારનું માળખું અને નાગરિકોના અધિકારો નક્કી કરે છે.',
    related: ['amendment', 'fundamental rights', 'preamble'],
  },
  amendment: {
    pos: 'Polity',
    def: 'Formal change, addition, or repeal made to a constitution or law (Article 368 in the Indian Constitution).',
    ex: '42nd Amendment (1976) = Mini Constitution',
    hi: 'संशोधन — संविधान या कानून में किया जाने वाला औपचारिक परिवर्तन (अनुच्छेद 368)।',
    gu: 'સુધારો — બંધારણ અથવા કાયદામાં કરાતો સત્તાવાર ફેરફાર (અનુચ્છેદ 368).',
    related: ['constitution', 'parliament'],
  },
  'fundamental rights': {
    pos: 'Polity',
    def: 'Basic enforceable rights guaranteed to citizens in Part III (Articles 12–35) of the Indian Constitution.',
    ex: '6 Rights: Equality, Freedom, Against Exploitation, Religion, Cultural/Educational, Constitutional Remedies (Art. 32)',
    hi: 'मौलिक अधिकार — संविधान के भाग III (अनुच्छेद 12–35) में नागरिकों को दिए गए न्याययोग्य अधिकार।',
    gu: 'મૂળભૂત અધિકારો — બંધારણના ભાગ III (અનુચ્છેદ 12–35) માં નાગરિકોને અપાયેલા બંધારણીય હકો.',
    related: ['constitution', 'preamble', 'judiciary'],
  },
  preamble: {
    pos: 'Polity',
    def: 'Introductory statement of the Constitution summarizing its ideals: Sovereign, Socialist, Secular, Democratic, Republic.',
    hi: 'प्रस्तावना — संविधान की भूमिका जो इसके मूल उद्देश्यों व आदर्शों को दर्शाती है।',
    gu: 'આમુખ — બંધારણની પ્રસ્તાવના જે દેશના મૂળભૂત આદર્શો અને ઉદ્દેશ્યો દર્શાવે છે.',
    related: ['constitution', 'sovereignty', 'secularism'],
  },
  parliament: {
    pos: 'Polity',
    def: 'Supreme legislative body of India comprising the President, Lok Sabha (Lower House), and Rajya Sabha (Upper House).',
    ex: 'Article 79 (Parliament) | Art. 80 (Rajya Sabha) | Art. 81 (Lok Sabha)',
    hi: 'संसद — भारत की सर्वोच्च विधायी संस्था (राष्ट्रपति, लोकसभा और राज्यसभा)।',
    gu: 'સંસદ — ભારતની સર્વોચ્ચ કાયદો બનાવતી સંસ્થા (રાષ્ટ્રપતિ, લોકસભા અને રાજ્યસભા).',
    related: ['constitution', 'ordinance', 'amendment'],
  },
  judiciary: {
    pos: 'Polity',
    def: 'Independent system of courts (Supreme Court, High Courts, District Courts) that interprets laws and protects fundamental rights.',
    hi: 'न्यायपालिका — कानून की व्याख्या और संविधान की रक्षा करने वाली स्वतंत्र अदालत व्यवस्था।',
    gu: 'ન્યાયતંત્ર — કાયદાનું અર્થઘટન અને બંધારણનું રક્ષણ કરતી સ્વતંત્ર અદાલત વ્યવસ્થા.',
    related: ['constitution', 'fundamental rights'],
  },
  ordinance: {
    pos: 'Polity',
    def: 'Temporary law promulgated by the President (Article 123) or Governor (Article 213) when Parliament/Assembly is not in session.',
    hi: 'अध्यादेश — संसद सत्र न चलने पर राष्ट्रपति (अनु. 123) द्वारा जारी अस्थायी कानून।',
    gu: 'વટહુકમ — સંસદનું સત્ર ન ચાલતું હોય ત્યારે રાષ્ટ્રપતિ (અનુ. 123) દ્વારા બહાર પડાતો અસ્થાયી કાયદો.',
    related: ['parliament', 'constitution'],
  },
  impeachment: {
    pos: 'Polity',
    def: 'Quasi-judicial parliamentary process to remove the President of India for violation of the Constitution (Article 61).',
    hi: 'महाभियोग — संविधान के उल्लंघन पर राष्ट्रपति को पद से हटाने की संसदीय प्रक्रिया (अनु. 61)।',
    gu: 'મહાભિયોગ — બંધારણના ઉલ્લંઘન બદલ રાષ્ટ્રપતિને પદ પરથી દૂર કરવાની પ્રક્રિયા (અનુ. 61).',
    related: ['parliament', 'constitution'],
  },
  federalism: {
    pos: 'Polity',
    def: 'System of governance dividing powers between a central authority and constituent state governments (7th Schedule lists).',
    hi: 'संघवाद — केंद्र और राज्य सरकारों के बीच शक्तियों के विभाजन की व्यवस्था।',
    gu: 'સંઘવાદ — કેન્દ્ર અને રાજ્ય સરકારો વચ્ચે સત્તાના વિભાજનની શાસન વ્યવસ્થા.',
    related: ['constitution', 'sovereignty'],
  },
  secularism: {
    pos: 'Polity',
    def: 'Principle that the State has no official religion and treats all religions with equal respect.',
    hi: 'धर्मनिरपेक्षता — राज्य का कोई राजकीय धर्म न होना और सभी धर्मों का समान सम्मान।',
    gu: 'બિનસાંપ્રદાયિકતા — રાજ્યનો કોઈ સત્તાવાર ધર્મ ન હોવો અને તમામ ધર્મોને સમાન આદર.',
    related: ['preamble', 'constitution'],
  },
  sovereignty: {
    pos: 'Polity',
    def: 'Complete independent authority of a nation to govern itself without external interference.',
    hi: 'संप्रभुता — बिना किसी बाहरी हस्तक्षेप के देश का स्वतंत्र शासन अधिकार।',
    gu: 'સાર્વભૌમત્વ — કોઈપણ બાહ્ય દખલગીરી વગર દેશની સંપૂર્ણ સ્વતંત્ર સત્તા.',
    related: ['preamble', 'constitution'],
  },
  inflation: {
    pos: 'Economics',
    def: 'Sustained rise in the general price level of goods and services, reducing purchasing power of money.',
    hi: 'मुद्रास्फीति (महँगाई) — वस्तुओं और सेवाओं की कीमतों में लगातार वृद्धि।',
    gu: 'ફુગાવો (મોંઘવારી) — વસ્તુઓ અને સેવાઓના ભાવમાં સતત વધારો.',
    related: ['deflation', 'repo rate', 'monetary policy'],
  },
  deflation: {
    pos: 'Economics',
    def: 'General decline in price levels of goods and services across an economy over time.',
    hi: 'अवस्फीति — वस्तुओं व सेवाओं के सामान्य मूल्य स्तर में लगातार गिरावट।',
    gu: 'મંદી / ભાવઘટાડો — અર્થતંત્રમાં વસ્તુઓ અને સેવાઓના સામાન્ય ભાવમાં સતત ઘટાડો.',
    related: ['inflation', 'gdp'],
  },
  gdp: {
    pos: 'Economics',
    def: 'Gross Domestic Product — total monetary value of all final goods and services produced within a country’s borders in a year.',
    hi: 'सकल घरेलू उत्पाद (GDP) — एक वर्ष में देश की सीमा के भीतर उत्पादित सभी अंतिम वस्तुओं व सेवाओं का कुल मूल्य।',
    gu: 'જીડીપી (કુલ ઘરેલુ ઉત્પાદન) — એક વર્ષમાં દેશની સરહદ અંદર ઉત્પાદિત તમામ અંતિમ વસ્તુઓ અને સેવાઓનું કુલ મૂલ્ય.',
    related: ['inflation', 'fiscal policy'],
  },
  'repo rate': {
    pos: 'Economics',
    def: 'Interest rate at which the Reserve Bank of India (RBI) lends short-term funds to commercial banks.',
    hi: 'रेपो दर — वह ब्याज दर जिस पर RBI वाणिज्यिक बैंकों को अल्पकालिक ऋण देता है।',
    gu: 'રેપો રેટ — જે વ્યાજ દરે RBI વ્યાપારી બેંકોને ટૂંકા ગાળાની લોન આપે છે.',
    related: ['inflation', 'monetary policy'],
  },
  'monetary policy': {
    pos: 'Economics',
    def: 'Central bank (RBI) actions controlling money supply and interest rates to manage inflation and growth.',
    hi: 'मौद्रिक नीति — मुद्रा आपूर्ति और ब्याज दरों को नियंत्रित करने की RBI की नीति।',
    gu: 'નાણાકીય નીતિ — ફુગાવો અને નાણાપુરવઠો નિયંત્રિત કરવાની RBI ની નીતિ.',
    related: ['repo rate', 'fiscal policy', 'inflation'],
  },
  'fiscal policy': {
    pos: 'Economics',
    def: 'Government decisions on public spending, taxation, and borrowing (Union Budget) to influence the economy.',
    hi: 'राजकोषीय नीति — सरकार की कर, बजट और सार्वजनिक व्यय संबंधी नीति।',
    gu: 'રાજકોષીય નીતિ — અર્થતંત્ર સંચાલિત કરવા સરકારની કરવેરા અને ખર્ચ (બજેટ) નીતિ.',
    related: ['monetary policy', 'gdp'],
  },

  // === SCIENCE (PHYSICS / CHEMISTRY / BIOLOGY) ===
  photosynthesis: {
    pos: 'Biology',
    def: 'Process by which green plants use sunlight, water, and CO₂ (in chlorophyll) to synthesize glucose and release oxygen.',
    ex: '6CO₂ + 6H₂O + Light → C₆H₁₂O₆ + 6O₂',
    hi: 'प्रकाश संश्लेषण — हरे पौधों द्वारा सूर्य के प्रकाश से भोजन बनाने की प्रक्रिया।',
    gu: 'પ્રકાશસંશ્લેષણ — લીલા છોડ દ્વારા સૂર્યપ્રકાશની મદદથી ખોરાક બનાવવાની પ્રક્રિયા.',
    related: ['enzyme', 'osmosis'],
  },
  mitosis: {
    pos: 'Biology',
    def: 'Cell division producing two genetically identical daughter cells for growth and tissue repair.',
    hi: 'समसूत्री विभाजन — कोशिका विभाजन जिससे दो समान संतति कोशिकाएँ बनती हैं।',
    gu: 'સમવિભાજન (માઈટોસિસ) — કોષ વિભાજન જેમાં બે સમાન બાળકોષો બને છે.',
    related: ['chromosome'],
  },
  osmosis: {
    pos: 'Biology / Chemistry',
    def: 'Movement of solvent (water) molecules across a semi-permeable membrane from higher to lower water concentration.',
    hi: 'परासरण — अर्धपारगम्य झिल्ली से होकर जल के अणुओं का अधिक से कम सांद्रता की ओर प्रवाह।',
    gu: 'અભિસરણ (ઓસ્મોસિસ) — અર્ધપારગમ્ય પટલમાંથી પાણીના અણુઓનું વધુથી ઓછી સાંદ્રતા તરફ વહન.',
    related: ['photosynthesis'],
  },
  enzyme: {
    pos: 'Biology',
    def: 'Biological protein catalyst that speeds up chemical reactions inside living cells without being consumed.',
    hi: 'एंजाइम — जैविक प्रोटीन उत्प्रेरक जो शरीर की रासायनिक क्रियाओं को तेज़ करता है।',
    gu: 'ઉત્સેચક (એન્ઝાઇમ) — જીવંત કોષોમાં રાસાયણિક પ્રક્રિયાની ઝડપ વધારતું પ્રોટીન.',
    related: ['catalyst'],
  },
  chromosome: {
    pos: 'Biology',
    def: 'Thread-like DNA structure inside the cell nucleus carrying genetic information (humans have 23 pairs = 46).',
    hi: 'गुणसूत्र — कोशिका केंद्रक में DNA की धागे जैसी संरचना जो आनुवंशिक गुण ले जाती है।',
    gu: 'રંગસૂત્ર — કોષકેન્દ્રમાં રહેલી DNA ની દોરી જેવી રચના જે આનુવંશિક માહિતી વહન કરે છે.',
    related: ['mitosis'],
  },
  catalyst: {
    pos: 'Chemistry',
    def: 'Substance that increases the rate of a chemical reaction without being chemically consumed itself.',
    hi: 'उत्प्रेरक — ऐसा पदार्थ जो स्वयं खर्च हुए बिना रासायनिक अभिक्रिया की गति बढ़ा दे।',
    gu: 'ઉદ્દીપક — એવો પદાર્થ જે પોતે વપરાયા વિના રાસાયણિક પ્રક્રિયાની ઝડપ વધારે.',
    related: ['enzyme', 'oxidation'],
  },
  isotope: {
    pos: 'Chemistry',
    def: 'Atoms of the same element with the same atomic number (protons) but different mass numbers (neutrons).',
    ex: 'Carbon-12 & Carbon-14 | Protium, Deuterium, Tritium',
    hi: 'समस्थानिक — एक ही तत्व के परमाणु जिनका परमाणु क्रमांक समान पर द्रव्यमान संख्या भिन्न हो।',
    gu: 'સમસ્થાનિક — સમાન પરમાણુ ક્રમાંક પરંતુ જુદા-જુદા પરમાણુ દળ ધરાવતા એક જ તત્વના પરમાણુઓ.',
    related: ['valency'],
  },
  valency: {
    pos: 'Chemistry',
    def: 'Combining capacity of an atom determined by the electrons it gains, loses, or shares to complete its outer shell.',
    hi: 'संयोजकता — किसी परमाणु के अन्य परमाणुओं से जुड़ने की क्षमता।',
    gu: 'સંયોજકતા — કોઈ પરમાણુની અન્ય પરમાણુઓ સાથે જોડાવાની ક્ષમતા.',
    related: ['isotope', 'oxidation'],
  },
  oxidation: {
    pos: 'Chemistry',
    def: 'Chemical process involving loss of electrons, addition of oxygen, or removal of hydrogen.',
    hi: 'ऑक्सीकरण — इलेक्ट्रॉन का त्याग या ऑक्सीजन का जुड़ना।',
    gu: 'ઓક્સિડેશન — ઇલેક્ટ્રોન ગુમાવવાની અથવા ઓક્સિજન ઉમેરાવાની રાસાયણિક પ્રક્રિયા.',
    related: ['reduction', 'catalyst'],
  },
  reduction: {
    pos: 'Chemistry',
    def: 'Chemical process involving gain of electrons, removal of oxygen, or addition of hydrogen.',
    hi: 'अपचयन — इलेक्ट्रॉन का ग्रहण या ऑक्सीजन का हटना।',
    gu: 'રિડક્શન — ઇલેક્ટ્રોન મેળવવાની અથવા ઓક્સિજન દૂર થવાની પ્રક્રિયા.',
    related: ['oxidation'],
  },
  velocity: {
    pos: 'Physics',
    def: 'Vector quantity measuring rate of change of displacement with direction (m/s).',
    ex: 'v = u + at',
    hi: 'वेग — निश्चित दिशा में विस्थापन के परिवर्तन की दर (सदिश राशि)।',
    gu: 'વેગ — ચોક્કસ દિશામાં સ્થાનાંતરના ફેરફારનો દર (સદિશ રાશિ).',
    related: ['acceleration', 'momentum', 'inertia'],
  },
  acceleration: {
    pos: 'Physics',
    def: 'Rate of change of velocity per unit time: a = (v - u) / t (m/s²).',
    ex: 'F = m × a | s = ut + ½at²',
    hi: 'त्वरण — प्रति इकाई समय में वेग में होने वाला परिवर्तन (m/s²)।',
    gu: 'પ્રવેગ — એકમ સમયમાં વેગમાં થતા ફેરફારનો દર (m/s²).',
    related: ['velocity', 'inertia', 'gravity'],
  },
  momentum: {
    pos: 'Physics',
    def: 'Product of an object’s mass and velocity (p = m × v); conserved in isolated collisions.',
    ex: 'p = m × v (kg·m/s)',
    hi: 'संवेग — द्रव्यमान और वेग का गुणनफल (p = m × v)।',
    gu: 'વેગમાન — દળ અને વેગનો ગુણાકાર (p = m × v).',
    related: ['velocity', 'inertia'],
  },
  inertia: {
    pos: 'Physics',
    def: 'Tendency of an object to resist any change in its state of rest or uniform motion (Newton’s 1st Law).',
    hi: 'जड़त्व — वस्तु की अपनी विराम या गति की अवस्था बनाए रखने की प्रवृत्ति।',
    gu: 'જડત્વ — પદાર્થની પોતાની સ્થિર કે ગતિમાન અવસ્થા જાળવી રાખવાની વૃત્તિ.',
    related: ['momentum', 'friction'],
  },
  gravity: {
    pos: 'Physics',
    def: 'Universal attractive force between masses; near Earth’s surface, gravitational acceleration g ≈ 9.8 m/s².',
    ex: 'F = G(m₁m₂)/r² | W = m × g',
    hi: 'गुरुत्वाकर्षण — द्रव्यमान वाली वस्तुओं के बीच लगने वाला आकर्षण बल (g ≈ 9.8 m/s²)।',
    gu: 'ગુરુત્વાકર્ષણ — દળ ધરાવતા પદાર્થો વચ્ચે લાગતું આકર્ષણ બળ (g ≈ 9.8 m/s²).',
    related: ['acceleration', 'inertia'],
  },
  friction: {
    pos: 'Physics',
    def: 'Force opposing relative motion between two surfaces in contact.',
    hi: 'घर्षण — संपर्क में रहने वाली दो सतहों के बीच गति का विरोध करने वाला बल।',
    gu: 'ઘર્ષણ — સંપર્કમાં રહેલી બે સપાટીઓ વચ્ચે ગતિનો વિરોધ કરતું બળ.',
    related: ['inertia'],
  },
  refraction: {
    pos: 'Physics',
    def: 'Bending of light when passing obliquely from one transparent medium to another of different optical density.',
    ex: 'Snell’s Law: n₁ sin i = n₂ sin r',
    hi: 'अपवर्तन — एक माध्यम से दूसरे माध्यम में जाने पर प्रकाश की किरण का मुड़ना।',
    gu: 'વક્રીભવન — એક પારદર્શક માધ્યમમાંથી બીજામાં જતાં પ્રકાશના કિરણનું વાંકું વળવું.',
    related: ['diffraction', 'resonance'],
  },
  diffraction: {
    pos: 'Physics',
    def: 'Bending and spreading of waves (light/sound) around obstacles or narrow slits.',
    hi: 'विवर्तन — किनारों या छोटे छिद्र से टकराकर तरंगों का मुड़ना व फैलना।',
    gu: 'વિવર્તન — અવરોધની ધાર કે નાના છિદ્ર પાસેથી તરંગોનું વળવું અને ફેલાવું.',
    related: ['refraction'],
  },
  resonance: {
    pos: 'Physics',
    def: 'Large amplitude vibration occurring when an external driving frequency matches an object’s natural frequency.',
    hi: 'अनुनाद — बाहरी आवृत्ति के स्वाभाविक आवृत्ति से मिलने पर तीव्र कंपन होना।',
    gu: 'અનુનાદ — બાહ્ય આવૃત્તિ પદાર્થની કુદરતી આવૃત્તિ સાથે મળે ત્યારે થતું પ્રબળ કંપન.',
    related: ['diffraction'],
  },
  voltage: {
    pos: 'Physics',
    def: 'Electric potential difference between two points that drives current flow (measured in Volts).',
    ex: 'Ohm’s Law: V = I × R',
    hi: 'वोल्टेज (विभवांतर) — परिपथ में धारा प्रवाहित करने वाला विद्युत दाब (वोल्ट)।',
    gu: 'વોલ્ટેજ (વિદ્યુતસ્થિતિમાનનો તફાવત) — પરિપથમાં પ્રવાહ વહાવતું વિદ્યુત દબાણ.',
    related: ['resistance'],
  },
  resistance: {
    pos: 'Physics',
    def: 'Opposition offered by a conductor to the flow of electric current (measured in Ohms, Ω).',
    ex: 'R = V / I = ρ(L / A)',
    hi: 'प्रतिरोध — चालक द्वारा विद्युत धारा के प्रवाह में डाली गई रुकावट (ओम, Ω)।',
    gu: 'અવરોધ — વાહક દ્વારા વિદ્યુતપ્રવાહના વહનને થતો વિરોધ (ઓહ્મ, Ω).',
    related: ['voltage'],
  },

  // === ENGLISH GRAMMAR & HIGH-FREQ EXAM VOCAB ===
  synonym: {
    pos: 'English Grammar',
    def: 'A word or phrase having the same or nearly the same meaning as another word.',
    hi: 'पर्यायवाची — समान अर्थ रखने वाला शब्द।',
    gu: 'સમાનાર્થી શબ્દ — સમાન અર્થ ધરાવતો શબ્દ.',
    related: ['antonym', 'idiom'],
  },
  antonym: {
    pos: 'English Grammar',
    def: 'A word that has the opposite meaning of another word.',
    hi: 'विलोम शब्द — विपरीत अर्थ रखने वाला शब्द।',
    gu: 'વિરુદ્ધાર્થી શબ્દ — વિરોધી અર્થ ધરાવતો શબ્દ.',
    related: ['synonym'],
  },
  idiom: {
    pos: 'English Grammar',
    def: 'Expression whose figurative meaning is different from the literal meaning of its individual words.',
    hi: 'मुहावरा — ऐसा वाक्यांश जिसका विशेष/लाक्षणिक अर्थ सामान्य अर्थ से अलग हो।',
    gu: 'રૂઢિપ્રયોગ — એવો શબ્દસમૂહ જેનો વિશિષ્ટ અર્થ શાબ્દિક અર્થથી અલગ હોય.',
    related: ['metaphor', 'simile'],
  },
  preposition: {
    pos: 'English Grammar',
    def: 'Word placed before a noun/pronoun to show relation in time, place, or direction (in, on, at, by, between, among).',
    hi: 'संबंधबोधक अव्यय — संज्ञा/सर्वनाम से पहले आकर स्थान, समय या दिशा का संबंध बताने वाला शब्द।',
    gu: 'નામયોગી અવ્યય — નામ કે સર્વનામ પહેલાં આવી સમય, સ્થળ કે દિશાનો સંબંધ દર્શાવતો શબ્દ.',
    related: ['conjunction', 'adverb'],
  },
  conjunction: {
    pos: 'English Grammar',
    def: 'Joining word connecting clauses, phrases, or words (and, but, although, because, neither...nor).',
    hi: 'समुच्चयबोधक — दो शब्दों या वाक्यों को जोड़ने वाला शब्द (and, but, because)।',
    gu: 'સંયોજક — બે શબ્દો કે વાક્યોને જોડતો શબ્દ (and, but, because).',
    related: ['preposition'],
  },
  adjective: {
    pos: 'English Grammar',
    def: 'Word that describes or modifies a noun or pronoun (e.g., rapid, accurate, ancient).',
    hi: 'विशेषण — संज्ञा या सर्वनाम की विशेषता बताने वाला शब्द।',
    gu: 'વિશેષણ — નામ કે સર્વનામના ગુણ કે વિશેષતા દર્શાવતો શબ્દ.',
    related: ['adverb'],
  },
  adverb: {
    pos: 'English Grammar',
    def: 'Word that modifies a verb, adjective, or another adverb, telling how, when, where, or how much.',
    hi: 'क्रिया विशेषण — क्रिया, विशेषण या अन्य क्रिया विशेषण की विशेषता बताने वाला शब्द।',
    gu: 'ક્રિયાવિશેષણ — ક્રિયા, વિશેષણ કે અન્ય ક્રિયાવિશેષણની વિશેષતા દર્શાવતો શબ્દ.',
    related: ['adjective', 'preposition'],
  },
  gerund: {
    pos: 'English Grammar',
    def: 'The -ing form of a verb functioning as a noun (e.g., "Swimming is good exercise").',
    hi: 'क्रियार्थक संज्ञा (V+ing) — क्रिया का -ing रूप जो संज्ञा की तरह कार्य करे।',
    gu: 'કૃદંત નામ (V+ing) — ક્રિયાપદનું -ing રૂપ જે વાક્યમાં નામ તરીકે વપરાય.',
    related: ['participle'],
  },
  participle: {
    pos: 'English Grammar',
    def: 'Verb form (V+ing or V3) used as an adjective or to form continuous/perfect tenses.',
    hi: 'कृदंत — क्रिया का रूप जो विशेषण या काल (Tense) बनाने के काम आए।',
    gu: 'કૃદંત — ક્રિયાપદનું રૂપ જે વિશેષણ તરીકે અથવા કાળ બનાવવા વપરાય.',
    related: ['gerund'],
  },
  metaphor: {
    pos: 'English Literature',
    def: 'Direct comparison stating one thing IS another without using "like" or "as" (e.g., "Time is money").',
    hi: 'रूपक अलंकार — बिना "जैसा" शब्द के दो वस्तुओं की सीधी तुलना।',
    gu: 'રૂપક અલંકાર — "જેવું" શબ્દ વગર બે બાબતોને એકરૂપ બતાવતી સરખામણી.',
    related: ['simile', 'idiom'],
  },
  simile: {
    pos: 'English Literature',
    def: 'Figure of speech comparing two different things explicitly using "like" or "as" (e.g., "brave as a lion").',
    hi: 'उपमा अलंकार — "like" या "as" लगाकर दो चीज़ों की तुलना।',
    gu: 'ઉપમા અલંકાર — "like" અથવા "as" વડે બે વસ્તુઓની સ્પષ્ટ સરખામણી.',
    related: ['metaphor'],
  },
  ubiquitous: {
    pos: 'Vocabulary (Adj)',
    phonetic: '/juːˈbɪk.wɪ.təs/',
    def: 'Present, appearing, or found everywhere at the same time.',
    ex: 'Smartphones have become ubiquitous in daily life.',
    hi: 'सर्वव्यापी — हर जगह मौजूद।',
    gu: 'સર્વવ્યાપી — દરેક જગ્યાએ હાજર.',
    related: ['ephemeral'],
  },
  ephemeral: {
    pos: 'Vocabulary (Adj)',
    phonetic: '/ɪˈfem.ər.əl/',
    def: 'Lasting for a very short time; temporary or fleeting.',
    hi: 'क्षणभंगुर — बहुत कम समय तक रहने वाला; अस्थायी।',
    gu: 'ક્ષણભંગુર — ખૂબ ટૂંકા સમય માટે ટકતું; અસ્થાયી.',
    related: ['ubiquitous'],
  },
  pragmatic: {
    pos: 'Vocabulary (Adj)',
    def: 'Dealing with problems practically and realistically rather than theoretically.',
    hi: 'व्यावहारिक — सिद्धांतों से अधिक वास्तविक और उपयोगी दृष्टिकोण रखने वाला।',
    gu: 'વ્યવહારુ — માત્ર સિદ્ધાંતોને બદલે વાસ્તવિક અને ઉપયોગી ઉકેલ અપનાવનાર.',
    related: ['meticulous'],
  },
  meticulous: {
    pos: 'Vocabulary (Adj)',
    def: 'Showing extreme care and precision about every small detail.',
    hi: 'अति सूक्ष्म / सावधान — हर छोटी बात पर बहुत ध्यान देने वाला।',
    gu: 'અત્યંત ચોકસાઈભર્યું — દરેક નાની વિગત પર ખૂબ ધ્યાન આપનાર.',
    related: ['pragmatic'],
  },
  ambiguous: {
    pos: 'Vocabulary (Adj)',
    def: 'Open to more than one interpretation; unclear or vague in meaning.',
    hi: 'अस्पष्ट / द्विअर्थी — जिसके एक से अधिक अर्थ निकल सकें।',
    gu: 'અસ્પષ્ટ / દ્વિઅર્થી — જેના એક કરતાં વધુ અર્થ નીકળી શકે.',
  },
  resilient: {
    pos: 'Vocabulary (Adj)',
    def: 'Able to recover quickly from difficulties, setbacks, or pressure.',
    hi: 'लचीला / जुझारू — कठिनाइयों से जल्दी उबरने की क्षमता रखने वाला।',
    gu: 'સ્થિતિસ્થાપક / મજબૂત — મુશ્કેલીઓમાંથી ઝડપથી બહાર આવવાની ક્ષમતા ધરાવનાર.',
  },
  benevolent: {
    pos: 'Vocabulary (Adj)',
    def: 'Kind, generous, and well-meaning toward others.',
    hi: 'परोपकारी / दयालु — दूसरों की भलाई चाहने वाला।',
    gu: 'પરોપકારી / દયાળુ — બીજાનું ભલું ઈચ્છનાર.',
  },
  eloquent: {
    pos: 'Vocabulary (Adj)',
    def: 'Fluent, expressive, and persuasive in speaking or writing.',
    hi: 'वाक्पटु — स्पष्ट, प्रभावशाली और धाराप्रवाह बोलने वाला।',
    gu: 'વાક્પટુ — સ્પષ્ટ, અસરકારક અને છટાદાર બોલનાર.',
  },

  // === COMPUTER SCIENCE ===
  algorithm: {
    pos: 'Computer Science',
    def: 'Step-by-step finite set of unambiguous rules to solve a specific problem or calculation.',
    hi: 'एल्गोरिथ्म — किसी समस्या को हल करने के चरणबद्ध निर्देशों का समूह।',
    gu: 'અલ્ગોરિધમ — કોઈ સમસ્યા ઉકેલવા માટેની ક્રમબદ્ધ સૂચનાઓનો સમૂહ.',
    related: ['recursion', 'compiler'],
  },
  recursion: {
    pos: 'Computer Science',
    def: 'Technique where a function solves a problem by calling itself on smaller sub-problems until hitting a base case.',
    hi: 'पुनरावर्तन (रिकर्शन) — जब कोई फ़ंक्शन छोटी समस्या हल करने के लिए स्वयं को कॉल करे।',
    gu: 'રિકર્ઝન — જ્યારે કોઈ ફંક્શન નાની સમસ્યા ઉકેલવા પોતાને જ કૉલ કરે.',
    related: ['algorithm'],
  },
  encryption: {
    pos: 'Computer Science',
    def: 'Converting readable plaintext into coded ciphertext so only authorized parties with the key can read it (e.g., HTTPS/TLS).',
    hi: 'एन्क्रिप्शन — डेटा को गुप्त कोड में बदलना ताकि केवल अधिकृत व्यक्ति ही पढ़ सके।',
    gu: 'એન્ક્રિપ્શન — ડેટાને સુરક્ષિત ગુપ્ત કોડમાં બદલવાની પ્રક્રિયા (જેમ કે HTTPS).',
    related: ['protocol'],
  },
  protocol: {
    pos: 'Computer Science',
    def: 'Standard set of rules governing how devices format and exchange data across a network (HTTP, HTTPS, TCP/IP).',
    hi: 'प्रोटोकॉल — नेटवर्क पर डेटा भेजने और प्राप्त करने के मानक नियम।',
    gu: 'પ્રોટોકોલ — નેટવર્ક પર ડેટાની આપ-લે માટેના પ્રમાણભૂત નિયમો.',
    related: ['encryption', 'bandwidth'],
  },
  compiler: {
    pos: 'Computer Science',
    def: 'Program that translates entire high-level source code into machine code before execution.',
    hi: 'कंपाइलर — उच्च-स्तरीय प्रोग्रामिंग कोड को एक साथ मशीन कोड में बदलने वाला सॉफ्टवेयर।',
    gu: 'કમ્પાઇલર — આખા હાઈ-લેવલ પ્રોગ્રામ કોડને મશીન કોડમાં રૂપાંતરિત કરતું સોફ્ટવેર.',
    related: ['algorithm'],
  },
  bandwidth: {
    pos: 'Computer Science',
    def: 'Maximum rate of data transfer across a network path in a given time (measured in Mbps/Gbps).',
    hi: 'बैंडविड्थ — नेटवर्क द्वारा प्रति सेकंड भेजे जा सकने वाले अधिकतम डेटा की क्षमता।',
    gu: 'બેન્ડવિડ્થ — નેટવર્ક દ્વારા પ્રતિ સેકન્ડ મોકલી શકાતા મહત્તમ ડેટાની ક્ષમતા.',
    related: ['latency', 'protocol'],
  },
  latency: {
    pos: 'Computer Science',
    def: 'Time delay between sending a request and receiving the first response (measured in milliseconds).',
    hi: 'लेटेंसी — अनुरोध भेजने और उत्तर मिलने के बीच का समय अंतराल।',
    gu: 'લેટન્સી — વિનંતી મોકલવા અને પહેલો જવાબ મળવા વચ્ચેનો સમય વિલંબ.',
    related: ['bandwidth'],
  },
  cache: {
    pos: 'Computer Science',
    def: 'High-speed temporary storage holding frequently accessed data so future requests load much faster.',
    hi: 'कैश मेमोरी — बार-बार उपयोग होने वाले डेटा को तेज़ी से लोड करने वाली उच्च-गति मेमोरी।',
    gu: 'કેશ મેમરી — વારંવાર વપરાતો ડેટા ઝડપથી લોડ કરવા માટેની હાઈ-સ્પીડ મેમરી.',
    related: ['algorithm'],
  },
};

const ALIASES: Record<string, string> = {
  sin: 'trigonometry',
  cos: 'trigonometry',
  tan: 'trigonometry',
  cosec: 'trigonometry',
  cot: 'trigonometry',
  pythagoras: 'pythagoras theorem',
  pythagorean: 'pythagoras theorem',
  si: 'simple interest',
  ci: 'compound interest',
  gcd: 'hcf',
  prime: 'prime number',
  primes: 'prime number',
  mean: 'average',
  profit: 'profit and loss',
  loss: 'profit and loss',
  fr: 'fundamental rights',
  rbi: 'monetary policy',
  repo: 'repo rate',
  venn: 'venn diagram',
  seating: 'seating arrangement',
  blood: 'blood relation',
  https: 'encryption',
  http: 'protocol',
  ohm: 'resistance',
  ohms: 'resistance',
  volt: 'voltage',
};

function resolveOfflineKey(rawKey: string): string | null {
  const key = rawKey.toLowerCase().trim();
  if (OFFLINE_GLOSSARY[key]) return key;
  if (ALIASES[key]) return ALIASES[key];

  // Try morphological stems (plurals / -ies / -es / -ing / -ed)
  const candidates: string[] = [];
  if (key.endsWith('ies') && key.length > 4) candidates.push(`${key.slice(0, -3)}y`);
  if (key.endsWith('es') && key.length > 4) candidates.push(key.slice(0, -2));
  if (key.endsWith('s') && key.length > 3) candidates.push(key.slice(0, -1));
  if (key.endsWith('ing') && key.length > 5) {
    candidates.push(key.slice(0, -3), `${key.slice(0, -3)}e`);
  }
  if (key.endsWith('ed') && key.length > 4) {
    candidates.push(key.slice(0, -2), `${key.slice(0, -1)}`);
  }
  for (const c of candidates) {
    if (OFFLINE_GLOSSARY[c]) return c;
    if (ALIASES[c]) return ALIASES[c];
  }
  return null;
}

/** Fast offline autocomplete suggestions for Quick Concept Search (works even without .SRT or on YouTube!). */
export function searchGlossary(query: string, limit = 6): { term: string; pos: string }[] {
  const q = normalizeLookupTerm(query).toLowerCase();
  const keys = Object.keys(OFFLINE_GLOSSARY);
  if (!q) {
    return ['trigonometry', 'hypotenuse', 'syllogism', 'compound interest', 'fundamental rights', 'photosynthesis']
      .slice(0, limit)
      .map((k) => ({ term: k, pos: OFFLINE_GLOSSARY[k].pos }));
  }
  const starts: string[] = [];
  const contains: string[] = [];
  for (const k of keys) {
    if (k.startsWith(q)) starts.push(k);
    else if (k.includes(q) || OFFLINE_GLOSSARY[k].pos.toLowerCase().includes(q)) contains.push(k);
  }
  return [...starts, ...contains].slice(0, limit).map((k) => ({
    term: k,
    pos: OFFLINE_GLOSSARY[k].pos,
  }));
}

/** Speaks a term aloud using browser Web Speech Synthesis (for instant pronunciation while studying). */
export function speakConceptTerm(text: string, lang: LookupLang = 'en'): boolean {
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === 'hi' ? 'hi-IN' : lang === 'gu' ? 'gu-IN' : 'en-IN';
    utter.rate = 0.94;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

const lookupCache = new Map<string, ConceptEntry>();
const translationCache = new Map<string, string>();

/** Instant offline-first lookup with online Free Dictionary + Wikipedia enrichment & EN/HI/GU translation. */
export async function lookupConcept(
  rawTerm: string,
  lang: LookupLang = 'en'
): Promise<ConceptEntry> {
  const clean = normalizeLookupTerm(rawTerm);
  const key = clean.toLowerCase();
  if (!key) {
    return {
      term: rawTerm,
      partOfSpeech: 'Term',
      definition: 'Click any word inside captions or type a concept above to look up its meaning.',
      source: 'fallback',
    };
  }

  let entry = lookupCache.get(key);

  // 1. Instant offline glossary match (exact, alias, or morphological stem)
  if (!entry) {
    const matchedKey = resolveOfflineKey(key);
    if (matchedKey) {
      const hit = OFFLINE_GLOSSARY[matchedKey];
      entry = {
        term: matchedKey === key ? clean : matchedKey,
        partOfSpeech: hit.pos,
        phonetic: hit.phonetic,
        definition: hit.def,
        example: hit.ex,
        hindi: hit.hi,
        gujarati: hit.gu,
        related: hit.related,
        source: 'offline-glossary',
      };
      lookupCache.set(key, entry);
    }
  }

  // 2. Online dictionary / Wikipedia enrichment if not in offline glossary
  if (!entry && typeof fetch === 'function') {
    const isSingleWord = !key.includes(' ');
    if (isSingleWord) {
      try {
        const res = await fetch(
          `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (res.ok) {
          const data = (await res.json()) as Array<{
            word?: string;
            phonetic?: string;
            phonetics?: Array<{ text?: string }>;
            meanings?: Array<{
              partOfSpeech?: string;
              definitions?: Array<{ definition?: string; example?: string }>;
            }>;
          }>;
          const first = data?.[0];
          const meaning = first?.meanings?.[0];
          const defObj = meaning?.definitions?.[0];
          const phonetic = first?.phonetic || first?.phonetics?.find((p) => p.text)?.text;
          if (defObj?.definition) {
            entry = {
              term: first.word || clean,
              partOfSpeech: meaning?.partOfSpeech || 'Term',
              phonetic,
              definition: defObj.definition,
              example: defObj.example,
              source: 'dictionary-api',
            };
          }
        }
      } catch {
        // Offline or timeout — try Wikipedia or fallback below
      }
    }

    if (!entry) {
      try {
        const wikiRes = await fetch(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean.replace(/\s+/g, '_'))}`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (wikiRes.ok) {
          const wiki = (await wikiRes.json()) as {
            title?: string;
            description?: string;
            extract?: string;
          };
          if (wiki.extract) {
            entry = {
              term: wiki.title || clean,
              partOfSpeech: wiki.description || 'Concept',
              definition: wiki.extract.length > 260 ? `${wiki.extract.slice(0, 257)}…` : wiki.extract,
              source: 'wikipedia',
            };
          }
        }
      } catch {
        // Offline or not found
      }
    }

    if (entry) {
      lookupCache.set(key, entry);
    }
  }

  if (!entry) {
    entry = {
      term: clean,
      partOfSpeech: 'Study Term',
      definition:
        'Not found in the built-in 100+ term offline glossary (or currently offline). You can still save this term to your study bookmarks or try a root word.',
      source: 'fallback',
    };
  }

  // 3. Online Hindi / Gujarati translation if requested and not already present
  if (lang !== 'en' && typeof fetch === 'function') {
    const needTranslation = (lang === 'hi' && !entry.hindi) || (lang === 'gu' && !entry.gujarati);
    if (needTranslation) {
      const tKey = `${lang}:${key}`;
      let translated = translationCache.get(tKey);
      if (!translated) {
        try {
          const textToTranslate =
            entry.source === 'fallback'
              ? entry.term
              : `${entry.term} — ${entry.definition}`.slice(0, 320);
          const tr = await fetch(
            `https://api.mymemory.translated.net/get?q=${encodeURIComponent(textToTranslate)}&langpair=en|${lang}`,
            { signal: AbortSignal.timeout(4500) }
          );
          if (tr.ok) {
            const j = (await tr.json()) as { responseData?: { translatedText?: string } };
            const candidate = j.responseData?.translatedText?.trim();
            if (candidate && !candidate.toUpperCase().includes('MYMEMORY WARNING')) {
              translated = candidate;
              translationCache.set(tKey, translated);
            }
          }
        } catch {
          // Graceful offline skip
        }
      }
      if (translated) {
        entry = {
          ...entry,
          ...(lang === 'hi' ? { hindi: translated } : { gujarati: translated }),
        };
        lookupCache.set(key, entry);
      }
    }
  }

  return entry;
}
