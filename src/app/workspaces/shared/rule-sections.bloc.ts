// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import { Access } from '../../core/access';
import type { Rule } from '../../data/models/rules';
import { RequestCache } from '../../data/request-cache';
import { RulesRepository } from '../../data/rules.repository';
import { RuleEditor } from '../../rules/rule-editor';
import { loaded, sameRequest } from './query-read';
import { ruleWorkflowIds, type WorkspaceDef } from './workspace-resolver';

export type RuleSectionsEvent =
  | { type: 'opened'; workspace: WorkspaceDef }
  | { type: 'addPressed' }
  | { type: 'editPressed'; rule: Rule };

export interface RuleSectionsState {
  workspace: WorkspaceDef | null;
}

/** The rules of a workspace's workflows, as they are configured now. Each one draws its own section. */
@Injectable()
export class RuleSectionsBloc extends Bloc<RuleSectionsEvent, RuleSectionsState> {
  private readonly repo = inject(RulesRepository);
  private readonly cache = inject(RequestCache);
  private readonly editor = inject(RuleEditor);

  private readonly access = inject(Access);
  /** A rule is part of a workflow, so only admins add and change rules. */
  readonly canChange = computed(() => this.access.may('workflows.manage'));

  private readonly workflowIds = computed(
    () => {
      const ws = this.state().workspace;
      return ws ? ruleWorkflowIds(ws) : [];
    },
    { equal: sameRequest },
  );
  private readonly list = loaded(
    resource({
      params: () => ({ v: this.cache.version(), ids: this.workflowIds() }),
      loader: async ({ params }) =>
        params.ids.length
          ? (await this.repo.rules()).filter((r) => r.inConfig && params.ids.includes(r.workflow))
          : [],
    }),
  );
  readonly failed = this.list.failed;
  private readonly all = computed(() => this.list.value() ?? [], { equal: sameRequest });
  readonly rules = computed(() => this.all().filter((r) => r.display.show !== 'never'));
  /** Rules kept off the dashboard, so whoever may change them can find them. */
  readonly hidden = computed(() => this.all().filter((r) => r.display.show === 'never'));

  constructor() {
    super({ workspace: null });
  }

  protected reduce(state: RuleSectionsState, event: RuleSectionsEvent): RuleSectionsState {
    return event.type !== 'opened' || event.workspace === state.workspace
      ? state
      : { workspace: event.workspace };
  }

  protected override handle(event: RuleSectionsEvent): void {
    if (event.type === 'addPressed') this.editor.open();
    if (event.type === 'editPressed')
      this.editor.open({ edit: { workflow: event.rule.workflow, name: event.rule.name } });
  }
}
