import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ListError, playlistIn, readYouTubePlaylist } from '../lib/youtubePlaylist';

const ID = 'PLsscMaths2027abcdefgh';

describe('YouTube playlists', () => {
  it('knows which links lead to a playlist that everybody can read', () => {
    expect(playlistIn(`https://www.youtube.com/playlist?list=${ID}&si=xyz`)).toBe(ID);
    expect(playlistIn(`https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=${ID}&index=4`)).toBe(ID);
    expect(playlistIn(`https://youtu.be/dQw4w9WgXcQ?list=${ID}`)).toBe(ID);
    expect(playlistIn('https://www.youtube.com/playlist?list=UU_x5XG1OV2P6uZZ5FSM9Ttw')).toBe('UU_x5XG1OV2P6uZZ5FSM9Ttw');
    // Mixes, "watch later", liked videos, and links without a list
    for (const list of ['RDdQw4w9WgXcQ', 'WL', 'LL', 'TLGGabcdefghijkl'])
      expect(playlistIn(`https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=${list}`)).toBeNull();
    expect(playlistIn('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(playlistIn('PLsscMaths2027abcdefgh')).toBeNull();
    expect(playlistIn('https://example.com/?list=PLsscMaths2027abcdefgh')).toBeNull();
  });

  describe('reading', () => {
    let ids: string[] | null;
    let open: number;
    beforeEach(() => {
      ids = ['a', 'b', 'c', 'b'];
      open = 0;
      const place = () => ({ setAttribute() {}, append() {}, remove() {}, style: {} });
      class Player {
        constructor(_: unknown, options: { events: Record<string, (event: unknown) => void> }) {
          open += 1;
          setTimeout(() => {
            options.events.onReady({ target: this });
            if (!ids) options.events.onError({ data: 150 });
          }, 5);
        }
        getPlaylist = () => ids;
        destroy() {
          open -= 1;
        }
      }
      vi.stubGlobal('document', { createElement: place, body: { append() {} } });
      vi.stubGlobal('window', { YT: { Player }, location: { origin: 'http://localhost' } });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });
    const answers = (status: (link: string) => number) =>
      vi.stubGlobal('fetch', async (url: string) => {
        const link = new URL(url).searchParams.get('url')!;
        const code = status(link);
        if (code === 0) throw new TypeError('Failed to fetch');
        return { ok: code === 200, status: code, json: async () => ({ title: link.includes('playlist') ? ' My list ' : `Title ${link.slice(-1)}` }) };
      });
    const read = () => {
      const steps: number[] = [];
      return readYouTubePlaylist(ID, new AbortController().signal, (done) => steps.push(done)).then((list) => ({ ...list, steps }));
    };

    it('gives the name and every video once, in the order of the playlist', async () => {
      answers(() => 200);
      expect(await read()).toEqual({
        name: 'My list',
        leftOut: 0,
        videos: ['a', 'b', 'c'].map((id) => ({ youtubeId: id, title: `Title ${id}` })),
        steps: [0, 1, 2, 3],
      });
      expect(open).toBe(0);
    });

    it('leaves out what is deleted, but keeps everything when YouTube refuses all questions', async () => {
      answers((link) => (link.endsWith('b') ? 401 : 200));
      expect(await read()).toMatchObject({ leftOut: 1, videos: [{ youtubeId: 'a' }, { youtubeId: 'c' }] });
      answers(() => 403);
      expect(await read()).toMatchObject({ name: null, leftOut: 0, videos: [{ title: null }, { title: null }, { title: null }] });
      answers(() => 0);
      expect((await read()).videos).toHaveLength(3);
    });

    it('says when a playlist is private, and takes its player away again', async () => {
      ids = null;
      answers(() => 404);
      const error = await read().catch((problem) => problem);
      expect(error).toBeInstanceOf(ListError);
      expect(error.problem).toBe('private');
      expect(open).toBe(0);
    });

    it('stops at once when the window is closed', async () => {
      answers(() => 200);
      const abort = new AbortController();
      const reading = readYouTubePlaylist(ID, abort.signal, () => {});
      setTimeout(() => abort.abort(), 1);
      await expect(reading).rejects.toThrow();
      expect(open).toBe(0);
    });
  });
});
