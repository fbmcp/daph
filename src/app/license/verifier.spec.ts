// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import vectors from './daph.vectors.json';
import { ed25519Verify, sha512 } from './ed25519';
import { PRODUCTION_PUBLIC_KEYS } from './pubkeys.generated';
import { verifyLicense } from './verifier';

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (h: string) =>
  Uint8Array.from({ length: h.length / 2 }, (_, i) => parseInt(h.slice(i * 2, i * 2 + 2), 16));

describe('sha512', () => {
  it('matches the FIPS 180-2 examples', () => {
    expect(hex(sha512(new TextEncoder().encode('abc')))).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    );
    // 112 bytes: the padding spills into a second block.
    const two =
      'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu';
    expect(hex(sha512(new TextEncoder().encode(two)))).toBe(
      '8e959b75dae313da8cf4f72814fc143f8f7779c6eb9f7fa17299aeadb6889018501d289e4900f7e4331b99dec4b5433ac7d329eeb6dd26545e96e55b874be909',
    );
  });
});

describe('ed25519Verify', () => {
  // RFC 8032, section 7.1, tests 1 and 2.
  const pub1 = bytes('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a');
  const sig1 = bytes(
    'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b',
  );
  const pub2 = bytes('3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c');
  const sig2 = bytes(
    '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00',
  );

  it('accepts the RFC 8032 test signatures', () => {
    expect(ed25519Verify(new Uint8Array(), sig1, pub1)).toBe(true);
    expect(ed25519Verify(bytes('72'), sig2, pub2)).toBe(true);
  });

  it('rejects a changed message, signature or key', () => {
    expect(ed25519Verify(bytes('73'), sig2, pub2)).toBe(false);
    const bad = sig2.slice();
    bad[5] ^= 1;
    expect(ed25519Verify(bytes('72'), bad, pub2)).toBe(false);
    expect(ed25519Verify(bytes('72'), sig2, pub1)).toBe(false);
  });
});

describe('verifyLicense', () => {
  /** The test key that signs fbmcp-l's vectors, read from the vectors file. The portal never trusts it. */
  const testKeys = { [vectors.testKid]: vectors.testPublicKeyHex };

  type Case = {
    name: string;
    token: string;
    expectedState: string;
    nowUnixOverride?: number;
    currentMajorOverride?: number;
  };

  it.each((vectors.cases as Case[]).map((c) => [c.name, c] as const))(
    'golden vector %s',
    (_, c) => {
      const r = verifyLicense(c.token, {
        product: vectors.product,
        currentMajor: c.currentMajorOverride ?? vectors.currentMajor,
        keys: testKeys,
        nowUnix: c.nowUnixOverride ?? vectors.nowUnix,
        buildEpochUnix: vectors.buildEpochUnix,
        revokedJtis: new Set(vectors.revokedJtis),
      });
      expect(r.state).toBe(c.expectedState);
      expect(r.usable).toBe(['Valid', 'ExpiringSoon', 'GracePeriod'].includes(c.expectedState));
    },
  );

  it('trusts only real keys in the portal', () => {
    expect(Object.keys(PRODUCTION_PUBLIC_KEYS).length).toBeGreaterThan(0);
    expect(PRODUCTION_PUBLIC_KEYS[vectors.testKid]).toBeUndefined();
    expect(Object.values(PRODUCTION_PUBLIC_KEYS)).not.toContain(vectors.testPublicKeyHex);
  });

  it('calls a test-signed license an unknown key under the real keys', () => {
    const c = (vectors.cases as Case[]).find((x) => x.name === 'valid_perpetual')!;
    const r = verifyLicense(c.token, {
      product: 'daph',
      currentMajor: vectors.currentMajor,
      keys: PRODUCTION_PUBLIC_KEYS,
      nowUnix: vectors.nowUnix,
    });
    expect(r.state).toBe('UnknownKey');
  });

  it('is Missing for an empty token', () => {
    expect(
      verifyLicense('  ', { product: 'daph', currentMajor: 0, keys: {}, nowUnix: 0 }).state,
    ).toBe('Missing');
  });
});
