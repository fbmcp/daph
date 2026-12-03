// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ed25519Verify } from './ed25519';

/** fbmcp-l's states, in its validation order (fbmcp-l README, section 2). */
export type LicenseState =
  | 'Valid'
  | 'ExpiringSoon'
  | 'GracePeriod'
  | 'Missing'
  | 'InvalidFormat'
  | 'UnknownKey'
  | 'InvalidSignature'
  | 'WrongProduct'
  | 'UnsupportedVersion'
  | 'Revoked'
  | 'ClockSkew'
  | 'NotYetValid'
  | 'Expired';

export interface LicensePayload {
  v: number;
  kid: string;
  jti: string;
  product: string;
  customer: string;
  iat: number;
  nbf: number;
  exp: number;
  warn_days: number;
  grace_days: number;
  max_major: number;
}

export interface LicenseCheck {
  state: LicenseState;
  /** Valid, ExpiringSoon and GracePeriod: the product runs (with a warning in the last two). */
  usable: boolean;
  payload: LicensePayload | null;
  reason: string;
  daysRemaining?: number;
  graceDaysRemaining?: number;
}

export interface VerifyOptions {
  product: string;
  currentMajor: number;
  /** kid → public key as 64 hex characters. */
  keys: Readonly<Record<string, string>>;
  nowUnix: number;
  buildEpochUnix?: number;
  revokedJtis?: ReadonlySet<string>;
}

const DAY = 86_400;
const SKEW = 86_400;

/** Strict RFC 4648 §5 base64url without padding. Null for anything else. */
export function base64UrlDecode(s: string): Uint8Array | null {
  if (!s || s.length % 4 === 1 || !/^[A-Za-z0-9_-]+$/.test(s)) return null;
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  try {
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) return null;
  return Uint8Array.from({ length: 32 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

/** Missing fields take fbmcp-l's defaults, as in the other modules; wrong types are InvalidFormat. */
function parsePayload(bytes: Uint8Array): LicensePayload | null {
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const p = {
    v: o['v'] ?? 1,
    kid: o['kid'],
    jti: o['jti'],
    product: o['product'],
    customer: o['customer'],
    iat: o['iat'] ?? 0,
    nbf: o['nbf'] ?? 0,
    exp: o['exp'] ?? 0,
    warn_days: o['warn_days'] ?? 30,
    grace_days: o['grace_days'] ?? 14,
    max_major: o['max_major'] ?? 0,
  };
  const ints = [p.v, p.iat, p.nbf, p.exp, p.warn_days, p.grace_days, p.max_major];
  if (!ints.every(isInt) || ![p.kid, p.jti, p.product, p.customer].every(isText)) return null;
  const q = p as LicensePayload;
  if (
    q.v !== 1 ||
    q.iat <= 0 ||
    q.nbf < 0 ||
    q.exp < 0 ||
    q.warn_days < 0 ||
    q.grace_days < 0 ||
    q.max_major < 0
  ) {
    return null;
  }
  return q;
}

const iso = (unix: number) => new Date(unix * 1000).toISOString();

function result(
  state: LicenseState,
  payload: LicensePayload | null,
  reason: string,
  extra: Partial<LicenseCheck> = {},
): LicenseCheck {
  return {
    state,
    usable: state === 'Valid' || state === 'ExpiringSoon' || state === 'GracePeriod',
    payload,
    reason,
    ...extra,
  };
}

/** Checks an FBM1 token the way fbmcp-c and the agents do. */
export function verifyLicense(token: string | null | undefined, o: VerifyOptions): LicenseCheck {
  if (!token || !token.trim()) return result('Missing', null, 'No license token was found.');

  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'FBM1') {
    return result(
      'InvalidFormat',
      null,
      'License token must be formatted as FBM1.<payload>.<signature>.',
    );
  }
  const payloadBytes = base64UrlDecode(parts[1]);
  const signature = base64UrlDecode(parts[2]);
  if (!payloadBytes || !signature || signature.length !== 64) {
    return result(
      'InvalidFormat',
      null,
      'License token has invalid base64url encoding or signature length.',
    );
  }
  const p = parsePayload(payloadBytes);
  if (!p)
    return result('InvalidFormat', null, 'License payload has missing or out-of-range fields.');

  const key = Object.hasOwn(o.keys, p.kid) ? hexToBytes(o.keys[p.kid]) : null;
  if (!key) return result('UnknownKey', p, `Unknown signing key id '${p.kid}'.`);

  if (!ed25519Verify(new TextEncoder().encode('FBM1.' + parts[1]), signature, key)) {
    return result('InvalidSignature', p, 'Ed25519 signature verification failed.');
  }
  if (o.revokedJtis?.has(p.jti))
    return result('Revoked', p, `License '${p.jti}' has been revoked.`);
  if (p.product !== o.product) {
    return result(
      'WrongProduct',
      p,
      `License is for product '${p.product}', expected '${o.product}'.`,
    );
  }
  if (o.currentMajor > p.max_major) {
    return result(
      'UnsupportedVersion',
      p,
      `Major version ${o.currentMajor} exceeds licensed max_major ${p.max_major}.`,
    );
  }

  const now = o.nowUnix;
  const build = o.buildEpochUnix ?? 0;
  if ((build > 0 && now < build - SKEW) || now < p.iat - SKEW) {
    return result(
      'ClockSkew',
      p,
      'The clock appears to be set earlier than the build or the license issue time.',
    );
  }
  if (now < p.nbf) return result('NotYetValid', p, `License is not valid before ${iso(p.nbf)}.`);
  if (p.exp === 0) return result('Valid', p, 'Perpetual license is valid.');

  const graceEnd = p.exp + p.grace_days * DAY;
  if (now >= graceEnd) {
    return result(
      'Expired',
      p,
      `License expired on ${iso(p.exp)} and the ${p.grace_days}-day grace period has ended.`,
      {
        daysRemaining: 0,
        graceDaysRemaining: 0,
      },
    );
  }
  if (now >= p.exp) {
    const graceLeft = Math.ceil((graceEnd - now) / DAY);
    return result(
      'GracePeriod',
      p,
      `License expired on ${iso(p.exp)}; running in grace period (${graceLeft} day(s) left).`,
      {
        daysRemaining: 0,
        graceDaysRemaining: graceLeft,
      },
    );
  }
  const daysLeft = Math.ceil((p.exp - now) / DAY);
  return now >= p.exp - p.warn_days * DAY
    ? result('ExpiringSoon', p, `License expires in ${daysLeft} day(s) (${iso(p.exp)}).`, {
        daysRemaining: daysLeft,
      })
    : result('Valid', p, `License is valid (${daysLeft} day(s) remaining).`, {
        daysRemaining: daysLeft,
      });
}
