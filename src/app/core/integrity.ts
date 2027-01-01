// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { CanActivateFn, Router } from '@angular/router';
import { ed25519Verify, sha512 } from '../license/ed25519';
import { getIntegrityPublicKeys, getLicensePublicKeys, verifyKeyDigests } from '../license/keys';
import { base64UrlDecode, verifyLicense } from '../license/verifier';

export interface IntegrityManifestEntry {
  sha512: string;
  size: number;
}

export interface IntegrityManifest {
  v: 1;
  component: string;
  version: string;
  buildEpochUnix: number;
  files: Record<string, IntegrityManifestEntry>;
}

export interface StartupIntegrityOptions {
  enabled: boolean;
  buildEpoch: number;
  integrityKeys: Readonly<Record<string, string>>;
  keyDigestsValid: boolean;
  cryptoSelfTestValid: boolean;
}

export type IntegrityResult = { ok: true } | { ok: false; code: string };

const PROTECTED_ROUTES = [
  'home',
  'houses',
  'houses/:houseId',
  'calendar',
  'financials',
  'tasks',
  'reviews',
  'messages',
  'assigned',
  'market',
  'reports',
  'w/:workspace',
  'dashboards',
  'dashboards/:dashboardId',
  'runs',
  'runs/:workId',
  'settings',
  'administration',
] as const;

const SELF_TEST_KID = 'test-01';
const SELF_TEST_PUB_HEX = 'f18fe775a502d6672804084df483765448ee1efa9aec73900d918023bbdbccb6';
const SELF_TEST_VALID =
  'FBM1.eyJ2IjoxLCJraWQiOiJ0ZXN0LTAxIiwianRpIjoibGljX3ZhbGlkX3BlcnBldHVhbCIsInByb2R1Y3QiOiJkYXBoIiwiY3VzdG9tZXIiOiJHb2xkZW4gVGVzdCBDdXN0b21lciIsImlhdCI6MTc2OTAwMDEwMCwibmJmIjoxNzY5MDAwMTAwLCJleHAiOjAsIndhcm5fZGF5cyI6MzAsImdyYWNlX2RheXMiOjE0LCJtYXhfbWFqb3IiOjJ9.Zd2oy7CyTGBHxf6M3SGh3qi9pPZKbyVR1c6He3blJoTBKlsQnocYlXPO1R9qqGdhi7zC3tSvP4b9ozSdJWIUBQ';
const SELF_TEST_BAD_SIG =
  'FBM1.eyJ2IjoxLCJraWQiOiJ0ZXN0LTAxIiwianRpIjoibGljX3dyb25nX21vZHVsZV9rZXkiLCJwcm9kdWN0IjoiZGFwaCIsImN1c3RvbWVyIjoiR29sZGVuIFRlc3QgQ3VzdG9tZXIiLCJpYXQiOjE3NjkwMDAxMDAsIm5iZiI6MTc2OTAwMDEwMCwiZXhwIjoxNzc3Nzc2MDAwLCJ3YXJuX2RheXMiOjMwLCJncmFjZV9kYXlzIjoxNCwibWF4X21ham9yIjoyfQ.C1foDubjEZ53gO91mc_vptvY8B2eaJ_Uj8-n9jTmrMbOwTNM7e2bav_fQ7HY1_LpfxrlGlZUXL31ckahrL0ABg';
const SELF_TEST_EXPIRED =
  'FBM1.eyJ2IjoxLCJraWQiOiJ0ZXN0LTAxIiwianRpIjoibGljX2V4cGlyZWQiLCJwcm9kdWN0IjoiZGFwaCIsImN1c3RvbWVyIjoiR29sZGVuIFRlc3QgQ3VzdG9tZXIiLCJpYXQiOjE3NjkwMDAxMDAsIm5iZiI6MTc2OTAwMDEwMCwiZXhwIjoxNzY4NzA0MDAwLCJ3YXJuX2RheXMiOjMwLCJncmFjZV9kYXlzIjoxNCwibWF4X21ham9yIjoyfQ.WBe8_XaX39qBUT2JRBJCgtzyApDHKqadsGM9k73uwKtDAo-8gJpBgG548NyJ8wLMjV9ZqwN6Tk_d6BnePSL7CQ';

const RFC_PUB_HEX = '3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c';
const RFC_SIG_HEX =
  '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00';

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) return null;
  return Uint8Array.from({ length: hex.length / 2 }, (_, i) =>
    parseInt(hex.slice(i * 2, i * 2 + 2), 16),
  );
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Runs positive and negative self-tests against Ed25519 and the FBM1 license verifier. */
export function runCryptoSelfTest(): boolean {
  try {
    const pub = hexToBytes(RFC_PUB_HEX);
    const sig = hexToBytes(RFC_SIG_HEX);
    if (!pub || !sig) return false;
    const msg = new Uint8Array([0x72]);
    if (!ed25519Verify(msg, sig, pub)) return false;

    const badSig = sig.slice();
    badSig[4] ^= 0x01;
    if (ed25519Verify(msg, badSig, pub)) return false;

    const prodKeys = getLicensePublicKeys();
    if (
      Object.hasOwn(prodKeys, SELF_TEST_KID) ||
      Object.values(prodKeys).some((k) => k.toLowerCase() === SELF_TEST_PUB_HEX)
    ) {
      return false;
    }

    const testKeys = { [SELF_TEST_KID]: SELF_TEST_PUB_HEX };
    const opts = {
      product: 'daph',
      currentMajor: 2,
      keys: testKeys,
      nowUnix: 1770000000,
      buildEpochUnix: 1769000000,
    };

    const ok = verifyLicense(SELF_TEST_VALID, opts);
    if (ok.state !== 'Valid' || !ok.usable) return false;

    const bad = verifyLicense(SELF_TEST_BAD_SIG, opts);
    if (bad.state !== 'InvalidSignature' || bad.usable) return false;

    const exp = verifyLicense(SELF_TEST_EXPIRED, opts);
    if (exp.state !== 'Expired' || exp.usable) return false;

    return true;
  } catch {
    return false;
  }
}

/** Verifies the signed integrity envelope and returns its decoded manifest or null. */
export function verifyManifestEnvelope(
  envelope: unknown,
  keys: Readonly<Record<string, string>>,
  expectedBuildEpoch: number,
): IntegrityManifest | null {
  if (typeof envelope !== 'object' || envelope === null || Array.isArray(envelope)) return null;
  const env = envelope as Record<string, unknown>;
  if (
    env['v'] !== 1 ||
    typeof env['kid'] !== 'string' ||
    !env['kid'] ||
    typeof env['payload'] !== 'string' ||
    !env['payload'] ||
    typeof env['sig'] !== 'string' ||
    !env['sig']
  ) {
    return null;
  }

  const keyHex = Object.hasOwn(keys, env['kid']) ? keys[env['kid']] : undefined;
  const pubKey = keyHex ? hexToBytes(keyHex) : null;
  const sigBytes = base64UrlDecode(env['sig']);
  const payloadBytes = base64UrlDecode(env['payload']);
  if (!pubKey || pubKey.length !== 32 || !sigBytes || sigBytes.length !== 64 || !payloadBytes) {
    return null;
  }

  const signedMessage = new TextEncoder().encode('FBMINT1.' + env['payload']);
  if (!ed25519Verify(signedMessage, sigBytes, pubKey)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(payloadBytes));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const m = parsed as Record<string, unknown>;
  if (
    m['v'] !== 1 ||
    m['component'] !== 'daph' ||
    typeof m['version'] !== 'string' ||
    !m['version'] ||
    typeof m['buildEpochUnix'] !== 'number' ||
    !Number.isSafeInteger(m['buildEpochUnix']) ||
    m['buildEpochUnix'] <= 0
  ) {
    return null;
  }
  if (expectedBuildEpoch > 0 && m['buildEpochUnix'] !== expectedBuildEpoch) {
    return null;
  }

  const files = m['files'];
  if (typeof files !== 'object' || files === null || Array.isArray(files)) return null;
  const fileEntries = Object.entries(files as Record<string, unknown>);
  if (fileEntries.length === 0) return null;

  const validatedFiles: Record<string, IntegrityManifestEntry> = {};
  for (const [path, rawEntry] of fileEntries) {
    if (!path || typeof rawEntry !== 'object' || rawEntry === null || Array.isArray(rawEntry)) {
      return null;
    }
    const entry = rawEntry as Record<string, unknown>;
    if (
      typeof entry['sha512'] !== 'string' ||
      !/^[0-9a-f]{128}$/.test(entry['sha512']) ||
      typeof entry['size'] !== 'number' ||
      !Number.isSafeInteger(entry['size']) ||
      entry['size'] < 0
    ) {
      return null;
    }
    validatedFiles[path] = { sha512: entry['sha512'], size: entry['size'] };
  }

  return {
    v: 1,
    component: 'daph',
    version: m['version'],
    buildEpochUnix: m['buildEpochUnix'],
    files: validatedFiles,
  };
}

async function runPool<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<boolean>,
): Promise<boolean> {
  let index = 0;
  let allOk = true;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (allOk && index < items.length) {
      const item = items[index++]!;
      if (!(await worker(item))) {
        allOk = false;
      }
    }
  });
  await Promise.all(runners);
  return allOk;
}

/** Verifies startup integrity using explicit options (used directly by unit tests). */
export async function verifyStartupIntegrityWithConfig(
  opts: StartupIntegrityOptions,
  fetchFn: typeof fetch = fetch,
): Promise<IntegrityResult> {
  if (!opts.enabled) return { ok: true };
  if (!opts.cryptoSelfTestValid) return { ok: false, code: 'E_INT_01' };
  if (!opts.keyDigestsValid || Object.keys(opts.integrityKeys).length === 0) {
    return { ok: false, code: 'E_INT_02' };
  }

  let manifest: IntegrityManifest | null = null;
  try {
    const res = await fetchFn('integrity.json', { cache: 'no-cache' });
    if (!res.ok) return { ok: false, code: 'E_INT_03' };
    const envelope = (await res.json()) as unknown;
    manifest = verifyManifestEnvelope(envelope, opts.integrityKeys, opts.buildEpoch);
  } catch {
    return { ok: false, code: 'E_INT_03' };
  }
  if (!manifest) return { ok: false, code: 'E_INT_03' };

  const entries = Object.entries(manifest.files).filter(
    ([path]) => path === 'index.html' || path.endsWith('.js') || path.endsWith('.css'),
  );
  const hasMain = entries.some(([path]) => /^main-[A-Za-z0-9_-]+\.js$/.test(path));
  const hasStyles = entries.some(([path]) => /^styles-[A-Za-z0-9_-]+\.css$/.test(path));
  if (!hasMain || !hasStyles) return { ok: false, code: 'E_INT_04' };

  const verified = await runPool(entries, 6, async ([path, expected]) => {
    try {
      const res = await fetchFn(path, { cache: 'no-cache' });
      if (!res.ok) return false;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength !== expected.size) return false;
      return bytesToHex(sha512(bytes)) === expected.sha512;
    } catch {
      return false;
    }
  });

  return verified ? { ok: true } : { ok: false, code: 'E_INT_04' };
}

/** Eagerly verifies crypto self-tests, key digests, signed integrity manifests, and all JS/CSS assets at startup. */
export function verifyStartupIntegrity(fetchFn: typeof fetch = fetch): Promise<IntegrityResult> {
  return verifyStartupIntegrityWithConfig(
    {
      enabled: DAPH_INTEGRITY_ENABLED,
      buildEpoch: DAPH_BUILD_EPOCH,
      integrityKeys: DAPH_INTEGRITY_ENABLED ? getIntegrityPublicKeys() : {},
      keyDigestsValid: DAPH_INTEGRITY_ENABLED ? verifyKeyDigests() : true,
      cryptoSelfTestValid: DAPH_INTEGRITY_ENABLED ? runCryptoSelfTest() : true,
    },
    fetchFn,
  );
}

/** Verifies key digests, crypto self-tests, and (when provided) live Angular route guard wiring. */
export function verifyRuntimeIntegrity(router?: Router, requiredGuard?: CanActivateFn): boolean {
  if (!DAPH_INTEGRITY_ENABLED) return true;
  if (!verifyKeyDigests() || !runCryptoSelfTest()) return false;
  if (router) {
    for (const path of PROTECTED_ROUTES) {
      // An address can have several routes: Home is one page with own houses and another without.
      const same = router.config.filter((r) => r.path === path);
      if (!same.length) return false;
      for (const route of same) {
        if (!route.canActivate?.length) return false;
        if (requiredGuard && !route.canActivate.includes(requiredGuard)) return false;
      }
    }
  }
  return true;
}
