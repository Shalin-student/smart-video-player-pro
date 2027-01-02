import { getPlayableFile } from '../lib/mediaVault';
import { forWorker } from '../phone/files';
import { createWorker } from './adaptive/createWorker';

/** Has this lecture a sound that nobody here can decode? Only asked when nothing came out of it. */
export async function hasUnknownSound(videoId: string): Promise<boolean> {
  const file = await getPlayableFile(videoId);
  if (!file) return false;
  const worker = createWorker();
  try {
    return await new Promise((resolve) => {
      worker.onerror = () => resolve(false);
      worker.onmessage = ({ data }) => {
        if (data.type === 'sound') resolve(data.isUnknown);
      };
      worker.postMessage({ type: 'sound', file: forWorker(file) });
    });
  } finally {
    worker.terminate();
  }
}
