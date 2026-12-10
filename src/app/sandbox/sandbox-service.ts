// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, signal } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { Api } from '../api/generated/api';
import { getSandboxStatus } from '../api/generated/functions';
import { AuthApi } from '../auth-api/auth-api';
import { getMe } from '../auth-api/generated/functions';
import { SandboxStatusDto } from '../api/generated/models';

/** A config handed to the sandbox from Settings: the workflow it came from, its revision and its text. */
export interface SandboxHandoff {
  workflowId: string;
  revision: number | string;
  eTag: string;
  /** The text in the editor, edits included. */
  text: string;
  /** The revision's text as stored: what "Save" compares with. */
  savedText: string;
}

/**
 * The sandbox's state that outlives its page: whether this user may use it, and a config handed over by a
 * "Test" button. Kept in memory only (never the URL or local storage): a refresh drops it, as the plan accepts.
 */
@Injectable({ providedIn: 'root' })
export class SandboxService {
  private readonly api = inject(Api);
  private readonly auth = inject(AuthApi);
  private roles?: Promise<string[] | null>;
  private loading?: Promise<void>;

  /** Whether the user is an operator or admin (fbmcp-c's operator policy); null until known. */
  readonly permitted = signal<boolean | null>(null);
  /** The server's answer: whether the sandbox can run and its limits. Null before it came or when it failed. */
  readonly status = signal<SandboxStatusDto | null>(null);
  /** The status call ended without an answer (the page says so). */
  readonly statusFailed = signal(false);
  /** The user may open the sandbox page (the page says why it cannot run, if it cannot). */
  readonly visible = computed(() => this.permitted() === true);
  /** The sandbox can run now: the user may and the server has it on. */
  readonly runnable = computed(() => this.visible() && this.status()?.available === true);

  private handoff: SandboxHandoff | null = null;

  /**
   * Learns the user's roles once, then (for operators) loads the status once; later calls share it. `force` asks
   * for the status again (the page does on open). A failed roles call is asked again next time.
   */
  async check(force = false): Promise<void> {
    this.roles ??= this.auth.invoke(getMe).then(
      (me) => me.roles,
      () => {
        this.roles = undefined;
        return null;
      },
    );
    const roles = await this.roles;
    if (roles === null) return;
    const may = roles.includes('operator') || roles.includes('admin');
    this.permitted.set(may);
    if (!may) return;
    if (!this.loading || force) {
      this.loading = this.api
        .invoke(getSandboxStatus)
        .then((st) => {
          this.status.set(st);
          this.statusFailed.set(false);
        })
        .catch(() => {
          this.status.set(null);
          this.statusFailed.set(true);
          this.loading = undefined;
        });
    }
    return this.loading;
  }

  /** Hands a config to the sandbox page, which takes it once. */
  give(h: SandboxHandoff): void {
    this.handoff = h;
  }

  take(): SandboxHandoff | null {
    const h = this.handoff;
    this.handoff = null;
    return h;
  }
}

/** Asks before leaving a sandbox with edits, logs or a result: none of them is stored anywhere. */
export const sandboxLeaveGuard: CanDeactivateFn<{ hasUnsaved(): boolean }> = (page) =>
  !page.hasUnsaved() ||
  confirm('Leave the sandbox? Its config edits, input and result are not stored anywhere.');
