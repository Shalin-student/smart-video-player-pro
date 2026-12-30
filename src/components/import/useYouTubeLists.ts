import { useEffect, useRef, useState } from 'react';
import { ListError, ListProblem, readYouTubePlaylist, YouTubeList } from '../../lib/youtubePlaylist';

export type ListState =
  { state: 'reading'; done: number; total: number } | { state: 'ready'; list: YouTubeList } | { state: 'failed'; problem: ListProblem };

const START: ListState = { state: 'reading', done: 0, total: 0 };
/** While a link is still being typed, nobody is asked. */
const TYPING_MS = 350;

/** Reads every YouTube playlist whose ID is given, once. */
export function useYouTubeLists(ids: string[]): { of: (id: string) => ListState; again: (id: string) => void } {
  const [states, setStates] = useState<Record<string, ListState>>({});
  const running = useRef(new Map<string, AbortController>());

  const read = (id: string) => {
    running.current.get(id)?.abort();
    const abort = new AbortController();
    running.current.set(id, abort);
    const show = (state: ListState) => !abort.signal.aborted && setStates((all) => ({ ...all, [id]: state }));
    show(START);
    readYouTubePlaylist(id, abort.signal, (done, total) => show({ state: 'reading', done, total })).then(
      (list) => show({ state: 'ready', list }),
      (error) => show({ state: 'failed', problem: error instanceof ListError ? error.problem : 'offline' })
    );
  };
  const latest = useRef(read);
  latest.current = read;

  const wanted = ids.join(' ');
  useEffect(() => {
    const timer = window.setTimeout(() => {
      for (const id of wanted.split(' ')) if (id && !running.current.has(id)) latest.current(id);
    }, TYPING_MS);
    return () => window.clearTimeout(timer);
  }, [wanted]);
  useEffect(() => {
    const all = running.current;
    return () => {
      all.forEach((abort) => abort.abort());
      all.clear();
    };
  }, []);

  return { of: (id) => states[id] ?? START, again: read };
}
