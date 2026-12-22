import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Image as ImageIcon, Info, RotateCcw, Upload, X } from 'lucide-react';
import { Playlist } from '../types/player';
import { compressImageFileToDataUrl, normalizeExternalMediaUrl } from '../utils/format';

interface PlaylistEditorModalProps {
  playlist: Playlist;
  onSave: (
    playlistId: string,
    patch: { name: string; description: string; coverThumbnail?: string; accentColor: string }
  ) => void;
  onClose: () => void;
}

const COVER_ACCENTS = [
  { id: '#4452ff', label: 'Royal Cobalt', grad: 'linear-gradient(135deg, #10162f 0%, #2440b8 55%, #4452ff 100%)' },
  { id: '#8b68cc', label: 'Ultraviolet', grad: 'linear-gradient(135deg, #1b1530 0%, #5b3a99 55%, #8b68cc 100%)' },
  { id: '#34a89a', label: 'Emerald Studio', grad: 'linear-gradient(135deg, #0f2422 0%, #1d6b62 55%, #34a89a 100%)' },
  { id: '#ea6a2c', label: 'Amber Sunset', grad: 'linear-gradient(135deg, #2b1810 0%, #9a3f18 55%, #ea6a2c 100%)' },
  { id: '#e11d48', label: 'Crimson Focus', grad: 'linear-gradient(135deg, #2b0f18 0%, #9f1239 55%, #e11d48 100%)' },
  { id: '#0284c7', label: 'Deep Ocean', grad: 'linear-gradient(135deg, #082032 0%, #0369a1 55%, #0ea5e9 100%)' },
];

export const PlaylistEditorModal: React.FC<PlaylistEditorModalProps> = ({
  playlist,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description);
  const [coverThumbnail, setCoverThumbnail] = useState<string | undefined>(playlist.coverThumbnail);
  const [coverUrlInput, setCoverUrlInput] = useState(
    playlist.coverThumbnail && !playlist.coverThumbnail.startsWith('data:') ? playlist.coverThumbnail : ''
  );
  const [accentColor, setAccentColor] = useState(playlist.accentColor || '#4452ff');
  const [uploading, setUploading] = useState(false);
  const [imgStatus, setImgStatus] = useState<'idle' | 'loaded' | 'error'>(
    playlist.coverThumbnail ? 'loaded' : 'idle'
  );
  const [imgDims, setImgDims] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('Please select a PNG, JPG, or WebP image file.');
      return;
    }
    setUploading(true);
    const dataUrl = await compressImageFileToDataUrl(file, 720, 0.84);
    setUploading(false);
    if (!dataUrl) {
      setError('Could not process that image. Please try another file.');
      return;
    }
    setCoverThumbnail(dataUrl);
    setCoverUrlInput('');
    setImgStatus('loaded');
  };

  // Live-extract & auto-apply external image URL immediately on paste/type!
  const handleUrlChange = (raw: string) => {
    setCoverUrlInput(raw);
    setError(null);
    const trimmed = raw.trim();
    if (!trimmed) {
      if (coverThumbnail && !coverThumbnail.startsWith('data:')) {
        setCoverThumbnail(undefined);
        setImgStatus('idle');
      }
      return;
    }
    const normalized = normalizeExternalMediaUrl(trimmed, 'image');
    if (normalized) {
      setCoverThumbnail(normalized.url);
      setImgStatus('idle');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(playlist.id, {
      name: name.trim() || playlist.name,
      description: description.trim(),
      coverThumbnail: imgStatus === 'error' ? undefined : coverThumbnail,
      accentColor,
    });
    onClose();
  };

  const activeGradient =
    COVER_ACCENTS.find((c) => c.id === accentColor)?.grad ?? COVER_ACCENTS[0].grad;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 560, padding: 22 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Edit Playlist & Cover Image"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ImageIcon size={18} color="var(--accent)" />
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--text-bright)' }}>
              Edit Playlist &amp; Cover Image
            </h2>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Live Clickable 16:9 Cover Preview + Recommended Dimensions Hint */}
          <div
            className="sp-cover-preview-box"
            onClick={() => fileRef.current?.click()}
            title="Click to upload a cover image (Recommended: 1280 × 720 px, 16:9)"
            style={{
              height: 182,
              borderRadius: 12,
              border: '1px solid var(--border-strong)',
              overflow: 'hidden',
              position: 'relative',
              display: 'flex',
              alignItems: 'flex-end',
              padding: 14,
              background: activeGradient,
              cursor: 'pointer',
            }}
          >
            {coverThumbnail && imgStatus !== 'error' && (
              <img
                src={coverThumbnail}
                alt={name || 'Playlist cover'}
                referrerPolicy="no-referrer"
                onLoad={(e) => {
                  const target = e.currentTarget;
                  setImgStatus('loaded');
                  setImgDims({ w: target.naturalWidth, h: target.naturalHeight });
                  setError(null);
                }}
                onError={() => {
                  setImgStatus('error');
                  setImgDims(null);
                  setError('That URL did not return a direct image. Right-click the image online → "Copy Image Address", or upload from your computer.');
                }}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                }}
              />
            )}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(to top, rgba(0,0,0,0.78), rgba(0,0,0,0.14))',
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: 10,
                left: 10,
                zIndex: 3,
                padding: '4px 9px',
                borderRadius: 99,
                background: 'rgba(11, 12, 16, 0.78)',
                border: '1px solid rgba(255,255,255,0.22)',
                color: '#f8fafc',
                fontSize: 10.5,
                fontWeight: 700,
                backdropFilter: 'blur(6px)',
              }}
            >
              16:9 · Best: 1280 × 720 px
            </div>
            <div style={{ position: 'relative', zIndex: 2, color: '#ffffff', fontWeight: 800, fontSize: 15 }}>
              {name.trim() || 'Untitled Playlist'}
            </div>
            {coverThumbnail && (
              <button
                type="button"
                className="icon-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setCoverThumbnail(undefined);
                  setCoverUrlInput('');
                  setImgStatus('idle');
                  setImgDims(null);
                  setError(null);
                }}
                style={{
                  position: 'absolute',
                  top: 10,
                  right: 10,
                  zIndex: 3,
                  height: 28,
                  fontSize: 11,
                  background: 'rgba(11,12,16,0.82)',
                  color: '#fff',
                  borderColor: 'rgba(255,255,255,0.28)',
                }}
              >
                <RotateCcw size={12} /> Remove Image
              </button>
            )}
          </div>

          {/* Recommended Image Dimensions Suggestion Box */}
          <div className="sp-dim-suggestion-box">
            <Info size={15} style={{ flexShrink: 0, color: 'var(--accent)' }} />
            <div style={{ fontSize: 11.5, lineHeight: 1.45 }}>
              <strong style={{ color: 'var(--text-bright)' }}>
                Recommended Cover Size: 1280 × 720 px (16:9 Landscape)
              </strong>
              <div style={{ color: 'var(--text-muted)', marginTop: 1 }}>
                Minimum <strong>640 × 360 px</strong> · Supports <strong>JPG, PNG, WebP</strong>. Landscape thumbnails fit the playlist card perfectly without cropping.
              </div>
            </div>
          </div>

          {/* Upload Local Cover Image or Auto-Applying External Image URL */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-primary"
              style={{ height: 36, fontSize: 12.5 }}
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={14} /> {uploading ? 'Optimizing...' : 'Upload Image from Computer'}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              style={{ display: 'none' }}
              onChange={(e) => {
                handleImageUpload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div style={{ flex: 1, minWidth: 220 }}>
              <input
                className="input-field"
                style={{ fontSize: 12.5 }}
                placeholder="Or paste any image link (auto-loads instantly)"
                value={coverUrlInput}
                onChange={(e) => handleUrlChange(e.target.value)}
              />
            </div>
          </div>

          {imgStatus === 'loaded' && coverThumbnail && (
            <div style={{ fontSize: 11.5, color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
              <CheckCircle2 size={13} />
              {imgDims
                ? imgDims.w >= imgDims.h * 1.4
                  ? `Cover loaded (${imgDims.w} × ${imgDims.h} px) — Great 16:9 landscape fit!`
                  : `Cover loaded (${imgDims.w} × ${imgDims.h} px) — Tip: 1280 × 720 px (16:9) fills cards with less cropping.`
                : 'Cover image loaded and ready to save!'}
            </div>
          )}

          {/* Curated Gradient Fallback Swatches */}
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
              Studio Gradient Cover (used if no image is set)
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {COVER_ACCENTS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setAccentColor(c.id);
                    setCoverThumbnail(undefined);
                    setCoverUrlInput('');
                    setImgStatus('idle');
                    setError(null);
                  }}
                  title={c.label}
                  style={{
                    width: 34,
                    height: 24,
                    borderRadius: 6,
                    background: c.grad,
                    border: accentColor === c.id && !coverThumbnail ? '2.5px solid var(--text-bright)' : '1px solid var(--border-strong)',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Playlist Title & Description */}
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
            <span style={{ fontWeight: 700, color: 'var(--text-bright)' }}>Playlist Title</span>
            <input
              className="input-field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. SSC CGL Quantitative Aptitude"
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
            <span style={{ fontWeight: 700, color: 'var(--text-bright)' }}>Description</span>
            <textarea
              className="input-field"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short course notes or exam target..."
            />
          </label>

          {error && <div style={{ fontSize: 12, color: 'var(--danger)', fontWeight: 600 }}>{error}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
