// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Licenses } from '../data/models/fleet';

export type LicenseTone = 'ok' | 'warn' | 'bad' | 'idle';

const LABELS: Record<string, string> = {
  Valid: 'Valid',
  ExpiringSoon: 'Expiring soon',
  GracePeriod: 'Grace period',
  Missing: 'Missing',
  InvalidFormat: 'Not a license',
  UnknownKey: 'Unknown signing key',
  InvalidSignature: 'Bad signature',
  WrongProduct: 'Wrong product',
  UnsupportedVersion: 'Version not covered',
  Revoked: 'Revoked',
  ClockSkew: 'Clock set back',
  NotYetValid: 'Not valid yet',
  Expired: 'Expired',
};

/** A license state as people say it, and its color. Null or unknown: not reported. */
export function licenseState(state: string | null | undefined): {
  label: string;
  tone: LicenseTone;
} {
  if (!state) return { label: 'Not reported', tone: 'idle' };
  const label = LABELS[state] ?? state;
  if (state === 'Valid') return { label, tone: 'ok' };
  if (state === 'ExpiringSoon' || state === 'GracePeriod') return { label, tone: 'warn' };
  return { label, tone: 'bad' };
}

/** True for the states that run with a warning: the banner shows them. */
export function needsWarning(state: string | null | undefined): boolean {
  return state === 'ExpiringSoon' || state === 'GracePeriod';
}

/**
 * The expiry as a UTC date. `expiresAt` is an ISO time (fbmcp-c) or UTC seconds (agents);
 * null or 0 is a perpetual license.
 */
export function expiryText(expiresAt: string | number | null | undefined): string {
  if (expiresAt === null || expiresAt === undefined || expiresAt === 0 || expiresAt === '0')
    return 'Never';
  const ms =
    typeof expiresAt === 'number' || /^\d+$/.test(expiresAt)
      ? Number(expiresAt) * 1000
      : Date.parse(expiresAt);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : '—';
}

/** One line for the banner: what runs out and when. */
export function warningText(
  product: string,
  state: string,
  days: number | string | null | undefined,
): string {
  const n = Number(days ?? 0);
  return state === 'GracePeriod'
    ? `The ${product} license has expired. It keeps working for ${n} more day${n === 1 ? '' : 's'} (grace period).`
    : `The ${product} license expires in ${n} day${n === 1 ? '' : 's'}.`;
}

/** A license as the banner needs it. */
interface Warnable {
  state: string;
  daysRemaining?: number | string | null;
  graceDaysRemaining?: number | string | null;
}

/**
 * The banner's lines: the portal (`portal`, daph unless renamed) and fbmcp-c in their warning windows, then how many agents run a module
 * that is expiring, in grace, or refused.
 */
export function licenseWarnings(
  daph: Warnable | null,
  server: Licenses | null,
  portal = 'daph',
): string[] {
  const lines: string[] = [];
  const add = (product: string, l: Warnable | null | undefined) => {
    if (l && needsWarning(l.state)) {
      lines.push(
        warningText(
          product,
          l.state,
          l.state === 'GracePeriod' ? l.graceDaysRemaining : l.daysRemaining,
        ),
      );
    }
  };
  add(portal, daph);
  add('fbmcp-c', server?.fbmcpC);
  const agents = (server?.agents ?? []).filter(
    (a) =>
      !a.disabled &&
      ([a.licenses?.fbmcpW, a.licenses?.fbme, a.licenses?.fbmp, a.licenses?.fbmdr].some(
        (m) => m?.state && m.state !== 'Valid',
      ) ||
        // Only workflows that read an API or a database need these two: having none is fine.
        [a.licenses?.fbma, a.licenses?.fbmq].some(
          (m) => m?.state && m.state !== 'Valid' && m.state !== 'Missing',
        )),
  ).length;
  if (agents > 0) {
    lines.push(
      `${agents} agent${agents === 1 ? ' has' : 's have'} a license that needs attention.`,
    );
  }
  return lines;
}

@Component({
  selector: 'app-license-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="pill" [attr.data-tone]="s().tone"
    ><span class="d"></span>{{ s().label }}</span
  >`,
  // The same pill as the runs' status.
  styles: `
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 1px 9px 1px 7px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-pill);
      font-size: var(--fs-xs);
      white-space: nowrap;
    }
    .d {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    [data-tone='ok'] .d {
      background: var(--ok);
    }
    [data-tone='warn'] .d {
      background: var(--warn);
    }
    [data-tone='bad'] .d {
      background: var(--danger);
    }
    [data-tone='bad'] {
      color: var(--danger);
    }
  `,
})
export class LicenseStatePill {
  readonly state = input<string | null | undefined>(null);
  protected readonly s = computed(() => licenseState(this.state()));
}
