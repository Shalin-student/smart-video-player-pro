export type LookupLang = 'en' | 'hi' | 'gu';

export interface ConceptEntry {
  term: string;
  partOfSpeech: string;
  phonetic?: string;
  definition: string;
  example?: string;
  hindi?: string;
  gujarati?: string;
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
  def: string;
  ex?: string;
  hi: string;
  gu: string;
}

// Curated 100% offline study glossary covering SSC Maths, Reasoning, Science, Polity, Economy, English & CS
const OFFLINE_GLOSSARY: Record<string, OfflineDef> = {
  trigonometry: {
    pos: 'Mathematics',
    def: 'Branch of mathematics dealing with relationships between side lengths and angles of triangles (sin, cos, tan).',
    ex: 'sin²θ + cos²θ = 1',
    hi: 'त्रिकोणमिति — त्रिभुज की भुजाओं और कोणों के संबंध का अध्ययन।',
    gu: 'ત્રિકોણમિતિ — ત્રિકોણની બાજુઓ અને ખૂણાઓ વચ્ચેના સંબંધનો અભ્યાસ.',
  },
  hypotenuse: {
    pos: 'Geometry',
    def: 'The longest side of a right-angled triangle, always opposite the 90° right angle.',
    ex: 'h² = base² + perpendicular²',
    hi: 'कर्ण — समकोण त्रिभुज की सबसे लंबी भुजा (90° के सामने)।',
    gu: 'કર્ણ — કાટકોણ ત્રિકોણની સૌથી લાંબી બાજુ (90° ની સામે).',
  },
  algebra: {
    pos: 'Mathematics',
    def: 'Area of mathematics using letters and symbols to represent numbers and quantities in formulas and equations.',
    ex: '(a + b)² = a² + 2ab + b²',
    hi: 'बीजगणित — समीकरणों में संख्याओं के स्थान पर अक्षरों/प्रतीकों का उपयोग।',
    gu: 'બીજગણિત — સમીકરણોમાં સંખ્યાઓને બદલે અક્ષરો અને ચિહ્નોનો ઉપયોગ.',
  },
  geometry: {
    pos: 'Mathematics',
    def: 'Study of shapes, sizes, angles, positions, and properties of 2D/3D space.',
    hi: 'ज्यामिति — आकृतियों, कोणों और स्थान के गुणों का अध्ययन।',
    gu: 'ભૂમિતિ — આકારો, ખૂણાઓ અને જગ્યાના ગુણધર્મોનો અભ્યાસ.',
  },
  percentage: {
    pos: 'Arithmetic',
    def: 'A number or ratio expressed as a fraction of 100 (symbol %).',
    ex: '25% = 25/100 = 1/4',
    hi: 'प्रतिशत — प्रति सौ (100) पर व्यक्त की जाने वाली संख्या या अनुपात।',
    gu: 'ટકાવારી — 100 ના ભાગ તરીકે દર્શાવાતી સંખ્યા કે ગુણોત્તર.',
  },
  ratio: {
    pos: 'Arithmetic',
    def: 'Comparison of two quantities of the same unit showing how many times one contains the other (a : b).',
    hi: 'अनुपात — समान इकाई वाली दो मात्राओं की तुलना।',
    gu: 'ગુણોત્તર — સમાન એકમ ધરાવતા બે જથ્થાઓની સરખામણી.',
  },
  proportion: {
    pos: 'Arithmetic',
    def: 'An equation stating that two ratios are equal (a : b :: c : d, so a×d = b×c).',
    hi: 'समानुपात — जब दो अनुपात आपस में बराबर हों।',
    gu: 'પ્રમાણ — જ્યારે બે ગુણોત્તર સમાન હોય (a×d = b×c).',
  },
  syllogism: {
    pos: 'Reasoning',
    def: 'Logical argument that applies deductive reasoning to arrive at a conclusion from two or more statements (premises).',
    hi: 'न्याय निगमन — दिए गए कथनों से तार्किक निष्कर्ष निकालने की विधि।',
    gu: 'તર્કશાસ્ત્ર (સિલોજિઝમ) — આપેલા વિધાનો પરથી તાર્કિક નિષ્કર્ષ કાઢવાની રીત.',
  },
  coding: {
    pos: 'Reasoning / CS',
    def: 'Converting letters, numbers, or instructions into a secret pattern or structured rule.',
    hi: 'कोडिंग — अक्षरों या संख्याओं को किसी विशेष नियम/कोड में बदलना।',
    gu: 'કોડિંગ — અક્ષરો અથવા સંખ્યાઓને ચોક્કસ નિયમ મુજબ કોડમાં બદલવું.',
  },
  decoding: {
    pos: 'Reasoning / CS',
    def: 'Reversing a coding rule to recover the original word, number, or message.',
    hi: 'डिकोडिंग — कोड से मूल शब्द या संदेश का पता लगाना।',
    gu: 'ડિકોડિંગ — કોડમાંથી મૂળ શબ્દ કે સંદેશ શોધવો.',
  },
  permutation: {
    pos: 'Mathematics',
    def: 'Arrangement of items in a specific order where order matters: nPr = n! / (n - r)!',
    hi: 'क्रमचय — वस्तुओं को एक निश्चित क्रम में सजाने के तरीके (क्रम महत्वपूर्ण है)।',
    gu: 'ક્રમચય — વસ્તુઓને ચોક્કસ ક્રમમાં ગોઠવવાની રીતો (ક્રમ મહત્વનો છે).',
  },
  combination: {
    pos: 'Mathematics',
    def: 'Selection of items from a group where order does NOT matter: nCr = n! / (r!(n - r)!)',
    hi: 'संचय — वस्तुओं का चयन जहाँ क्रम महत्वपूर्ण नहीं होता।',
    gu: 'સંચય — વસ્તુઓની પસંદગી જ્યાં ક્રમ મહત્વનો નથી.',
  },
  probability: {
    pos: 'Mathematics',
    def: 'Measure of how likely an event is to occur: P(E) = Favorable outcomes / Total outcomes (0 to 1).',
    hi: 'प्रायिकता — किसी घटना के घटित होने की संभावना का माप।',
    gu: 'સંભાવના — કોઈ ઘટના બનવાની શક્યતાનું માપ (0 થી 1 વચ્ચે).',
  },
  polynomial: {
    pos: 'Algebra',
    def: 'Mathematical expression made of variables and coefficients using addition, subtraction, multiplication, and non-negative integer exponents.',
    hi: 'बहुपद — चर और गुणांकों से बना बीजीय व्यंजक।',
    gu: 'બહુપદી — ચલ અને સહગુણકોથી બનેલી બીજગણિતીય પદાવલિ.',
  },
  quadratic: {
    pos: 'Algebra',
    def: 'Equation of degree 2 in the form ax² + bx + c = 0; roots given by (-b ± √(b²-4ac)) / 2a.',
    hi: 'द्विघात समीकरण — घात 2 वाला समीकरण (ax² + bx + c = 0)।',
    gu: 'દ્વિઘાત સમીકરણ — 2 ઘાત ધરાવતું સમીકરણ (ax² + bx + c = 0).',
  },
  theorem: {
    pos: 'Mathematics',
    def: 'A mathematical statement proven to be true using previously established definitions and axioms.',
    hi: 'प्रमेय — तर्क और प्रमाण द्वारा सिद्ध किया गया गणितीय कथन।',
    gu: 'પ્રમેય — તર્ક અને સાબિતી દ્વારા સિદ્ધ કરાયેલું ગાણિતિક વિધાન.',
  },
  compound: {
    pos: 'Finance / Chemistry',
    def: 'In maths: interest calculated on principal plus accumulated interest. In chemistry: substance formed by chemically bonded elements.',
    ex: 'CI = P(1 + R/100)ᵀ - P',
    hi: 'चक्रवृद्धि / यौगिक — ब्याज पर ब्याज लगना (गणित) या तत्वों का रासायनिक मेल (रसायन)।',
    gu: 'ચક્રવૃદ્ધિ / સંયોજન — વ્યાજ પર વ્યાજ (ગણિત) અથવા તત્વોનું રાસાયણિક જોડાણ.',
  },
  constitution: {
    pos: 'Polity',
    def: 'Supreme law of a nation defining the structure of government, fundamental rights, and duties of citizens.',
    hi: 'संविधान — किसी देश का सर्वोच्च कानून जो शासन और नागरिकों के अधिकार तय करता है।',
    gu: 'બંધારણ — દેશનો સર્વોચ્ચ કાયદો જે સરકારનું માળખું અને નાગરિકોના અધિકારો નક્કી કરે છે.',
  },
  amendment: {
    pos: 'Polity',
    def: 'Formal change or addition made to a constitution or law (Article 368 in India).',
    hi: 'संशोधन — संविधान या कानून में किया जाने वाला औपचारिक परिवर्तन।',
    gu: 'સુધારો — બંધારણ અથવા કાયદામાં કરાતો સત્તાવાર ફેરફાર (અનુચ્છેદ 368).',
  },
  inflation: {
    pos: 'Economics',
    def: 'Sustained rise in the general price level of goods and services, reducing purchasing power of money.',
    hi: 'मुद्रास्फीति (महँगाई) — वस्तुओं और सेवाओं की कीमतों में लगातार वृद्धि।',
    gu: 'ફુગાવો (મોંઘવારી) — વસ્તુઓ અને સેવાઓના ભાવમાં સતત વધારો.',
  },
  photosynthesis: {
    pos: 'Biology',
    def: 'Process by which green plants use sunlight, water, and CO₂ to synthesize glucose and release oxygen.',
    hi: 'प्रकाश संश्लेषण — हरे पौधों द्वारा सूर्य के प्रकाश से भोजन बनाने की प्रक्रिया।',
    gu: 'પ્રકાશસંશ્લેષણ — લીલા છોડ દ્વારા સૂર્યપ્રકાશની મદદથી ખોરાક બનાવવાની પ્રક્રિયા.',
  },
  velocity: {
    pos: 'Physics',
    def: 'Vector quantity measuring rate of change of displacement with direction (m/s).',
    hi: 'वेग — निश्चित दिशा में विस्थापन के परिवर्तन की दर (सदिश राशि)।',
    gu: 'વેગ — ચોક્કસ દિશામાં સ્થાનાંતરના ફેરફારનો દર (સદિશ રાશિ).',
  },
  acceleration: {
    pos: 'Physics',
    def: 'Rate of change of velocity per unit time: a = (v - u) / t (m/s²).',
    hi: 'त्वरण — प्रति इकाई समय में वेग में होने वाला परिवर्तन।',
    gu: 'પ્રવેગ — એકમ સમયમાં વેગમાં થતા ફેરફારનો દર.',
  },
  inertia: {
    pos: 'Physics',
    def: 'Tendency of an object to resist any change in its state of rest or uniform motion (Newton’s 1st Law).',
    hi: 'जड़त्व — वस्तु की अपनी विराम या गति की अवस्था बनाए रखने की प्रवृत्ति।',
    gu: 'જડત્વ — પદાર્થની પોતાની સ્થિર કે ગતિમાન અવસ્થા જાળવી રાખવાની વૃત્તિ.',
  },
  synonym: {
    pos: 'English Grammar',
    def: 'A word or phrase having the same or nearly the same meaning as another word.',
    hi: 'पर्यायवाची — समान अर्थ रखने वाला शब्द।',
    gu: 'સમાનાર્થી શબ્દ — સમાન અર્થ ધરાવતો શબ્દ.',
  },
  antonym: {
    pos: 'English Grammar',
    def: 'A word that has the opposite meaning of another word.',
    hi: 'विलोम शब्द — विपरीत अर्थ रखने वाला शब्द।',
    gu: 'વિરુદ્ધાર્થી શબ્દ — વિરોધી અર્થ ધરાવતો શબ્દ.',
  },
  idiom: {
    pos: 'English Grammar',
    def: 'Expression whose figurative meaning is different from the literal meaning of its individual words.',
    hi: 'मुहावरा — ऐसा वाक्यांश जिसका विशेष/लाक्षणिक अर्थ सामान्य अर्थ से अलग हो।',
    gu: 'રૂઢિપ્રયોગ — એવો શબ્દસમૂહ જેનો વિશિષ્ટ અર્થ શાબ્દિક અર્થથી અલગ હોય.',
  },
  algorithm: {
    pos: 'Computer Science',
    def: 'Step-by-step finite set of unambiguous rules to solve a specific problem or calculation.',
    hi: 'एल्गोरिथ्म — किसी समस्या को हल करने के चरणबद्ध निर्देशों का समूह।',
    gu: 'અલ્ગોરિધમ — કોઈ સમસ્યા ઉકેલવા માટેની ક્રમબદ્ધ સૂચનાઓનો સમૂહ.',
  },
  dividend: {
    pos: 'Arithmetic / Finance',
    def: 'In division: the number being divided (Dividend = Divisor × Quotient + Remainder). In finance: profit share paid to shareholders.',
    hi: 'भाज्य / लाभांश — भाग में वह संख्या जिसे भाग दिया जाए।',
    gu: 'ભાજ્ય / ડિવિડન્ડ — ભાગાકારમાં જે સંખ્યાને ભાગવામાં આવે તે.',
  },
  average: {
    pos: 'Arithmetic',
    def: 'Arithmetic mean equal to the sum of all observations divided by the total count of observations.',
    hi: 'औसत — सभी संख्याओं के योग को उनकी कुल संख्या से भाग देने पर प्राप्त मान।',
    gu: 'સરેરાશ — બધી સંખ્યાઓના સરવાળાને કુલ સંખ્યા વડે ભાગવાથી મળતું મૂલ્ય.',
  },
  median: {
    pos: 'Statistics',
    def: 'The middle value in a dataset when arranged in ascending or descending order.',
    hi: 'माध्यिका — आरोही क्रम में सजाए गए आँकड़ों का ठीक बीच वाला मान।',
    gu: 'મધ્યસ્થ — ચડતા ક્રમમાં ગોઠવેલી માહિતીની બરાબર વચ્ચેની કિંમત.',
  },
  isosceles: {
    pos: 'Geometry',
    def: 'A triangle that has two sides of equal length and two equal base angles.',
    hi: 'समद्विबाहु त्रिभुज — वह त्रिभुज जिसकी दो भुजाएँ बराबर हों।',
    gu: 'સમદ્વિબાજુ ત્રિકોણ — જે ત્રિકોણની બે બાજુઓ સમાન હોય.',
  },
  equilateral: {
    pos: 'Geometry',
    def: 'A triangle with all three sides equal and every interior angle equal to 60°.',
    hi: 'समबाहु त्रिभुज — जिसकी तीनों भुजाएँ बराबर और प्रत्येक कोण 60° हो।',
    gu: 'સમબાજુ ત્રિકોણ — જેની ત્રણેય બાજુઓ સમાન અને દરેક ખૂણો 60° હોય.',
  },
  congruent: {
    pos: 'Geometry',
    def: 'Geometric figures that have the exact same shape and size (SSS, SAS, ASA, RHS rules).',
    hi: 'सर्वांगसम — ऐसी आकृतियाँ जिनका आकार और माप बिल्कुल समान हो।',
    gu: 'એકરૂપ — એવા આકારો જેમના માપ અને આકાર બિલકુલ સમાન હોય.',
  },
  tangent: {
    pos: 'Geometry / Trig',
    def: 'A straight line that touches a circle or curve at exactly one point, perpendicular to the radius at that point.',
    hi: 'स्पर्श रेखा — वृत्त को केवल एक बिंदु पर छूने वाली रेखा।',
    gu: 'સ્પર્શક — વર્તુળને માત્ર એક જ બિંદુએ સ્પર્શતી રેખા.',
  },
  chord: {
    pos: 'Geometry',
    def: 'A line segment whose both endpoints lie on the circumference of a circle (diameter is the longest chord).',
    hi: 'जीवा — वृत्त की परिधि के किन्हीं दो बिंदुओं को मिलाने वाला रेखाखंड।',
    gu: 'જીવા — વર્તુળના પરિઘ પરના કોઈપણ બે બિંદુઓને જોડતો રેખાખંડ.',
  },
};

const lookupCache = new Map<string, ConceptEntry>();
const translationCache = new Map<string, string>();

/** Instant offline-first lookup with online Free Dictionary + Wikipedia enrichment & optional translation. */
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
      definition: 'Select or click a word inside the caption to look up its meaning.',
      source: 'fallback',
    };
  }

  let entry = lookupCache.get(key);

  // 1. Instant offline glossary match (exact or simple singular stem)
  if (!entry) {
    const stem = key.endsWith('s') && key.length > 4 ? key.slice(0, -1) : key;
    const hit = OFFLINE_GLOSSARY[key] ?? OFFLINE_GLOSSARY[stem];
    if (hit) {
      entry = {
        term: clean,
        partOfSpeech: hit.pos,
        definition: hit.def,
        example: hit.ex,
        hindi: hit.hi,
        gujarati: hit.gu,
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
            meanings?: Array<{
              partOfSpeech?: string;
              definitions?: Array<{ definition?: string; example?: string }>;
            }>;
          }>;
          const first = data?.[0];
          const meaning = first?.meanings?.[0];
          const defObj = meaning?.definitions?.[0];
          if (defObj?.definition) {
            entry = {
              term: first.word || clean,
              partOfSpeech: meaning?.partOfSpeech || 'Term',
              phonetic: first.phonetic,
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
        'Not found in the offline glossary (or currently offline). You can still save this term to your study bookmarks or check online when connected.',
      source: 'fallback',
    };
  }

  // 3. Optional Hindi / Gujarati translation if requested and not already present
  if (lang !== 'en' && typeof fetch === 'function') {
    const needTranslation = (lang === 'hi' && !entry.hindi) || (lang === 'gu' && !entry.gujarati);
    if (needTranslation) {
      const tKey = `${lang}:${key}`;
      let translated = translationCache.get(tKey);
      if (!translated) {
        try {
          const textToTranslate = `${entry.term}: ${entry.definition}`.slice(0, 320);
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
