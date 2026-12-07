// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { sha512 } from './ed25519';
import { decodeMaskedKeyMap, getLicensePublicKeys, verifyKeyDigests } from './keys';
import { PRODUCTION_PUBLIC_KEYS } from './pubkeys.generated';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function encodeTestKeyMap(map: Record<string, string>): { blob: string; digest: string } {
  const canonical = Object.keys(map)
    .sort()
    .map((k) => `${k}=${map[k]!.toLowerCase()}`)
    .join('\n');
  const plain = new TextEncoder().encode(canonical);
  const digest = toHex(sha512(plain));
  const mask = Uint8Array.from({ length: 32 }, (_, i) => (i * 17 + 5) & 0xff);
  const masked = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i++) {
    masked[i] = plain[i]! ^ mask[i % 32]! ^ ((i * 73 + 19) & 0xff);
  }
  return { blob: `${toBase64Url(mask)}.${toBase64Url(masked)}`, digest };
}

describe('masked license keys', () => {
  it('round-trips PRODUCTION_PUBLIC_KEYS and preserves exact values', () => {
    const { blob, digest } = encodeTestKeyMap({ ...PRODUCTION_PUBLIC_KEYS });
    const decoded = decodeMaskedKeyMap(blob, digest);
    expect(decoded).toEqual(PRODUCTION_PUBLIC_KEYS);
    expect(Object.isFrozen(decoded)).toBe(true);
  });

  it('rejects a tampered blob or digest', () => {
    const { blob, digest } = encodeTestKeyMap({ ...PRODUCTION_PUBLIC_KEYS });
    const parts = blob.split('.');
    const badChar = parts[1]![0] === 'A' ? 'B' : 'A';
    const tamperedBlob = `${parts[0]}.${badChar}${parts[1]!.slice(1)}`;
    expect(() => decodeMaskedKeyMap(tamperedBlob, digest)).toThrow();

    const badDigest = (digest[0] === '0' ? '1' : '0') + digest.slice(1);
    expect(() => decodeMaskedKeyMap(blob, badDigest)).toThrow();
  });

  it('matches PRODUCTION_PUBLIC_KEYS in test/dev builds', () => {
    expect(getLicensePublicKeys()).toEqual(PRODUCTION_PUBLIC_KEYS);
    expect(verifyKeyDigests()).toBe(true);
  });
});
