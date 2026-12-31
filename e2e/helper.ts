import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';

/** One frame of a WebSocket, from the server to the browser. */
function frame(content: Buffer): Buffer {
  const { length } = content;
  if (length < 126) return Buffer.concat([Buffer.from([0x82, length]), content]);
  if (length < 65_536) return Buffer.concat([Buffer.from([0x82, 126, length >> 8, length & 255]), content]);
  const head = Buffer.alloc(10);
  head.set([0x82, 127]);
  head.writeUInt32BE(length, 6);
  return Buffer.concat([head, content]);
}

/** Takes whole frames from the beginning of what has arrived. */
function readFrames(bytes: Buffer): { contents: Buffer[]; rest: Buffer; isClosed: boolean } {
  const contents: Buffer[] = [];
  let rest = bytes;
  while (rest.length >= 6) {
    const kind = rest[0] & 15;
    let size = rest[1] & 127;
    let at = 2;
    if (size === 126) [size, at] = [rest.readUInt16BE(2), 4];
    else if (size === 127) [size, at] = [rest.readUInt32BE(6), 10];
    if (rest.length < at + 4 + size) break;
    const mask = rest.subarray(at, at + 4);
    const content = Buffer.from(rest.subarray(at + 4, at + 4 + size).map((byte, i) => byte ^ mask[i % 4]));
    rest = rest.subarray(at + 4 + size);
    if (kind === 8) return { contents, rest, isClosed: true };
    contents.push(content);
  }
  return { contents, rest, isClosed: false };
}

export interface TestHelper {
  url: string;
  /** Every message that came through it, as text. Nothing of what friends say may be readable in there. */
  seen: string[];
  /** From now on nobody can reach it. */
  close: () => void;
}

/** The smallest helper that speaks MQTT over a WebSocket: enough for friends who look for each other. */
export async function startHelper(): Promise<TestHelper> {
  const topics = new Map<Duplex, string>();
  const seen: string[] = [];
  const server = createServer();
  server.on('upgrade', (request, socket) => {
    const key = createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\nSec-WebSocket-Protocol: mqtt\r\n\r\n`
    );
    let bytes = Buffer.alloc(0);
    socket.on('error', () => socket.destroy());
    socket.on('close', () => topics.delete(socket));
    socket.on('data', (data) => {
      const { contents, rest, isClosed } = readFrames(Buffer.concat([bytes, data]));
      bytes = Buffer.from(rest);
      for (const packet of contents) {
        const kind = packet[0] >> 4;
        let at = 1;
        while (packet[at] & 128) at++;
        const body = packet.subarray(at + 1);
        if (kind === 1) socket.write(frame(Buffer.from([0x20, 2, 0, 0])));
        if (kind === 8) {
          topics.set(socket, body.subarray(4, 4 + body.readUInt16BE(2)).toString());
          socket.write(frame(Buffer.from([0x90, 3, body[0], body[1], 0])));
        }
        if (kind === 12) socket.write(frame(Buffer.from([0xd0, 0])));
        if (kind === 3) {
          const topic = body.subarray(2, 2 + body.readUInt16BE(0)).toString();
          seen.push(body.toString('latin1'));
          for (const [other, wanted] of topics) if (wanted === topic) other.write(frame(packet));
        }
      }
      if (isClosed) socket.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    seen,
    close: () => {
      topics.forEach((_, socket) => socket.destroy());
      server.close();
    },
  };
}
