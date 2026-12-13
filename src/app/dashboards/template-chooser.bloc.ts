// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Subject } from 'rxjs';
import { Bloc } from '../core/bloc/bloc';
import { RulesRepository } from '../data/rules.repository';
import { ruleOnly, withRows } from '../core/dataset';
import { WorkflowsRepository } from '../data/workflows.repository';
import { DashboardStore } from './dashboard-store';
import { newTileId, Template, templates } from './spec';

export interface TemplateChooserState {
  creating: boolean;
}

export type TemplateChooserEvent = { type: 'picked'; template: Template } | { type: 'finished' };

@Injectable()
export class TemplateChooserBloc extends Bloc<TemplateChooserEvent, TemplateChooserState> {
  private readonly dashboards = inject(DashboardStore);
  private readonly workflowsRepo = inject(WorkflowsRepository);
  private readonly rulesRepo = inject(RulesRepository);

  /** Fires when the dashboard is made. */
  readonly created = new Subject<void>();

  /** The templates, made from the workflows and their rules. */
  readonly choices = resource({
    loader: async () => {
      const all = await this.workflowsRepo.workflows();
      const wfs = withRows(all)
        .map((w) => w.id)
        .sort();
      const ruleSets = ruleOnly(all)
        .map((w) => w.id)
        .sort();
      const rules = await this.rulesRepo.rules().catch(() => []);
      return templates(wfs, rules, ruleSets);
    },
  });

  constructor() {
    super({ creating: false });
  }

  /** A second pick while one is being made does nothing. */
  override add(event: TemplateChooserEvent): void {
    if (event.type === 'picked' && this.state().creating) return;
    super.add(event);
  }

  protected reduce(
    _state: TemplateChooserState,
    event: TemplateChooserEvent,
  ): TemplateChooserState {
    return { creating: event.type === 'picked' };
  }

  protected override handle(event: TemplateChooserEvent): void {
    if (event.type === 'picked') void this.create(event.template);
  }

  /** Makes a dashboard from a template, with its own tile ids. */
  private async create(t: Template): Promise<void> {
    const n = this.dashboards.list().length + 1;
    const title = t.id === 'blank' ? (n === 1 ? 'My dashboard' : `Dashboard ${n}`) : t.title;
    const tiles = t.tiles.map((x) => ({ id: newTileId(), spec: x.spec, width: x.width }));
    const made = await this.dashboards.create(title, tiles);
    this.add({ type: 'finished' });
    if (made) this.created.next();
  }
}
