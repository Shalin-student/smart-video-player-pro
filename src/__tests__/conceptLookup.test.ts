import { describe, expect, it } from 'vitest';
import { lookupConcept, normalizeLookupTerm, tokenizeCaptionLine } from '../lib/conceptLookup';

describe('tokenizeCaptionLine', () => {
  it('separates sound cues like [music] and clickable words cleanly', () => {
    const segs = tokenizeCaptionLine('[music] Apply trigonometry to find hypotenuse!');
    expect(segs[0]).toEqual({ type: 'cue', text: '[music]' });
    const words = segs.filter((s) => s.type === 'word').map((s) => s.cleanWord);
    expect(words).toEqual(['Apply', 'trigonometry', 'to', 'find', 'hypotenuse']);
  });
});

describe('normalizeLookupTerm', () => {
  it('strips leading/trailing punctuation while keeping Unicode letters', () => {
    expect(normalizeLookupTerm('  "Trigonometry," ')).toBe('Trigonometry');
    expect(normalizeLookupTerm('(hypotenuse!)')).toBe('hypotenuse');
  });
});

describe('lookupConcept offline study glossary', () => {
  it('returns instant offline definitions with Hindi and Gujarati translations', async () => {
    const res = await lookupConcept('Trigonometry!', 'gu');
    expect(res.source).toBe('offline-glossary');
    expect(res.definition.toLowerCase()).toContain('triangles');
    expect(res.gujarati).toContain('ત્રિકોણમિતિ');
    expect(res.hindi).toContain('त्रिकोणमिति');
  });
});
