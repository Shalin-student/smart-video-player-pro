const LIGHT = 'film/smart-video-player-pro.mp4';

/** The film that explains every button. Its page is made in `site/`, and the guide in the app shows it too. */
export const FILM = {
  page: 'film/',
  file: LIGHT,
  /** A browser takes the first one that it can play: full HD on large screens, a lighter one on phones and where nobody knows AV1. */
  sources: [
    { src: 'film/smart-video-player-pro-1080p.mp4', type: 'video/mp4; codecs="av01.0.08M.08, mp4a.40.2"', media: '(min-width: 1000px)' },
    { src: LIGHT, type: 'video/mp4' },
  ],
  picture: 'film',
  seconds: 304,
  day: '2026-12-31',
};

/** A browser can say that it knows AV1 and then fail at it, like Safari on some Macs. Then the light film goes on at the same second. */
export function playLight(film: HTMLVideoElement, light: string): void {
  if (film.currentSrc === new URL(light, window.location.href).href) return;
  const { currentTime } = film;
  film.src = light;
  film.currentTime = currentTime;
  void film.play().catch(() => {});
}
