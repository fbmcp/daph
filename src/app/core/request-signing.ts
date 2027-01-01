// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/**
 * The signature of a request, as the gateway checks it (fbmcp-gateway). The private key never leaves the browser's own
 * storage: no script can read it, also none that an attacker brings in.
 */

/** Files are hashed in pieces of this size, because a browser cannot hash one without loading it whole. */
const PIECE = 1024 * 1024;

export const REFUSED_HEADER = 'X-Fbmcp-Refused';
export const TIME_HEADER = 'X-Fbmcp-Time';

/** What a request sends. `null`: nothing. */
export type SignedContent = Blob | string | null;

export function newKey(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
}

/** The public half, as the sign-in sends it. */
export async function publicKeyOf(key: CryptoKeyPair): Promise<string> {
  return btoa(binary(await crypto.subtle.exportKey('spki', key.publicKey)));
}

/** The headers that sign one request. Each can be sent once. */
export async function signatureOf(
  key: CryptoKeyPair,
  method: string,
  url: string,
  content: SignedContent,
  now: number,
): Promise<Record<string, string>> {
  const { pathname, search } = new URL(url, window.location.origin);
  const body = base64Url(await contentHash(content));
  const at = String(Math.round(now));
  const number = base64Url(crypto.getRandomValues(new Uint8Array(16)));
  const text = ['fbmcp-request-1', method, pathname + search, body, at, number].join('\n');
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key.privateKey,
    new TextEncoder().encode(text),
  );
  return {
    'X-Fbmcp-Signature': base64Url(signature),
    'X-Fbmcp-Body': body,
    'X-Fbmcp-Time': at,
    'X-Fbmcp-Number': number,
  };
}

/** The SHA-256 of the SHA-256 values of the pieces. */
export async function contentHash(content: SignedContent): Promise<ArrayBuffer> {
  const pieces: ArrayBuffer[] = [];
  if (typeof content === 'string') {
    const bytes = new TextEncoder().encode(content);
    for (let at = 0; at < bytes.length; at += PIECE)
      pieces.push(await crypto.subtle.digest('SHA-256', bytes.subarray(at, at + PIECE)));
  } else if (content) {
    for (let at = 0; at < content.size; at += PIECE)
      pieces.push(
        await crypto.subtle.digest('SHA-256', await content.slice(at, at + PIECE).arrayBuffer()),
      );
  }
  const all = new Uint8Array(pieces.length * 32);
  pieces.forEach((p, i) => all.set(new Uint8Array(p), i * 32));
  return crypto.subtle.digest('SHA-256', all);
}

/**
 * A form with files as the bytes that are sent, so that they can be signed. The files stay on the disk until they are read.
 */
export function multipart(form: FormData): { body: Blob; contentType: string } {
  const boundary = 'daph-' + base64Url(crypto.getRandomValues(new Uint8Array(18)));
  const quoted = (s: string) => s.replace(/\r\n|\r|\n/g, '%0D%0A').replace(/"/g, '%22');
  const parts: BlobPart[] = [];
  form.forEach((value, name) => {
    const head = `--${boundary}\r\nContent-Disposition: form-data; name="${quoted(name)}"`;
    if (typeof value === 'string') parts.push(`${head}\r\n\r\n${value}\r\n`);
    else
      parts.push(
        `${head}; filename="${quoted(value.name)}"\r\nContent-Type: ${value.type || 'application/octet-stream'}\r\n\r\n`,
        value,
        '\r\n',
      );
  });
  parts.push(`--${boundary}--\r\n`);
  return { body: new Blob(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}

function binary(bytes: ArrayBuffer | Uint8Array): string {
  return Array.from(new Uint8Array(bytes), (b) => String.fromCharCode(b)).join('');
}

function base64Url(bytes: ArrayBuffer | Uint8Array): string {
  return btoa(binary(bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
