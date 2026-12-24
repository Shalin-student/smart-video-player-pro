import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, BookmarkPlus, Globe, Loader2, Sparkles, Volume2, X } from 'lucide-react';
import {
  ConceptEntry,
  LookupLang,
  lookupConcept,
  normalizeLookupTerm,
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
}

export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({
  text,
  soundCue,
  emptyHint,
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
}) => {
  const [activeTerm, setActiveTerm] = useState<string | null>(null);
  const [entry, setEntry] = useState<ConceptEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const pausedByLookupRef = useRef(false);
  const popupRef = useRef<HTMLDivElement | null>(null);

  const openLookup = useCallback(
    async (rawTerm: string, langOverride?: LookupLang) => {
      const clean = normalizeLookupTerm(rawTerm);
      if (clean.length < 2) return;
      const targetLang = langOverride ?? lookupLang;
      if (!pausedByLookupRef.current) {
        pausedByLookupRef.current = true;
        onPauseForLookup();
      }
      setActiveTerm(clean);
      setSavedNotice(false);
      setLoading(true);
      const res = await lookupConcept(clean, targetLang);
      setEntry(res);
      setLoading(false);
    },
    [lookupLang, onPauseForLookup]
  );

  const closeLookup = useCallback(
    (resume = true) => {
      setActiveTerm(null);
      setEntry(null);
      setLoading(false);
      setSavedNotice(false);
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
    if (!activeTerm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeLookup(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [activeTerm, closeLookup]);

  // Support highlighting a multi-word technical phrase inside captions
  const handleCaptionMouseUp = () => {
    const sel = window.getSelection?.()?.toString().trim() ?? '';
    if (sel.length >= 3 && sel.includes(' ') && sel.length <= 48) {
      void openLookup(sel);
      window.getSelection?.()?.removeAllRanges();
    }
  };

  const lines = text ? text.split('\n').filter((l) => l.trim().length > 0) : [];
  const hasVisibleCaption = lines.length > 0 || Boolean(soundCue);

  return (
    <div
      className="cc-stage-anchor"
      style={{ bottom: `${Math.max(76, styleConfig.bottomOffset + 22)}px` }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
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
                {entry.example && <div className="cc-lookup-example">Example / Formula: {entry.example}</div>}
                {lookupLang === 'hi' && (
                  <div className="cc-lookup-translation">
                    <strong>हिन्दी:</strong>{' '}
                    {loading && !entry.hindi ? 'Translating…' : entry.hindi || 'Translation unavailable offline.'}
                  </div>
                )}
                {lookupLang === 'gu' && (
                  <div className="cc-lookup-translation">
                    <strong>ગુજરાતી:</strong>{' '}
                    {loading && !entry.gujarati ? 'અનુવાદ લોડ થાય છે…' : entry.gujarati || 'ઓફલાઇન અનુવાદ ઉપલબ્ધ નથી.'}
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
            <div style={{ display: 'flex', gap: 6 }}>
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
          <span>CC Active · Click words for instant lookup</span>
          {onImportSubtitleClick && (
            <button type="button" className="cc-hint-btn" onClick={onImportSubtitleClick}>
              Load .SRT / .VTT
            </button>
          )}
          {liveSpeechSupported && onToggleLiveSpeech && (
            <button
              type="button"
              className={`cc-hint-btn ${liveSpeechActive ? 'active' : ''}`}
              onClick={onToggleLiveSpeech}
            >
              {liveSpeechActive ? '● Live Speech ON' : 'Live Speech CC'}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
};
