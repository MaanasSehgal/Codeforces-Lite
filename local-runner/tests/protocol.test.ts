import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { readNativeMessage, writeNativeMessage } from '../src/protocol.js';

describe('Native Messaging protocol framing', () => {
  it('encodes and decodes a JSON message round-trip', async () => {
    const stream = new PassThrough();
    const msg = { action: 'run', language: 'cpp', inputs: ['1 2\n'] };

    await writeNativeMessage(stream, msg);
    const decoded = await readNativeMessage<typeof msg>(stream);
    expect(decoded).toEqual(msg);
  });

  it('handles fragmented/chunked reads across the 4-byte header and payload', async () => {
    const stream = new PassThrough();
    const payload = Buffer.from(JSON.stringify({ hello: 'world', n: 42 }), 'utf8');
    const header = Buffer.allocUnsafe(4);
    header.writeUInt32LE(payload.length, 0);
    const full = Buffer.concat([header, payload]);

    const promise = readNativeMessage<{ hello: string; n: number }>(stream);
    // Feed 2 bytes at a time to simulate partial pipe reads
    for (let i = 0; i < full.length; i += 2) {
      stream.write(full.subarray(i, i + 2));
    }
    const decoded = await promise;
    expect(decoded).toEqual({ hello: 'world', n: 42 });
  });

  it('returns null on clean EOF with empty stream', async () => {
    const stream = new PassThrough();
    stream.end();
    const decoded = await readNativeMessage(stream);
    expect(decoded).toBeNull();
  });

  it('rejects zero-length frames', async () => {
    const stream = new PassThrough();
    const header = Buffer.alloc(4, 0);
    const promise = readNativeMessage(stream);
    stream.write(header);
    await expect(promise).rejects.toThrow('Invalid native message length');
  });
});
