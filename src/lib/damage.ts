import { HERE, isApp } from '../phone/bridge';
import { formatTime } from '../utils/format';

/** Why a lecture does not play, in words for a student. */
export interface PlayError {
  title: string;
  text: string;
}

export const cannotPlay = (text: string): PlayError => ({ title: 'This video cannot play here', text });

const convert = (how: string) =>
  isApp
    ? 'Look for this lecture as an MP4 file, or convert it once on a computer.'
    : `Convert it once with: ffmpeg -i lecture.mkv ${how} lecture.mp4`;

const UNKNOWN_FORMAT = cannotPlay(
  `This ${HERE} cannot play this video format (often MKV with HEVC or AC-3 sound). ${convert('-c:v libx264 -c:a aac')}`
);

/** A browser plays what it knows of a file and says nothing about the rest. */
export const MISSING: Record<'sound' | 'picture', PlayError & { button: string }> = {
  sound: {
    title: `No sound in this ${HERE}`,
    text: `The sound of this file has a format that ${isApp ? 'this app does' : 'browsers do'} not know, often AC-3 or DTS. ${convert('-c:v copy -c:a aac')}`,
    button: 'Play without sound',
  },
  picture: {
    title: `No picture in this ${HERE}`,
    text: `The picture of this file has a format that this ${HERE} does not know, often HEVC.${isApp ? '' : ' Another browser may know it.'} ${convert('-c:v libx264 -c:a aac')}`,
    button: 'Play only the sound',
  },
};

const GET_IT_AGAIN = 'Get the lecture again and put it in the same folder. Your place and your notes stay.';

const text = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
const isMp4 = (head: Uint8Array) => /^(ftyp|moov|mdat|free|skip|wide|pnot)$/.test(text(head, 4, 8));

/** Every kind of video begins with bytes of its own. */
function isVideo(head: Uint8Array): boolean {
  if (isMp4(head) || /^(OggS|RIFF|FLV)/.test(text(head, 0, 4))) return true;
  const [a, b, c] = head;
  const isMatroska = a === 0x1a && b === 0x45;
  const isWindowsMedia = a === 0x30 && b === 0x26;
  const isMpeg = (a === 0 && b === 0 && c === 1) || a === 0x47;
  return isMatroska || isWindowsMedia || isMpeg;
}

/** An MP4 is a row of boxes, and every box says how long it is. `moov` is the one without which nobody can read the others. */
async function isCutOff(file: Blob): Promise<boolean> {
  let at = 0;
  let hasIndex = false;
  for (let i = 0; i < 50 && at + 8 <= file.size; i++) {
    const box = new DataView(await file.slice(at, at + 16).arrayBuffer());
    if (text(new Uint8Array(box.buffer), 4, 8) === 'moov') hasIndex = true;
    let length = box.getUint32(0);
    if (length === 1 && box.byteLength === 16) length = Number(box.getBigUint64(8));
    if (length === 0) return !hasIndex; // this box goes on to the end of the file
    if (length < 8) return true;
    at += length;
  }
  return at > file.size || !hasIndex;
}

/** The end of a download is missing, so there is nothing to go on with. */
export async function hasNoEnd(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  return isMp4(head) && isCutOff(file);
}

/** Looks into a file that the browser cannot play, or not from this second on. */
export async function whyItFails(file: Blob | null, second: number | null): Promise<PlayError> {
  if (file) {
    if (file.size === 0) return { title: 'This file is empty', text: `Its download never finished. ${GET_IT_AGAIN}` };
    if (await hasNoEnd(file)) return { title: 'The end of this file is missing', text: `Its download stopped too early. ${GET_IT_AGAIN}` };
    if (!isVideo(new Uint8Array(await file.slice(0, 16).arrayBuffer())))
      return { title: 'There is no video in this file', text: `Something else was saved under its name, for example a web page. ${GET_IT_AGAIN}` };
  }
  if (second !== null) return { title: 'This file is damaged', text: `Nothing can be played after ${formatTime(second)}. ${GET_IT_AGAIN}` };
  return UNKNOWN_FORMAT;
}
