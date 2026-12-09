// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { sha512 } from '../license/ed25519';
import { base64UrlDecode } from '../license/verifier';
import {
  IntegrityEnvelope,
  runCryptoSelfTest,
  verifyManifestEnvelope,
  verifyStartupIntegrityWithConfig,
} from './integrity';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function makeSignedManifest(
  filesData: Record<string, Uint8Array>,
  buildEpochUnix = 1770000000,
): Promise<{ envelope: IntegrityEnvelope; keys: Record<string, string> }> {
  const pair = (await globalThis.crypto.subtle.generateKey('Ed25519', true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const spki = new Uint8Array(await globalThis.crypto.subtle.exportKey('spki', pair.publicKey));
  const pubHex = toHex(spki.subarray(-32));

  const files: Record<string, { sha512: string; size: number }> = {};
  for (const [p, bytes] of Object.entries(filesData)) {
    files[p] = { sha512: toHex(sha512(bytes)), size: bytes.byteLength };
  }
  const payload = toBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        v: 1,
        component: 'daph',
        version: '3.0.0',
        buildEpochUnix,
        files,
      }),
    ),
  );
  const sigBuf = new Uint8Array(
    await globalThis.crypto.subtle.sign(
      'Ed25519',
      pair.privateKey,
      new TextEncoder().encode(`FBMINT1.${payload}`),
    ),
  );
  return {
    envelope: { v: 1, kid: 'int-test-01', payload, sig: toBase64Url(sigBuf) },
    keys: { 'int-test-01': pubHex },
  };
}

describe('integrity', () => {
  it('passes crypto and verifier self-tests', () => {
    expect(runCryptoSelfTest()).toBe(true);
  });

  it('verifies a validly signed manifest and rejects tampering', async () => {
    const assets = {
      'index.html': new TextEncoder().encode('<html></html>'),
      'main-ABC123.js': new TextEncoder().encode('console.log(1);'),
      'styles-XYZ789.css': new TextEncoder().encode('body{}'),
    };
    const { envelope, keys } = await makeSignedManifest(assets, 1770000000);

    const parsed = verifyManifestEnvelope(envelope, keys, 1770000000);
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed!.files)).toEqual([
      'index.html',
      'main-ABC123.js',
      'styles-XYZ789.css',
    ]);

    // Wrong buildEpoch
    expect(verifyManifestEnvelope(envelope, keys, 1770000001)).toBeNull();

    // Unknown key
    expect(
      verifyManifestEnvelope(envelope, { other: keys['int-test-01']! }, 1770000000),
    ).toBeNull();

    // Tampered signature
    const sigBytes = base64UrlDecode(envelope.sig)!;
    sigBytes[0]! ^= 0x01;
    expect(
      verifyManifestEnvelope({ ...envelope, sig: toBase64Url(sigBytes) }, keys, 1770000000),
    ).toBeNull();
  });

  it('verifies all assets eagerly at startup and fails closed on 1-byte tampering', async () => {
    const assets: Record<string, Uint8Array> = {
      'index.html': new TextEncoder().encode('<!doctype html>'),
      'main-ABC123.js': new TextEncoder().encode('export const ok = true;'),
      'chunk-LAZY01.js': new TextEncoder().encode('export const lazy = 1;'),
      'styles-XYZ789.css': new TextEncoder().encode('body{margin:0}'),
    };
    const { envelope, keys } = await makeSignedManifest(assets, 1770000000);

    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'integrity.json') {
        return new Response(JSON.stringify(envelope), { status: 200 });
      }
      const bytes = assets[url];
      return bytes
        ? new Response(bytes.slice(), { status: 200 })
        : new Response(null, { status: 404 });
    }) as typeof fetch;

    const okResult = await verifyStartupIntegrityWithConfig(
      {
        enabled: true,
        buildEpoch: 1770000000,
        integrityKeys: keys,
        keyDigestsValid: true,
        cryptoSelfTestValid: true,
      },
      mockFetch,
    );
    expect(okResult).toEqual({ ok: true });

    // Flip 1 byte in lazy chunk
    assets['chunk-LAZY01.js']![0] ^= 0x01;
    const failResult = await verifyStartupIntegrityWithConfig(
      {
        enabled: true,
        buildEpoch: 1770000000,
        integrityKeys: keys,
        keyDigestsValid: true,
        cryptoSelfTestValid: true,
      },
      mockFetch,
    );
    expect(failResult).toEqual({ ok: false, code: 'E_INT_04' });

    // Self-test failure
    const selfTestFail = await verifyStartupIntegrityWithConfig(
      {
        enabled: true,
        buildEpoch: 1770000000,
        integrityKeys: keys,
        keyDigestsValid: true,
        cryptoSelfTestValid: false,
      },
      mockFetch,
    );
    expect(selfTestFail).toEqual({ ok: false, code: 'E_INT_01' });
  });
});
