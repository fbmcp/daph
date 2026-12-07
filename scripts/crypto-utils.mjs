// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const SPKI_ED25519_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/** Extracts `PRODUCTION_PUBLIC_KEYS` (`kid -> 64-hex`) from `src/app/license/pubkeys.generated.ts`. */
export function loadProductionLicenseKeys(rootDir) {
  const filePath = path.join(rootDir, 'src/app/license/pubkeys.generated.ts');
  const src = fs.readFileSync(filePath, 'utf8');
  const keys = {};
  const re = /'([A-Za-z0-9_-]+)'\s*:\s*'([0-9a-fA-F]{64})'/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    keys[m[1]] = m[2].toLowerCase();
  }
  if (Object.keys(keys).length === 0) {
    throw new Error(`No public keys found in ${filePath}`);
  }
  return keys;
}

/** Encodes a `kid -> 64-hex` map into an XOR-masked blob and SHA-512 digest matching `keys.ts`. */
export function encodeMaskedKeyMap(keyRecord, seedBytes = randomBytes(32)) {
  if (!Buffer.isBuffer(seedBytes) || seedBytes.length !== 32) {
    throw new Error('seedBytes must be a 32-byte Buffer.');
  }
  const kids = Object.keys(keyRecord).sort();
  if (kids.length === 0) {
    throw new Error('Cannot encode an empty key map.');
  }
  const canonical = kids
    .map((k) => {
      const hex = String(keyRecord[k]).toLowerCase();
      if (!/^[A-Za-z0-9_-]+$/.test(k) || !/^[0-9a-f]{64}$/.test(hex)) {
        throw new Error(`Invalid key entry for '${k}'.`);
      }
      return `${k}=${hex}`;
    })
    .join('\n');

  const plain = Buffer.from(canonical, 'utf8');
  const digest = createHash('sha512').update(plain).digest('hex');
  const masked = Buffer.alloc(plain.length);
  for (let i = 0; i < plain.length; i++) {
    masked[i] = plain[i] ^ seedBytes[i % 32] ^ ((i * 73 + 19) & 0xff);
  }
  const blob = `${seedBytes.toString('base64url')}.${masked.toString('base64url')}`;
  return { blob, digest };
}

function parsePrivateKey(raw) {
  const trimmed = raw.trim();
  if (trimmed.includes('BEGIN PRIVATE KEY')) {
    return createPrivateKey({ key: trimmed, format: 'pem', type: 'pkcs8' });
  }
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    const der = Buffer.concat([PKCS8_ED25519_PREFIX, Buffer.from(trimmed, 'hex')]);
    return createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  }
  const buf = Buffer.from(trimmed, 'base64');
  if (buf.length === 32) {
    const der = Buffer.concat([PKCS8_ED25519_PREFIX, buf]);
    return createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  }
  return createPrivateKey({ key: buf, format: 'der', type: 'pkcs8' });
}

function derivePublicKeyHex(privateKey) {
  const spki = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  return spki.subarray(-32).toString('hex');
}

/**
 * Loads the Ed25519 manifest signing key from `INTEGRITY_SIGNING_KEY` / `INTEGRITY_KEY_ID`,
 * or falls back to a cached local dev key under `.angular/local-integrity-key.json` when allowed.
 */
export function loadIntegritySigningKey(rootDir) {
  const envKey = process.env.INTEGRITY_SIGNING_KEY?.trim();
  const envKid = process.env.INTEGRITY_KEY_ID?.trim() || 'int-2026-01';
  if (envKey) {
    const privateKey = parsePrivateKey(envKey);
    return {
      kid: envKid,
      privateKey,
      publicKeyHex: derivePublicKeyHex(privateKey),
      ephemeral: false,
    };
  }
  if (process.env.REQUIRE_INTEGRITY_KEY === 'true') {
    throw new Error('INTEGRITY_SIGNING_KEY is required when REQUIRE_INTEGRITY_KEY=true.');
  }

  const localPath = path.join(rootDir, '.angular/cache/local-integrity-key.json');
  if (fs.existsSync(localPath)) {
    const saved = JSON.parse(fs.readFileSync(localPath, 'utf8'));
    const privateKey = createPrivateKey({ key: saved.privateKeyPem, format: 'pem', type: 'pkcs8' });
    return {
      kid: saved.kid,
      privateKey,
      publicKeyHex: derivePublicKeyHex(privateKey),
      ephemeral: true,
    };
  }

  const { privateKey } = generateKeyPairSync('ed25519');
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const publicKeyHex = derivePublicKeyHex(privateKey);
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  fs.writeFileSync(
    localPath,
    JSON.stringify({ kid: envKid, privateKeyPem, publicKeyHex }, null, 2),
    'utf8',
  );
  return { kid: envKid, privateKey, publicKeyHex, ephemeral: true };
}

/** Signs an integrity manifest payload object into a `{ v: 1, kid, payload, sig }` envelope. */
export function signManifestPayload(payloadObj, privateKey, kid) {
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const message = Buffer.from(`FBMINT1.${payload}`, 'utf8');
  const sig = sign(null, message, privateKey).toString('base64url');
  return { v: 1, kid, payload, sig };
}

/** Verifies a signed integrity manifest envelope against a 64-hex Ed25519 public key. */
export function verifyManifestSignature(envelope, publicKeyHex) {
  if (
    !envelope ||
    envelope.v !== 1 ||
    typeof envelope.payload !== 'string' ||
    typeof envelope.sig !== 'string' ||
    !/^[0-9a-fA-F]{64}$/.test(publicKeyHex)
  ) {
    return false;
  }
  const spki = Buffer.concat([SPKI_ED25519_PREFIX, Buffer.from(publicKeyHex, 'hex')]);
  const pubKey = createPublicKey({ key: spki, format: 'der', type: 'spki' });
  const message = Buffer.from(`FBMINT1.${envelope.payload}`, 'utf8');
  const sig = Buffer.from(envelope.sig, 'base64url');
  if (sig.length !== 64) return false;
  return verify(null, message, pubKey, sig);
}

/** Computes SHA-512 hex and byte size for a file buffer. */
export function sha512Hex(buf) {
  return createHash('sha512').update(buf).digest('hex');
}

/** Computes `sha384-<base64>` SRI digest for a file buffer. */
export function sriSha384(buf) {
  return 'sha384-' + createHash('sha384').update(buf).digest('base64');
}
