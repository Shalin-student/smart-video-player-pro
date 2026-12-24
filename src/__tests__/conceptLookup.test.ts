import { describe, expect, it } from 'vitest';
import {
  lookupConcept,
  normalizeLookupTerm,
  searchGlossary,
  tokenizeCaptionLine,
} from '../lib/conceptLookup';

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
  it('returns instant offline definitions with Hindi, Gujarati, phonetic & related terms', async () => {
    const res = await lookupConcept('Trigonometry!', 'gu');
    expect(res.source).toBe('offline-glossary');
    expect(res.definition.toLowerCase()).toContain('triangles');
    expect(res.gujarati).toContain('ત્રિકોણમિતિ');
    expect(res.hindi).toContain('त्रिकोणमिति');
    expect(res.related?.length).toBeGreaterThan(0);
  });

  it('resolves plurals, aliases, and multi-word SSC concepts offline', async () => {
    const plural = await lookupConcept('equations', 'hi');
    expect(plural.source).toBe('offline-glossary');
    expect(plural.hindi).toContain('समीकरण');

    const alias = await lookupConcept('CI', 'gu');
    expect(alias.source).toBe('offline-glossary');
    expect(alias.term).toBe('compound interest');
    expect(alias.gujarati).toContain('ચક્રવૃદ્ધિ');

    const phrase = await lookupConcept('Fundamental Rights', 'gu');
    expect(phrase.source).toBe('offline-glossary');
    expect(phrase.gujarati).toContain('મૂળભૂત');
  });

  it('provides fast offline glossary autocomplete suggestions', () => {
    const hits = searchGlossary('trig', 5);
    expect(hits.some((h) => h.term === 'trigonometry')).toBe(true);
    const defaultHits = searchGlossary('', 6);
    expect(defaultHits.length).toBe(6);
  });
});
