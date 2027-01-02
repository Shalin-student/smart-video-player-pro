import { WEBSITE } from '../app/routes';

/** What the website says about the newest version of the app (public/android.json). */
export interface Newest {
  code: number;
  version: string;
  address: string;
}
interface Kept {
  /** When the website was asked last. */
  asked: number;
  newest: Newest | null;
  /** The student has closed the message about this version. */
  closed: number;
}
const KEPT = 'svpp-newer';
const NOTHING: Kept = { asked: 0, newest: null, closed: 0 };
const DAY = 24 * 60 * 60 * 1000;

function read(): Kept {
  try {
    return { ...NOTHING, ...(JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Partial<Kept>) };
  } catch {
    return NOTHING;
  }
}
function keep(change: Partial<Kept>): Kept {
  const kept = { ...read(), ...change };
  try {
    localStorage.setItem(KEPT, JSON.stringify(kept));
  } catch {
    // Then it asks once more
  }
  return kept;
}

const isNewest = (found: unknown): found is Newest => {
  const { code, version, address } = (found ?? {}) as Partial<Newest>;
  return typeof code === 'number' && typeof version === 'string' && typeof address === 'string' && address.startsWith('https://');
};

/** Once a day: is there a newer version than this one? Without internet, what was known last counts. */
export async function newerThan(own: number): Promise<Newest | null> {
  let kept = read();
  if (Date.now() - kept.asked > DAY || kept.asked > Date.now()) {
    try {
      const answer = await fetch(`${WEBSITE}android.json`, { cache: 'no-store' });
      const newest: unknown = answer.ok ? await answer.json() : null;
      if (isNewest(newest)) kept = keep({ asked: Date.now(), newest });
    } catch {
      // No internet
    }
  }
  return kept.newest && kept.newest.code > own && kept.newest.code > kept.closed ? kept.newest : null;
}

export const closeNewer = ({ code }: Newest) => void keep({ closed: code });
