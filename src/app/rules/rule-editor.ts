// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, signal } from '@angular/core';
import { problemMessage } from '../data/problem';
import { RequestCache } from '../data/request-cache';
import { WorkflowsRepository } from '../data/workflows.repository';
import type { RuleDraft } from './rule-draft';
import { withoutRule, withRule } from './rule-draft';

/** What the form opens with: a rule to change, or a draft to begin from. Both empty: a new rule. */
export interface RuleTask {
  edit?: { workflow: string; name: string };
  draft?: RuleDraft;
}

const REASONS = {
  403: 'Only operators and admins can change rules.',
  404: 'There is no such workflow any more.',
  412: 'Someone else kept changing this workflow while it was being saved. Try again.',
};

/**
 * Opens the rule form, and changes the rules of a workflow's config. A change is a new revision made from the newest one,
 * so another person's save is never overwritten.
 */
@Injectable({ providedIn: 'root' })
export class RuleEditor {
  private readonly repo = inject(WorkflowsRepository);
  private readonly cache = inject(RequestCache);

  /** The open form's task; null while it is closed. */
  readonly task = signal<RuleTask | null>(null);

  open(task: RuleTask = {}): void {
    this.task.set(task);
  }

  close(): void {
    this.task.set(null);
  }

  /** Rejects with a message the user can read. */
  async save(draft: RuleDraft): Promise<void> {
    await this.change(draft.workflow, (config) => withRule(config, draft).config, 'saved');
  }

  /** Takes the rule out of the config. What it found stays stored, and no dashboard shows it. */
  async remove(workflow: string, name: string): Promise<void> {
    await this.change(workflow, (config) => withoutRule(config, name), 'deleted');
  }

  private async change(
    workflow: string,
    edit: Parameters<WorkflowsRepository['editConfig']>[1],
    done: string,
  ): Promise<void> {
    try {
      await this.repo.editConfig(workflow, edit);
    } catch (e) {
      throw new Error(problemMessage(e, `The rule could not be ${done}.`, REASONS));
    }
    // The dashboards and the alerts read the rules again.
    this.cache.invalidate();
  }
}
