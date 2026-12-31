import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, EyeOff, Image as ImageIcon, Share2, User } from 'lucide-react';
import type { Tone } from '../../app/toasts';
import { loadBadge } from '../../game/badges';
import type { Playing } from '../../game/engine';
import { itemOf } from '../../game/items';
import { drawPoster, loadLetters, POSTER_COLORS, POSTER_SIZE, PosterFormat, toPng } from '../../game/poster';
import { rankAt } from '../../game/ranks';
import { RecapKind, recapOf } from '../../game/wrapped';
import { downloadUrl, fileNamePart } from '../../player/capture';
import '../../styles/wrapped.css';
import { Select } from '../Select';
import { SwitchRow } from '../SwitchRow';

const KINDS: [RecapKind, string][] = [
  ['week', 'This week'],
  ['month', 'This month'],
  ['year', 'This year'],
  ['playlist', 'A playlist'],
];

/** The photo as something that a canvas can draw. */
function usePhoto(source: string | undefined): HTMLImageElement | null {
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    setPhoto(null);
    if (!source) return;
    const image = new Image();
    let isWanted = true;
    image.onload = () => isWanted && setPhoto(image);
    image.src = source;
    return () => {
      isWanted = false;
    };
  }, [source]);
  return photo;
}

/** Focus Wrapped: a picture of the week, the month, the year or a playlist. It is made here, nothing is uploaded. */
export const CardsTab: React.FC<{ state: Playing; onNotify: (text: string, tone?: Tone) => void }> = ({ state, onNotify }) => {
  const { playlists, dailyStats, activePlaylistId, settings, game } = state;
  const { profile } = settings;
  const studied = useMemo(
    () => playlists.filter((playlist) => Object.values(dailyStats).some((day) => (day.byPlaylist?.[playlist.id]?.seconds ?? 0) >= 300)),
    [playlists, dailyStats]
  );
  const [kind, setKind] = useState<RecapKind>('week');
  const [format, setFormat] = useState<PosterFormat>('story');
  const [playlistId, setPlaylistId] = useState(activePlaylistId);
  const [isPrivate, setPrivate] = useState(false);
  const [showsName, setShowsName] = useState(true);
  const chosen = studied.find((playlist) => playlist.id === playlistId) ?? studied[0];
  const recap = useMemo(() => recapOf(state, kind, chosen?.id ?? null), [state, kind, chosen?.id]);
  const photo = usePhoto(profile.avatarDataUrl);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [isReady, setReady] = useState(false);
  useEffect(() => void loadLetters().then(() => setReady(true)), []);
  const [badge, setBadge] = useState<HTMLImageElement | null>(null);
  const rankId = recap && rankAt(recap.rating).id;
  useEffect(() => {
    let isWanted = true;
    if (rankId) void loadBadge(rankId).then((picture) => isWanted && setBadge(picture));
    return () => {
      isWanted = false;
    };
  }, [rankId]);

  const colors = itemOf(game.wears.palette)?.colors ?? POSTER_COLORS;
  const title = itemOf(game.wears.title)?.name;
  const name = profile.displayName;
  useEffect(() => {
    if (!isReady || !recap || !canvas.current) return;
    drawPoster(canvas.current, recap, { badge, format, name: showsName ? name : null, title, photo, colors, isPrivate });
  }, [isReady, recap, badge, format, showsName, name, title, photo, colors, isPrivate]);

  const fileName = `Study card ${fileNamePart(kind === 'playlist' && !isPrivate ? (chosen?.name ?? kind) : kind)} ${game.day}.png`;
  const makeFile = async () => {
    const blob = canvas.current && (await toPng(canvas.current));
    return blob && new File([blob], fileName, { type: 'image/png' });
  };
  const save = async () => {
    const file = await makeFile();
    if (!file) return;
    const url = URL.createObjectURL(file);
    downloadUrl(url, fileName);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    onNotify('Your card is saved as a picture.', 'success');
  };
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([], 'a.png', { type: 'image/png' })] });
  const share = async () => {
    const file = await makeFile();
    if (file) await navigator.share({ files: [file] }).catch(() => {});
  };

  const { width, height } = POSTER_SIZE[format];
  return (
    <div className="wrapped">
      <section className="card card-pad wrapped-choose">
        <h2 className="card-title">
          <ImageIcon size={20} /> Focus Wrapped
        </h2>
        <p className="rank-about">A picture of what you did, for your status or for friends. It is made on your device.</p>
        <div className="segment is-full" role="group" aria-label="What is on the card">
          {KINDS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>
              {label}
            </button>
          ))}
        </div>
        {kind === 'playlist' && studied.length > 0 && (
          <Select
            label="Playlist"
            value={chosen?.id ?? ''}
            onChange={setPlaylistId}
            options={studied.map((playlist) => ({ value: playlist.id, label: playlist.name }))}
          />
        )}
        <div className="segment is-full" role="group" aria-label="Size">
          {(Object.keys(POSTER_SIZE) as PosterFormat[]).map((id) => (
            <button key={id} type="button" aria-pressed={format === id} onClick={() => setFormat(id)}>
              {POSTER_SIZE[id].about}
            </button>
          ))}
        </div>
        <div>
          <SwitchRow
            testId="cards-private"
            on={isPrivate}
            onChange={setPrivate}
            label={
              <>
                <EyeOff size={16} /> Hide playlist names
              </>
            }
          />
          <SwitchRow
            on={showsName}
            onChange={setShowsName}
            label={
              <>
                <User size={16} /> Show my name and photo
              </>
            }
          />
        </div>
        <div className="friend-buttons">
          <button type="button" className="btn is-yellow" disabled={!recap} onClick={() => void save()}>
            <Download size={16} /> Save picture
          </button>
          {canShare && (
            <button type="button" className="btn" disabled={!recap} onClick={() => void share()}>
              <Share2 size={16} /> Share
            </button>
          )}
        </div>
      </section>
      {recap ? (
        <canvas
          ref={canvas}
          width={width}
          height={height}
          className={`wrapped-picture is-${format}`}
          role="img"
          aria-label={`${recap.heading.join(' ')}, ${recap.when}: ${recap.minutes} minutes, rating ${recap.rating}`}
          data-testid="poster"
        />
      ) : (
        <div className="card empty">
          <strong>Nothing to show yet</strong>
          <p>Study at least five minutes, then your card is ready.</p>
        </div>
      )}
    </div>
  );
};
