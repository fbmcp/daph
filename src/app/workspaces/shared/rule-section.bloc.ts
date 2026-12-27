// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import type { Rule, RuleCase } from '../../data/models/rules';
import { RequestCache } from '../../data/request-cache';
import { RulesRepository } from '../../data/rules.repository';
import { DrillContext, type DrillRange } from './drill-context';
import { loaded, sameRequest } from './query-read';
import {
  caseLength,
  caseValues,
  changeRows,
  groupRows,
  impactText,
  isShown,
  lanes,
  layoutOf,
  ruleAnswer,
  ruleFilters,
  timeText,
  trendChart,
} from './rule-view';

/** Cases asked for: enough for the timeline; the table shows a few at a time. */
const MAX_ITEMS = 500;
const MAX_GROUPS = 50;
const MAX_LANES = 12;
const FEW_ROWS = 10;
const MORE = 25;

export type RuleSectionEvent =
  | { type: 'opened'; rule: Rule; defaultRange: DrillRange; entityField: string | null }
  | { type: 'casesToggled' }
  | { type: 'moreCases' }
  | { type: 'allGroupsToggled' }
  | { type: 'casePicked'; item: RuleCase }
  | { type: 'groupPicked'; key: string | null }
  | { type: 'rangePicked'; from: number; to: number };

export interface RuleSectionState {
  rule: Rule | null;
  defaultRange: DrillRange;
  /** The field the dashboard's picked entity is a value of; null when it is not a field. */
  entityField: string | null;
  cases: boolean;
  shown: number;
  allGroups: boolean;
}

/** One rule over the dashboard's period and filters. The period, the filters and the open row are the URL's. */
@Injectable()
export class RuleSectionBloc extends Bloc<RuleSectionEvent, RuleSectionState> {
  private readonly rules = inject(RulesRepository);
  private readonly cache = inject(RequestCache);
  private readonly drill = inject(DrillContext);

  readonly rule = computed(() => this.state().rule);
  private readonly bounds = computed(() => this.drill.bounds(this.state().defaultRange));
  private readonly filters = computed(() => {
    const rule = this.rule();
    const { entity, filters } = this.drill.state();
    const field = this.state().entityField;
    return rule
      ? ruleFilters(rule, filters, entity ? { field: field ?? 'entity', value: entity } : null)
      : { apply: [], ignored: [] };
  });
  /** Filters of the dashboard that this rule's cases have no field for. */
  readonly ignored = computed(() => this.filters().ignored);

  private readonly request = computed(
    () => {
      const rule = this.rule();
      if (!rule) return null;
      const where = this.filters().apply.map(({ workflow: _, ...f }) => f);
      return {
        Workflow: rule.workflow,
        Rule: rule.name,
        From: this.bounds().fromIso,
        To: this.bounds().toIso,
        Filters: where.length ? JSON.stringify(where) : undefined,
        Items: MAX_ITEMS,
        Groups: MAX_GROUPS,
      };
    },
    { equal: sameRequest },
  );
  private readonly answer = loaded(
    resource({
      params: () => {
        const request = this.request();
        return request ? { v: this.cache.version(), request } : undefined;
      },
      loader: ({ params }) => this.rules.ruleResults(params.request),
    }),
  );
  readonly loading = this.answer.loading;
  readonly failed = this.answer.failed;
  readonly result = computed(() => this.answer.value() ?? null);

  /** The rule and what it found, once both are there. */
  private readonly both = computed(() => {
    const rule = this.rule();
    const result = this.result();
    return rule && result ? { rule, result } : null;
  });
  /** False only when the rule is known to have nothing to show: a loading or failed one keeps its place. */
  readonly visible = computed(() => {
    const rule = this.rule();
    if (!rule || rule.display.show === 'never') return false;
    const result = this.result();
    if (!result) return rule.display.show === 'always';
    return isShown(rule.display, result);
  });
  readonly layout = computed(() => {
    const rule = this.rule();
    return rule ? layoutOf(rule.display) : 'periods';
  });
  readonly sentence = computed(() => {
    const b = this.both();
    return b ? ruleAnswer(b.rule, b.result) : '';
  });
  readonly hasCases = computed(() => Number(this.result()?.total.cases ?? 0) > 0);
  readonly lanes = computed(() => {
    const b = this.both();
    return b ? lanes(b.rule, b.result, MAX_LANES) : [];
  });
  readonly axis = computed(() => {
    const b = this.both();
    if (!b?.result.from || !b.result.to) return null;
    return { from: b.result.from.slice(0, 10), to: b.result.to.slice(0, 10) };
  });
  private readonly allGroupRows = computed(() => {
    const b = this.both();
    return b ? groupRows(b.rule.display, b.result) : [];
  });
  private readonly allChangeRows = computed(() => {
    const b = this.both();
    return b ? changeRows(b.result) : [];
  });
  readonly groupRows = computed(() => this.some(this.allGroupRows()));
  readonly changeRows = computed(() => this.some(this.allChangeRows()));
  /** How many groups there are when not all of them show. */
  readonly moreGroups = computed(() => {
    const n = this.layout() === 'change' ? this.allChangeRows().length : this.allGroupRows().length;
    return this.layout() !== 'periods' && this.layout() !== 'trend' && n > FEW_ROWS ? n : 0;
  });
  /** What the picture leaves out: '' when it has every group and every case. */
  readonly part = computed(() => {
    const b = this.both();
    const layout = this.layout();
    if (!b || layout === 'trend') return '';
    const groups = Number(b.result.groupCount);
    const cases = Number(b.result.total.cases);
    const listed = b.result.items.length;
    const said: string[] = [];
    if (layout === 'periods') {
      if (b.rule.display.splitBy && groups > this.lanes().length)
        said.push(`${this.lanes().length} of ${groups.toLocaleString()} groups`);
      if (cases > listed)
        said.push(`the longest ${listed} of ${cases.toLocaleString()} ${b.rule.display.caseMany}`);
    } else if (groups > b.result.groups.length) {
      said.push(`the first ${b.result.groups.length} of ${groups.toLocaleString()} groups`);
    }
    return said.length ? `Shown: ${said.join(', ')}.` : '';
  });
  readonly trend = computed(() => {
    const b = this.both();
    return b ? trendChart(b.rule.display, b.result) : null;
  });

  readonly casesOpen = computed(() => this.state().cases);
  readonly cases = computed(() => {
    const b = this.both();
    if (!b) return [];
    const { impact, outcomes } = b.rule.display;
    return b.result.items.slice(0, this.state().shown).map((c) => ({
      item: c,
      start: timeText(c.start, b.rule),
      group: c.group ?? '',
      length: caseLength(c, b.rule),
      outcome: outcomes[c.outcome]?.label ?? c.outcome,
      impact: impact ? impactText(c.impact, impact.unit) : '',
      values: caseValues(c, b.rule),
      missing: Number(c.missing),
    }));
  });
  readonly caseCount = computed(() => {
    const total = Number(this.result()?.total.cases ?? 0);
    const listed = this.result()?.items.length ?? 0;
    return { total, listed, shown: Math.min(listed, this.state().shown) };
  });

  constructor() {
    super({
      rule: null,
      defaultRange: 'all',
      entityField: null,
      cases: false,
      shown: MORE,
      allGroups: false,
    });
  }

  protected reduce(state: RuleSectionState, event: RuleSectionEvent): RuleSectionState {
    switch (event.type) {
      case 'opened':
        return event.rule === state.rule &&
          event.defaultRange === state.defaultRange &&
          event.entityField === state.entityField
          ? state
          : {
              ...state,
              rule: event.rule,
              defaultRange: event.defaultRange,
              entityField: event.entityField,
            };
      case 'casesToggled':
        return { ...state, cases: !state.cases, shown: MORE };
      case 'moreCases':
        return { ...state, shown: state.shown + MORE };
      case 'allGroupsToggled':
        return { ...state, allGroups: !state.allGroups };
      default:
        return state;
    }
  }

  protected override handle(event: RuleSectionEvent): void {
    switch (event.type) {
      case 'casePicked': {
        // A case found in the log opens its first line; one found in stored values shows its dates.
        const { rowId, start, end } = event.item;
        // The API leaves out what is empty, so a missing row id is as good as null.
        if (rowId != null) this.drill.openRow(String(rowId));
        else if (end) this.drill.zoom(start, end);
        break;
      }
      case 'groupPicked': {
        const splitBy = this.rule()?.display.splitBy;
        if (!splitBy || event.key == null) break;
        const field = splitBy === 'terminal' ? '@source' : splitBy;
        if (field === this.state().entityField) {
          this.drill.setEntity(this.drill.state().entity === event.key ? undefined : event.key);
        } else if (field !== '@source') {
          this.drill.toggleDim(field, event.key);
        }
        break;
      }
      case 'rangePicked':
        this.drill.zoom(
          new Date(event.from * 1000).toISOString(),
          new Date(event.to * 1000).toISOString(),
        );
        break;
    }
  }

  private some<T>(rows: T[]): T[] {
    return this.state().allGroups ? rows : rows.slice(0, FEW_ROWS);
  }
}
