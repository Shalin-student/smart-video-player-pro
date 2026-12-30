import { SubtitleCue } from '../../types/player';

/** Maths signs, numbers and exam words in English, Hindi and Gujarati. They need more time. */
const TECHNICAL_WORD =
  /[=+\-*/^%<>√∑πθΔ±×÷₹]|(?:\d+(?:[.,:/]\d+)?)|(?:article|section|theorem|formula|equation|ratio|proportion|percentage|trigonometry|geometry|algebra|calculus|mensuration|hypotenuse|perpendicular|syllogism|constitution|amendment|fundamental|jurisdiction|photosynthesis|velocity|acceleration|momentum|algorithm|polynomial|quadratic|probability|permutation|combination|compound|interest|dividend|divisor|quotient|remainder|sin|cos|tan|cot|sec|cosec|log|lcm|hcf|pyq)|(?:सूत्र|प्रमेय|अनुपात|प्रतिशत|समीकरण|संविधान|अनुच्छेद|संशोधन|क्षेत्रफल|परिमाप|आयतन|त्रिकोणमिति|ज्यामिति|बीजगणित|चक्रवृद्धि|ब्याज|महत्तम|लघुत्तम|विभाज्यता)|(?:સૂત્ર|પ્રમેય|ગુણોત્તર|ટકાવારી|સમીકરણ|બંધારણ|કલમ|સુધારો|ક્ષેત્રફળ|ત્રિકોણમિતિ|ભૂમિતિ|બીજગણિત|ચક્રવૃદ્ધિ|વ્યાજ)/i;

const NOT_SPEECH = /\[[^\]]+\]|\([^)]*\b(?:music|applause|laughter)\b[^)]*\)|♪[^♪]*♪/gi;

export interface CueDensity {
  /** words per second */
  wps: number;
  /** letters per second */
  cps: number;
  /** share of technical words, 0-1 */
  technicalDensity: number;
}

export function analyzeCueDensity(cue: SubtitleCue | null): CueDensity {
  const words = cue ? cue.text.replace(NOT_SPEECH, ' ').trim().split(/\s+/).filter(Boolean) : [];
  if (!cue || words.length === 0) return { wps: 0, cps: 0, technicalDensity: 0 };
  const duration = Math.max(0.6, cue.end - cue.start);
  const letters = words.reduce((sum, w) => sum + w.length, 0);
  const technical = words.filter((w) => w.length >= 9 || TECHNICAL_WORD.test(w)).length;
  return { wps: words.length / duration, cps: letters / duration, technicalDensity: technical / words.length };
}

/** Fast or formula-heavy captions: never play these above 1.0x. */
export function isDenseCue(d: CueDensity): boolean {
  return d.wps >= 2.9 || d.cps >= 18 || (d.wps >= 1.5 && d.technicalDensity >= 0.35) || (d.wps >= 2.2 && d.technicalDensity >= 0.25);
}
