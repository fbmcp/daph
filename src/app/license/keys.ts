// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { sha512 } from './ed25519';
import { PRODUCTION_PUBLIC_KEYS } from './pubkeys.generated';
import { base64UrlDecode } from './verifier';

let cachedLicenseKeys: Readonly<Record<string, string>> | null = null;
let cachedIntegrityKeys: Readonly<Record<string, string>> | null = null;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Decodes an XOR-masked key map blob (`<base64url(mask32)>.<base64url(masked)>`)
 * and verifies its SHA-512 digest over the canonical `kid=hex` lines.
 */
export function decodeMaskedKeyMap(
  blob: string,
  expectedDigestHex: string,
): Readonly<Record<string, string>> {
  if (!/^[0-9a-f]{128}$/i.test(expectedDigestHex)) {
    throw new Error('Invalid key digest format.');
  }
  const parts = blob.split('.');
  if (parts.length !== 2) {
    throw new Error('Invalid masked key blob format.');
  }
  const mask = base64UrlDecode(parts[0]!);
  const masked = base64UrlDecode(parts[1]!);
  if (!mask || mask.length !== 32 || !masked || masked.length === 0) {
    throw new Error('Invalid masked key payload.');
  }

  const plain = new Uint8Array(masked.length);
  for (let i = 0; i < masked.length; i++) {
    plain[i] = masked[i]! ^ mask[i % 32]! ^ ((i * 73 + 19) & 0xff);
  }

  if (bytesToHex(sha512(plain)) !== expectedDigestHex.toLowerCase()) {
    throw new Error('Key map digest verification failed.');
  }

  const text = new TextDecoder('utf-8', { fatal: true }).decode(plain);
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    if (!line) continue;
    const match = /^([A-Za-z0-9_-]+)=([0-9a-fA-F]{64})$/.exec(line);
    if (!match) {
      throw new Error('Malformed key entry.');
    }
    out[match[1]!] = match[2]!.toLowerCase();
  }
  if (Object.keys(out).length === 0) {
    throw new Error('Key map is empty.');
  }
  return Object.freeze(out);
}

/** Returns the trusted license verification public keys for this build. */
export function getLicensePublicKeys(): Readonly<Record<string, string>> {
  if (DAPH_LICENSE_KEYS_BLOB) {
    return (cachedLicenseKeys ??= decodeMaskedKeyMap(
      DAPH_LICENSE_KEYS_BLOB,
      DAPH_LICENSE_KEYS_DIGEST,
    ));
  }
  return PRODUCTION_PUBLIC_KEYS;
}

/** Returns the trusted manifest integrity public keys for this build. */
export function getIntegrityPublicKeys(): Readonly<Record<string, string>> {
  if (DAPH_INTEGRITY_KEYS_BLOB) {
    return (cachedIntegrityKeys ??= decodeMaskedKeyMap(
      DAPH_INTEGRITY_KEYS_BLOB,
      DAPH_INTEGRITY_KEYS_DIGEST,
    ));
  }
  return {};
}

/** Re-decodes and verifies embedded masked key digests against build-time SHA-512 commitments. */
export function verifyKeyDigests(): boolean {
  try {
    if (DAPH_LICENSE_KEYS_BLOB) {
      const lic = decodeMaskedKeyMap(DAPH_LICENSE_KEYS_BLOB, DAPH_LICENSE_KEYS_DIGEST);
      cachedLicenseKeys = lic;
      if (Object.keys(lic).length === 0) return false;
    } else if (Object.keys(PRODUCTION_PUBLIC_KEYS).length === 0) {
      return false;
    }
    if (DAPH_INTEGRITY_KEYS_BLOB) {
      const intKeys = decodeMaskedKeyMap(DAPH_INTEGRITY_KEYS_BLOB, DAPH_INTEGRITY_KEYS_DIGEST);
      cachedIntegrityKeys = intKeys;
      if (Object.keys(intKeys).length === 0) return false;
    }
    return true;
  } catch {
    return false;
  }
}
