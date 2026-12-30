/**
 * YouTube hides its picture from other apps. What is on the screen can still be seen, when the student allows it once:
 * the browser asks "Share this tab?". Only single pictures are taken, and they stay on this computer.
 */
let screen: { video: HTMLVideoElement; track: MediaStreamTrack } | null = null;

export const canShareScreen = () =>
  typeof navigator.mediaDevices?.getDisplayMedia === 'function' && !window.matchMedia('(hover: none) and (pointer: coarse)').matches;

export const isScreenShared = () => screen !== null;

export function stopScreen(): void {
  screen?.track.stop();
  screen = null;
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** A sign on this tab. The stream shows it too, so the app knows that it sees itself and not another window. */
const MARK = 'smart-video-player-pro';
interface Marks {
  setCaptureHandleConfig?: (config: { handle: string; permittedOrigins: string[] }) => void;
}
interface MarkedTrack {
  getCaptureHandle?: () => { handle?: string } | null;
}

const isShaped = (video: HTMLVideoElement) => Math.abs(video.videoWidth / video.videoHeight - window.innerWidth / window.innerHeight) < 0.03;

/**
 * At the start the browser puts a bar over the page ("This tab is shared"). The page gets lower, and its pictures follow
 * a moment later. Before that, everything would be cut out at the wrong place.
 */
async function hasShapeOfPage(video: HTMLVideoElement, ms: number): Promise<boolean> {
  for (const end = performance.now() + ms; performance.now() < end; await pause(80)) if (isShaped(video)) return true;
  return isShaped(video);
}

/** Asks for this tab. Returns false when the student says no, or chooses something else. */
export async function shareScreen(): Promise<boolean> {
  if (screen) return true;
  const wish = {
    video: { displaySurface: 'browser', cursor: 'never', frameRate: 10 },
    audio: false,
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    monitorTypeSurfaces: 'exclude',
  };
  let stream: MediaStream;
  try {
    (navigator.mediaDevices as Marks).setCaptureHandleConfig?.({ handle: MARK, permittedOrigins: [window.location.origin] });
    stream = await navigator.mediaDevices.getDisplayMedia(wish as DisplayMediaStreamOptions);
  } catch {
    return false;
  }
  const [track] = stream.getVideoTracks();
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await Promise.race([video.play().catch(() => {}), pause(4000)]);
  const { getCaptureHandle } = track as MarkedTrack;
  const isThisTab = getCaptureHandle ? getCaptureHandle.call(track)?.handle === MARK : await hasShapeOfPage(video, 2500);
  if (!isThisTab || video.videoWidth === 0) {
    track.stop();
    return false;
  }
  screen = { video, track };
  track.addEventListener('ended', () => (screen = null));
  return true;
}

/** The next picture that shows the page as it is now. A page that does not change sends no new pictures. */
async function nextPicture(video: HTMLVideoElement): Promise<void> {
  const frame = () => Promise.race([new Promise<void>((done) => video.requestVideoFrameCallback(() => done())), pause(260)]);
  await pause(90);
  await frame();
  await frame();
}

/** What this part of the page shows, without the buttons of the player. */
export async function grabScreen(part: HTMLElement): Promise<HTMLCanvasElement | null> {
  if (!screen) return null;
  const { video } = screen;
  const { dataset } = document.documentElement;
  dataset.photographed = '';
  try {
    await nextPicture(video);
    await hasShapeOfPage(video, 2500);
    const box = part.getBoundingClientRect();
    // When the shape is still another one, the browser has put black bars on two sides
    const scale = Math.min(video.videoWidth / window.innerWidth, video.videoHeight / window.innerHeight);
    if (!(scale > 0) || box.width < 40) return null;
    const left = (video.videoWidth - window.innerWidth * scale) / 2 + box.left * scale;
    const top = (video.videoHeight - window.innerHeight * scale) / 2 + box.top * scale;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(box.width * scale);
    canvas.height = Math.round(box.height * scale);
    const context = canvas.getContext('2d', { alpha: false })!;
    context.drawImage(video, left, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    delete dataset.photographed;
  }
}
