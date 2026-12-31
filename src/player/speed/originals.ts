/**
 * Browser extensions for video speed replace the browser's own functions in every page. Then the page asks
 * for 2x, reads back 2x, and the video still runs at 1x. This file finds the functions as the browser made them.
 */

type Rate = (this: HTMLMediaElement) => number;
type SetRate = (this: HTMLMediaElement, rate: number) => void;
type Simple = (this: HTMLMediaElement) => void;

interface Functions {
  rate: Rate;
  setRate: SetRate;
  setDefaultRate: SetRate;
  play: (this: HTMLMediaElement) => Promise<void> | undefined;
  pause: Simple;
  load: Simple;
  attachShadow: (this: Element, init: ShadowRootInit) => ShadowRoot;
}

type Realm = Pick<typeof globalThis, 'HTMLMediaElement' | 'Element'>;

function functionsOf(realm: Realm): Functions {
  const media = realm.HTMLMediaElement.prototype;
  const property = (name: string) => Object.getOwnPropertyDescriptor(media, name)!;
  return {
    rate: property('playbackRate').get!,
    setRate: property('playbackRate').set!,
    setDefaultRate: property('defaultPlaybackRate').set!,
    play: media.play,
    pause: media.pause,
    load: media.load,
    attachShadow: realm.Element.prototype.attachShadow,
  };
}

/** Code that was written by somebody shows its text here. Code of the browser does not. */
const isOriginal = (run: unknown) => /\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(run));

/** An empty frame has its own fresh functions. It is gone again before an extension can use it. */
function functionsOfNewFrame(): Functions | null {
  const frame = document.createElement('iframe');
  frame.style.display = 'none';
  document.documentElement.append(frame);
  try {
    return frame.contentWindow && functionsOf(frame.contentWindow as Window & typeof globalThis);
  } catch {
    return null;
  } finally {
    frame.remove();
  }
}

let known: Functions | null = null;
let fromFrame = false;

function functions(): Functions {
  if (!known) {
    known = functionsOf(window);
    if (!Object.values(known).every(isOriginal)) takeFresh();
  }
  return known;
}

function takeFresh(): void {
  const fresh = functionsOfNewFrame();
  if (!fresh) return;
  known = fresh;
  fromFrame = true;
}

/** The video does not run at the speed that was set, although all functions look original: use new ones from now on. */
export function distrustThisPage(): void {
  takeFresh();
}

export const originals = {
  rate: (el: HTMLMediaElement): number => functions().rate.call(el),
  setRate: (el: HTMLMediaElement, rate: number): void => {
    // The browser goes back to the default speed whenever it loads a new file
    functions().setDefaultRate.call(el, rate);
    functions().setRate.call(el, rate);
  },
  play: async (el: HTMLMediaElement): Promise<void> => {
    const answer = functions().play.call(el);
    if (!fromFrame) return answer;
    // The frame is gone, so its answer may never come. A video that is not allowed to start stays paused.
    void answer?.catch(() => {});
    if (el.paused) throw new Error('The browser did not start the video.');
  },
  pause: (el: HTMLMediaElement): void => functions().pause.call(el),
  load: (el: HTMLMediaElement): void => functions().load.call(el),
};

/** A closed box inside `host`. Other scripts neither find what is in it nor hear its events. */
export function closedBox(host: Element): ShadowRoot {
  return functions().attachShadow.call(host, { mode: 'closed' });
}
