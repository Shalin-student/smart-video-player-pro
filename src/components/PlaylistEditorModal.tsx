import React, { useRef, useState } from 'react';
import { Check, Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import '../styles/windows.css';
import { Playlist } from '../types/player';
import { compressImageFileToDataUrl, normalizeExternalMediaUrl } from '../utils/format';
import { Window } from './Window';

interface PlaylistEditorModalProps {
  playlist: Playlist;
  onSave: (
    playlistId: string,
    patch: Pick<Playlist, 'name' | 'description' | 'coverThumbnail' | 'accentColor'> &
      Partial<Pick<Playlist, 'skipIntroSeconds' | 'skipOutroSeconds'>>
  ) => void;
  onClose: () => void;
}

const COLORS = ['#4452ff', '#8b68cc', '#34a89a', '#ea6a2c', '#e11d48', '#0284c7'];

export const PlaylistEditorModal: React.FC<PlaylistEditorModalProps> = ({ playlist, onSave, onClose }) => {
  const [name, setName] = useState(playlist.name);
  const [about, setAbout] = useState(playlist.description);
  const [cover, setCover] = useState(playlist.coverThumbnail);
  const [link, setLink] = useState(cover && !cover.startsWith('data:') ? cover : '');
  const [color, setColor] = useState(playlist.accentColor || COLORS[0]);
  const [intro, setIntro] = useState(String(playlist.skipIntroSeconds ?? 0));
  const [outro, setOutro] = useState(String(playlist.skipOutroSeconds ?? 0));
  const [broken, setBroken] = useState(false);
  const file = useRef<HTMLInputElement | null>(null);
  const seconds = (text: string) => Math.max(0, Math.min(600, Math.round(Number(text) || 0)));

  const useFile = async (picked: File | undefined) => {
    const image = picked?.type.startsWith('image/') ? await compressImageFileToDataUrl(picked, 720, 0.84) : null;
    setBroken(Boolean(picked) && !image);
    if (!image) return;
    setCover(image);
    setLink('');
  };

  return (
    <Window
      title="Edit playlist"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="playlist-form" className="btn is-yellow">
            <Check size={16} /> Save
          </button>
        </>
      }
    >
      <form
        id="playlist-form"
        className="import"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(playlist.id, {
            name: name.trim() || playlist.name,
            description: about.trim(),
            coverThumbnail: broken ? undefined : cover,
            accentColor: color,
            skipIntroSeconds: seconds(intro),
            skipOutroSeconds: seconds(outro),
          });
          onClose();
        }}
      >
        <label className="field-label">
          Name
          <input className="field" value={name} data-autofocus onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field-label">
          Description (optional)
          <input className="field" value={about} onChange={(event) => setAbout(event.target.value)} />
        </label>

        <div className="field-label">
          Cover
          <div
            className="cover-edit"
            style={{ '--cover': color } as React.CSSProperties}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              void useFile(event.dataTransfer.files[0]);
            }}
          >
            {cover ? (
              <img src={cover} alt="" referrerPolicy="no-referrer" onLoad={() => setBroken(false)} onError={() => setBroken(true)} />
            ) : (
              <ImageIcon size={34} />
            )}
          </div>
          {broken && (
            <p className="problem" role="alert">
              This picture could not be opened.
            </p>
          )}
          <div className="import-buttons">
            <button type="button" className="btn is-small is-yellow" onClick={() => file.current?.click()}>
              <Upload size={15} /> Choose picture
            </button>
            {cover && (
              <button
                type="button"
                className="btn is-small"
                onClick={() => {
                  setCover(undefined);
                  setLink('');
                  setBroken(false);
                }}
              >
                <Trash2 size={15} /> Remove
              </button>
            )}
            <span className="colors" role="group" aria-label="Colour">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Colour ${c}`}
                  aria-pressed={color === c}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                />
              ))}
            </span>
          </div>
          <input
            className="field"
            value={link}
            placeholder="or paste a link to a picture"
            aria-label="Link to a picture"
            onChange={(event) => {
              setLink(event.target.value);
              const image = normalizeExternalMediaUrl(event.target.value.trim(), 'image');
              if (image) setCover(image.url);
            }}
          />
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              void useFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>

        <div className="import-two">
          <label className="field-label">
            Skip at the start (seconds)
            <input
              className="field"
              type="number"
              inputMode="numeric"
              min={0}
              max={600}
              value={intro}
              onChange={(event) => setIntro(event.target.value)}
            />
          </label>
          <label className="field-label">
            Skip at the end (seconds)
            <input
              className="field"
              type="number"
              inputMode="numeric"
              min={0}
              max={600}
              value={outro}
              onChange={(event) => setOutro(event.target.value)}
            />
          </label>
        </div>
      </form>
    </Window>
  );
};
