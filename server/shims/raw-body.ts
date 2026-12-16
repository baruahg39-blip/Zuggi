import { Buffer } from 'node:buffer';

export interface RawBodyOptions {
  length?: number | string | null;
  limit?: number | string | null;
  encoding?: string | boolean | null;
}

type RawBodyCallback = (err: Error | null, result?: Buffer | string) => void;

interface HttpBodyError extends Error {
  status: number;
  statusCode: number;
  type: string;
  limit?: number;
  length?: number;
  expected?: number;
  received?: number;
}

function createHttpError(
  status: number,
  type: string,
  message: string,
  props?: Partial<HttpBodyError>,
): HttpBodyError {
  const err = new Error(message) as HttpBodyError;
  err.status = status;
  err.statusCode = status;
  err.type = type;
  if (props) {
    Object.assign(err, props);
  }
  return err;
}

function parseByteLimit(limit: number | string | null | undefined): number | null {
  if (limit === null || limit === undefined) return null;
  if (typeof limit === 'number') {
    return Number.isFinite(limit) && limit >= 0 ? limit : null;
  }
  const match = String(limit)
    .trim()
    .toLowerCase()
    .match(/^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb|tb)?$/);
  if (!match) return null;
  const value = Number(match[1]);
  const unit = match[2] || 'b';
  const multipliers: Record<string, number> = {
    b: 1,
    kb: 1024,
    mb: 1024 * 1024,
    gb: 1024 * 1024 * 1024,
    tb: 1024 * 1024 * 1024 * 1024,
  };
  return Math.floor(value * (multipliers[unit] || 1));
}

function toBuffer(value: unknown): Buffer {
  if (Buffer.isBuffer(value)) return value;
  if (typeof value === 'string') return Buffer.from(value, 'utf8');
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  if (typeof value === 'object' && value !== null) {
    return Buffer.from(JSON.stringify(value), 'utf8');
  }
  return Buffer.from(String(value ?? ''), 'utf8');
}

function normalizeOptions(
  options?: RawBodyOptions | string | boolean | null,
): { limit: number | null; length: number | null; encoding: string | null } {
  if (options === true) {
    return { limit: null, length: null, encoding: 'utf8' };
  }
  if (typeof options === 'string') {
    return { limit: null, length: null, encoding: options };
  }
  if (!options || typeof options !== 'object') {
    return { limit: null, length: null, encoding: null };
  }
  const encoding =
    options.encoding === true
      ? 'utf8'
      : typeof options.encoding === 'string' && options.encoding.trim()
        ? options.encoding.trim()
        : null;
  const parsedLength =
    options.length !== null && options.length !== undefined && options.length !== ''
      ? Number(options.length)
      : null;

  return {
    limit: parseByteLimit(options.limit),
    length: parsedLength !== null && Number.isFinite(parsedLength) ? parsedLength : null,
    encoding,
  };
}

function formatBuffer(buf: Buffer, encoding: string | null): Buffer | string {
  if (!encoding) return buf;
  return buf.toString('utf8');
}

function readRawBodyPromise(
  stream: any,
  options?: RawBodyOptions | string | boolean | null,
): Promise<Buffer | string> {
  const { limit, length, encoding } = normalizeOptions(options);

  // Fast path: already pre-buffered or pre-parsed (e.g. by Cloudflare worker.ts)
  if (stream && (stream.rawBody !== undefined || stream.body !== undefined)) {
    const preBuffered = stream.rawBody !== undefined ? stream.rawBody : stream.body;
    const buf = toBuffer(preBuffered);
    if (limit !== null && buf.byteLength > limit) {
      return Promise.reject(
        createHttpError(413, 'entity.too.large', 'request entity too large', {
          limit,
          length: buf.byteLength,
          received: buf.byteLength,
        }),
      );
    }
    return Promise.resolve(formatBuffer(buf, encoding));
  }

  if (length !== null && limit !== null && length > limit) {
    return Promise.reject(
      createHttpError(413, 'entity.too.large', 'request entity too large', {
        limit,
        length,
        expected: length,
      }),
    );
  }

  if (!stream || typeof stream.on !== 'function') {
    return Promise.resolve(formatBuffer(Buffer.alloc(0), encoding));
  }

  return new Promise<Buffer | string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let received = 0;
    let settled = false;

    const cleanup = () => {
      if (typeof stream.removeListener === 'function') {
        stream.removeListener('data', onData);
        stream.removeListener('end', onEnd);
        stream.removeListener('error', onError);
        stream.removeListener('aborted', onAborted);
        stream.removeListener('close', onClose);
      }
    };

    const done = (err: Error | null, result?: Buffer | string) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) {
        reject(err);
      } else {
        resolve(result as Buffer | string);
      }
    };

    const onData = (chunk: unknown) => {
      if (settled) return;
      const buf = toBuffer(chunk);
      received += buf.byteLength;
      if (limit !== null && received > limit) {
        done(
          createHttpError(413, 'entity.too.large', 'request entity too large', {
            limit,
            received,
            length: received,
          }),
        );
        return;
      }
      chunks.push(buf);
    };

    const onEnd = () => {
      if (settled) return;
      if (length !== null && received !== length) {
        done(
          createHttpError(
            400,
            'request.size.invalid',
            'request size did not match content length',
            { expected: length, length, received },
          ),
        );
        return;
      }
      const combined = chunks.length > 0 ? Buffer.concat(chunks, received) : Buffer.alloc(0);
      done(null, formatBuffer(combined, encoding));
    };

    const onError = (err: Error) => {
      done(err);
    };

    const onAborted = () => {
      done(
        createHttpError(400, 'request.aborted', 'request aborted', {
          expected: length ?? undefined,
          received,
        }),
      );
    };

    const onClose = () => {
      if (!settled && stream.readableEnded) {
        onEnd();
      }
    };

    stream.on('data', onData);
    stream.on('end', onEnd);
    stream.on('error', onError);
    stream.on('aborted', onAborted);
    stream.on('close', onClose);

    // If the stream already ended before listeners were attached, resolve cleanly
    if (stream.readableEnded && received === 0) {
      onEnd();
    }
  });
}

export function getRawBody(
  stream: any,
  optionsOrCallback?: RawBodyOptions | string | boolean | RawBodyCallback | null,
  maybeCallback?: RawBodyCallback,
): Promise<Buffer | string> | void {
  let options: RawBodyOptions | string | boolean | null | undefined;
  let callback: RawBodyCallback | undefined;

  if (typeof optionsOrCallback === 'function') {
    callback = optionsOrCallback;
    options = undefined;
  } else {
    options = optionsOrCallback;
    callback = maybeCallback;
  }

  const promise = readRawBodyPromise(stream, options);

  if (typeof callback === 'function') {
    promise.then(
      (result) => callback!(null, result),
      (err) => callback!(err),
    );
    return;
  }

  return promise;
}

export default getRawBody;
