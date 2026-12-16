import { Buffer } from 'node:buffer';

/**
 * Lightweight Cloudflare Workers-compatible shim for `iconv-lite`.
 * Avoids Node stream extension internals (`require_streams`) that fail when
 * bundled for Cloudflare Workers while preserving the UTF-8 API used by
 * `body-parser` / `express`.
 */
export function encodingExists(_encoding?: string): boolean {
  return true;
}

export function decode(buf: any, _encoding?: string): string {
  if (buf === null || buf === undefined) {
    return '';
  }
  if (typeof buf === 'string') {
    return buf;
  }
  if (Buffer.isBuffer(buf)) {
    return buf.toString('utf8');
  }
  if (buf instanceof ArrayBuffer) {
    return Buffer.from(buf).toString('utf8');
  }
  if (ArrayBuffer.isView(buf)) {
    return Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength).toString('utf8');
  }
  return Buffer.from(buf).toString('utf8');
}

export function encode(str: string, _encoding?: string): Buffer {
  return Buffer.from(typeof str === 'string' ? str : String(str ?? ''), 'utf8');
}

export function getCodec(_encoding?: string): Record<string, unknown> {
  return {};
}

const iconvLiteShim = {
  encodingExists,
  decode,
  encode,
  getCodec,
};

export default iconvLiteShim;
