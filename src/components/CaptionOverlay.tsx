import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  BookmarkPlus,
  Check,
  Copy,
  Globe,
  Loader2,
  Search,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  ConceptEntry,
  LookupLang,
  lookupConcept,
  normalizeLookupTerm,
  searchGlossary,
  speakConceptTerm,
  tokenizeCaptionLine,
} from '../lib/conceptLookup';
import { SubtitleStyle } from '../types/player';

interface CaptionOverlayProps {
  /** Active caption text (from .srt/.vtt track or live speech recognition) */
  text: string | null;
  /** Live audio-detected sound cue when no subtitle cue mentions one, e.g. "[music]" */
  soundCue?: string | null;
  /** True when user turned CC on, no .srt exists, and live speech is idle */
  emptyHint?: boolean;
  /** Optional external term triggered from CC popover Quick Lookup search */
  externalLookupTerm?: string | null;
  onExternalLookupConsumed?: () => void;
  styleConfig: SubtitleStyle;
  lookupLang: LookupLang;
  onChangeLookupLang: (lang: LookupLang) => void;
  onPauseForLookup: () => void;
  onResumeAfterLookup: () => void;
  onSaveTermToBookmark: (term: string, definition: string) => void;
  onImportSubtitleClick?: () => void;
  onToggleLiveSpeech?: () => void;
  liveSpeechActive?: boolean;
  liveSpeechSupported?: boolean;
  isYouTube?: boolean;
  controlsVisible?: boolean;
}

export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({
  text,
  soundCue,
  emptyHint,
  externalLookupTerm,
  onExternalLookupConsumed,
  styleConfig,
  lookupLang,
  onChangeLookupLang,
  onPauseForLookup,
  onResumeAfterLookup,
  onSaveTermToBookmark,
  onImportSubtitleClick,
  onToggleLiveSpeech,
  liveSpeechActive,
  liveSpeechSupported,
  isYouTube = false,
  controlsVisible = true,
}) => {
  const [activeTerm, setActiveTerm] = useState<string | null>(null);
  const [entry, setEntry] = useState<ConceptEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const pausedByLookupRef = useRef(false);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const suggestions = useMemo(() => searchGlossary(searchText, 6), [searchText]);

  const openLookup = useCallback(
    async (rawTerm: string, langOverride?: LookupLang) => {
      const clean = normalizeLookupTerm(rawTerm);
      if (clean.length < 2) return;
      const targetLang = langOverride ?? lookupLang;
      if (!pausedByLookupRef.current) {
        pausedByLookupRef.current = true;
        onPauseForLookup();
      }
      setSearchOpen(false);
      setSearchText('');
      setActiveTerm(clean);
      setSavedNotice(false);
      setCopiedNotice(false);
      setLoading(true);
      const res = await lookupConcept(clean, targetLang);
      setEntry(res);
      setLoading(false);
    },
    [lookupLang, onPauseForLookup]
  );

  // Trigger lookup from external CC Quick Search bar (works on YouTube & local without .SRT too!)
  useEffect(() => {
    if (!externalLookupTerm) return;
    void openLookup(externalLookupTerm);
    onExternalLookupConsumed?.();
  }, [externalLookupTerm, openLookup, onExternalLookupConsumed]);

  const closeLookup = useCallback(
    (resume = true) => {
      setActiveTerm(null);
      setEntry(null);
      setLoading(false);
      setSavedNotice(false);
      setCopiedNotice(false);
      setSearchOpen(false);
      if (resume && pausedByLookupRef.current) {
        pausedByLookupRef.current = false;
        onResumeAfterLookup();
      } else {
        pausedByLookupRef.current = false;
      }
    },
    [onResumeAfterLookup]
  );

  // Re-fetch translation when switching EN / HI / GU while popup is open
  useEffect(() => {
    if (!activeTerm) return;
    let alive = true;
    setLoading(true);
    lookupConcept(activeTerm, lookupLang).then((res) => {
      if (!alive) return;
      setEntry(res);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [activeTerm, lookupLang]);

  // Escape closes the definition popup cleanly
  useEffect(() => {
    if (!activeTerm && !searchOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeLookup(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [activeTerm, searchOpen, closeLookup]);

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 30);
    }
  }, [searchOpen]);

  // Support highlighting a multi-word technical phrase inside captions
  const handleCaptionMouseUp = () => {
    const sel = window.getSelection?.()?.toString().trim() ?? '';
    if (sel.length >= 3 && sel.includes(' ') && sel.length <= 48) {
      void openLookup(sel);
      window.getSelection?.()?.removeAllRanges();
    }
  };

  const handleCopyEntry = async () => {
    if (!entry) return;
    const pieces = [
      `${entry.term} (${entry.partOfSpeech}): ${entry.definition}`,
      entry.example ? `Formula / Example: ${entry.example}` : '',
      lookupLang === 'hi' && entry.hindi ? `हिन्दी: ${entry.hindi}` : '',
      lookupLang === 'gu' && entry.gujarati ? `ગુજરાતી: ${entry.gujarati}` : '',
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(pieces.join('\n'));
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const lines = text ? text.split('\n').filter((l) => l.trim().length > 0) : [];
  const hasVisibleCaption = lines.length > 0 || Boolean(soundCue);

  const bottomPx = controlsVisible ? Math.max(58, styleConfig.bottomOffset - 4) : 22;

  return (
    <div
      className="cc-stage-anchor"
      style={{ bottom: `${bottomPx}px` }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {/* Inline Quick Concept Search Bar (works on YouTube & Local videos even without .SRT!) */}
      {searchOpen && !activeTerm && (
        <div className="cc-lookup-card cc-quick-search-card" role="dialog" aria-label="Quick Concept Lookup">
          <div className="cc-lookup-head" style={{ marginBottom: 6 }}>
            <span className="cc-lookup-badge">
              <Search size={11} /> Quick Concept Lookup (100+ Offline Terms + Web)
            </span>
            <button
              type="button"
              className="cc-lookup-close"
              onClick={() => closeLookup(true)}
              aria-label="Close concept search"
            >
              <X size={14} />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchText.trim().length >= 2) void openLookup(searchText);
            }}
            style={{ display: 'flex', gap: 6, marginBottom: 8 }}
          >
            <input
              ref={searchInputRef}
              className="cc-search-input"
              placeholder="Type any word or concept (e.g. trigonometry, syllogism, article)..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <button type="submit" className="cc-lookup-action primary">
              Lookup
            </button>
          </form>
          <div className="cc-suggestion-chips">
            {suggestions.map((s) => (
              <button
                key={s.term}
                type="button"
                className="cc-suggest-chip"
                onClick={() => void openLookup(s.term)}
              >
                <span>{s.term}</span>
                <small>{s.pos}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Instant Definition & Concept Lookup Card */}
      {activeTerm && (
        <div
          ref={popupRef}
          className="cc-lookup-card"
          role="dialog"
          aria-label={`Definition of ${activeTerm}`}
        >
          <div className="cc-lookup-head">
            <div className="cc-lookup-title-group">
              <span className="cc-lookup-badge">
                <BookOpen size={12} /> Concept Lookup
              </span>
              <strong className="cc-lookup-term">{entry?.term || activeTerm}</strong>
              {entry?.phonetic && <span className="cc-lookup-phonetic">{entry.phonetic}</span>}
              {entry?.partOfSpeech && <span className="cc-lookup-pos">{entry.partOfSpeech}</span>}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="cc-lookup-close"
                onClick={() => speakConceptTerm(entry?.term || activeTerm, 'en')}
                title="Listen pronunciation"
                aria-label="Pronounce term"
              >
                <Volume2 size={13} />
              </button>
              <button
                type="button"
                className="cc-lookup-close"
                onClick={() => {
                  setActiveTerm(null);
                  setEntry(null);
                  setSearchOpen(true);
                }}
                title="Search another term"
                aria-label="Search another concept"
              >
                <Search size={13} />
              </button>
              <button
                type="button"
                className="cc-lookup-close"
                onClick={() => closeLookup(true)}
                title="Close & Resume (Esc)"
                aria-label="Close definition popup"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="cc-lookup-langs" role="tablist" aria-label="Translation language">
            {(
              [
                ['en', 'English'],
                ['hi', 'हिन्दी'],
                ['gu', 'ગુજરાતી'],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                role="tab"
                aria-selected={lookupLang === code}
                className={`cc-lang-chip ${lookupLang === code ? 'active' : ''}`}
                onClick={() => onChangeLookupLang(code)}
              >
                <Globe size={11} /> {label}
              </button>
            ))}
          </div>

          <div className="cc-lookup-body">
            {loading && !entry ? (
              <div className="cc-lookup-loading">
                <Loader2 size={15} className="cc-spin" /> Looking up "{activeTerm}"…
              </div>
            ) : entry ? (
              <>
                <p className="cc-lookup-def">{entry.definition}</p>
                {entry.example && <div className="cc-lookup-example">Formula / Example: {entry.example}</div>}
                {lookupLang === 'hi' && (
                  <div className="cc-lookup-translation">
                    <strong>हिन्दी:</strong>{' '}
                    {loading && !entry.hindi ? 'अनुवाद लोड हो रहा है…' : entry.hindi || 'ऑफ़लाइन अनुवाद उपलब्ध नहीं है।'}
                  </div>
                )}
                {lookupLang === 'gu' && (
                  <div className="cc-lookup-translation">
                    <strong>ગુજરાતી:</strong>{' '}
                    {loading && !entry.gujarati ? 'અનુવાદ લોડ થાય છે…' : entry.gujarati || 'ઓફલાઇન અનુવાદ ઉપલબ્ધ નથી.'}
                  </div>
                )}
                {entry.related && entry.related.length > 0 && (
                  <div className="cc-related-row">
                    <span>Related:</span>
                    {entry.related.map((rel) => (
                      <button
                        key={rel}
                        type="button"
                        className="cc-related-chip"
                        onClick={() => void openLookup(rel)}
                      >
                        {rel}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : null}
          </div>

          <div className="cc-lookup-foot">
            <span className="cc-lookup-src">
              <Sparkles size={11} />{' '}
              {entry?.source === 'offline-glossary'
                ? 'Offline Study Glossary'
                : entry?.source === 'dictionary-api'
                  ? 'Dictionary'
                  : entry?.source === 'wikipedia'
                    ? 'Concept Summary'
                    : 'Quick Lookup'}
            </span>
            <div style={{ display: 'flex', gap: 5 }}>
              {entry && (
                <button
                  type="button"
                  className="cc-lookup-action"
                  onClick={() => void handleCopyEntry()}
                  title="Copy definition"
                >
                  {copiedNotice ? <Check size={12} /> : <Copy size={12} />}
                  {copiedNotice ? 'Copied' : 'Copy'}
                </button>
              )}
              {entry && (
                <button
                  type="button"
                  className="cc-lookup-action"
                  onClick={() => {
                    const summary =
                      lookupLang === 'gu' && entry.gujarati
                        ? `${entry.definition} | ગુજરાતી: ${entry.gujarati}`
                        : lookupLang === 'hi' && entry.hindi
                          ? `${entry.definition} | हिन्दी: ${entry.hindi}`
                          : entry.definition;
                    onSaveTermToBookmark(entry.term, summary);
                    setSavedNotice(true);
                  }}
                >
                  <BookmarkPlus size={13} /> {savedNotice ? 'Saved!' : 'Save Note'}
                </button>
              )}
              <button
                type="button"
                className="cc-lookup-action primary"
                onClick={() => closeLookup(true)}
              >
                Resume
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Closed Captions Line Box (Sound Cues + Clickable Words) */}
      {hasVisibleCaption ? (
        <div
          className="cc-caption-box"
          onMouseUp={handleCaptionMouseUp}
          style={{
            fontSize: `${styleConfig.fontSize}px`,
            color: styleConfig.color,
            background: `rgba(8, 10, 16, ${Math.max(0.55, Math.min(0.95, styleConfig.bgOpacity))})`,
          }}
        >
          {soundCue && (
            <div className="cc-sound-cue-line">
              <Volume2 size={13} /> <span>{soundCue}</span>
            </div>
          )}
          {lines.map((line, lineIdx) => (
            <div key={lineIdx} className="cc-caption-line">
              {tokenizeCaptionLine(line).map((seg, segIdx) => {
                if (seg.type === 'cue') {
                  return (
                    <span key={segIdx} className="cc-inline-cue">
                      {seg.text}
                    </span>
                  );
                }
                if (seg.type === 'word' && seg.cleanWord) {
                  const isSelected = activeTerm?.toLowerCase() === seg.cleanWord.toLowerCase();
                  return (
                    <span
                      key={segIdx}
                      role="button"
                      tabIndex={0}
                      className={`cc-word ${isSelected ? 'is-active' : ''}`}
                      title={`Click for instant definition of "${seg.cleanWord}"`}
                      onClick={() => void openLookup(seg.cleanWord!)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void openLookup(seg.cleanWord!);
                        }
                      }}
                    >
                      {seg.text}
                    </span>
                  );
                }
                return <React.Fragment key={segIdx}>{seg.text}</React.Fragment>;
              })}
            </div>
          ))}
        </div>
      ) : emptyHint ? (
        <div className="cc-empty-hint-pill">
          <span>{isYouTube ? 'CC On · YouTube Captions' : 'CC On · Click any word to lookup'}</span>
          <button
            type="button"
            className="cc-hint-btn"
            onClick={() => {
              if (!pausedByLookupRef.current) {
                pausedByLookupRef.current = true;
                onPauseForLookup();
              }
              setSearchOpen(true);
            }}
          >
            <Search size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
            Lookup Concept
          </button>
          {!isYouTube && onImportSubtitleClick && (
            <button type="button" className="cc-hint-btn" onClick={onImportSubtitleClick}>
              Load .SRT / .VTT
            </button>
          )}
          {!isYouTube && liveSpeechSupported && onToggleLiveSpeech && (
            <button
              type="button"
              className={`cc-hint-btn ${liveSpeechActive ? 'active' : ''}`}
              onClick={onToggleLiveSpeech}
            >
              {liveSpeechActive ? '● Listening…' : 'Live Speech CC'}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
};
