import { Readable, Writable } from 'node:stream';

const MAX_MESSAGE_BYTES = 16 * 1024 * 1024; // 16 MB safety cap

/**
 * Reads a single Chrome/Firefox Native Messaging frame from a readable stream.
 * Format: 4-byte little-endian uint32 length prefix followed by UTF-8 JSON.
 */
export function readNativeMessage<T = unknown>(stream: Readable): Promise<T | null> {
  return new Promise((resolve, reject) => {
    let buffer = Buffer.alloc(0);
    let expectedLength: number | null = null;

    const cleanup = () => {
      stream.off('data', onData);
      stream.off('end', onEnd);
      stream.off('error', onError);
    };

    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };

    const onEnd = () => {
      cleanup();
      if (buffer.length === 0) {
        resolve(null);
      } else {
        reject(new Error('Unexpected EOF while reading native message'));
      }
    };

    const onData = (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);

      if (expectedLength === null && buffer.length >= 4) {
        expectedLength = buffer.readUInt32LE(0);
        if (expectedLength === 0 || expectedLength > MAX_MESSAGE_BYTES) {
          cleanup();
          reject(new Error(`Invalid native message length: ${expectedLength}`));
          return;
        }
      }

      if (expectedLength !== null && buffer.length >= 4 + expectedLength) {
        const payload = buffer.subarray(4, 4 + expectedLength).toString('utf8');
        cleanup();
        try {
          resolve(JSON.parse(payload) as T);
        } catch (err) {
          reject(new Error(`Invalid JSON in native message: ${(err as Error).message}`));
        }
      }
    };

    stream.on('data', onData);
    stream.on('end', onEnd);
    stream.on('error', onError);
  });
}

/**
 * Writes a single Chrome/Firefox Native Messaging frame to a writable stream.
 */
export function writeNativeMessage(stream: Writable, message: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const json = JSON.stringify(message);
    const payload = Buffer.from(json, 'utf8');
    const header = Buffer.allocUnsafe(4);
    header.writeUInt32LE(payload.length, 0);

    const frame = Buffer.concat([header, payload]);
    stream.write(frame, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}
