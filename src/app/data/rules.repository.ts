// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  getRuleDurations,
  GetRuleDurations$Params,
  getRuleHistogram,
  GetRuleHistogram$Params,
  getRuleTotals,
  GetRuleTotals$Params,
  listRules,
} from '../api/generated/functions';
import type { Rule, RuleDurationSeries, RuleTotal } from '../data/models/rules';
import { Histogram, toHistogram } from './histogram';
import { RequestCache } from './request-cache';

/** Workflow rules and their results. */
@Injectable({ providedIn: 'root' })
export class RulesRepository {
  private readonly api = inject(Api);
  private readonly cache = inject(RequestCache);

  /** The rules of a workflow's latest revision (or of all workflows), plus rules that only have results. */
  rules(workflow?: string): Promise<Rule[]> {
    return this.cache.read('rules:' + (workflow ?? ''), () =>
      this.api.invoke(listRules, workflow ? { workflow } : {}),
    );
  }

  /** Rule instances and durations per rule, and per day, terminal or outcome when `By` names them. */
  ruleTotals(params: GetRuleTotals$Params): Promise<RuleTotal[]> {
    return this.cache.read('ruleTotals:' + JSON.stringify(params), () =>
      this.api.invoke(getRuleTotals, params),
    );
  }

  /** Rule instances per time bucket (at least a minute wide), split by outcome or terminal. */
  ruleHistogram(params: GetRuleHistogram$Params): Promise<Histogram> {
    return this.cache.read('ruleHist:' + JSON.stringify(params), () =>
      this.api.invoke(getRuleHistogram, params).then(toHistogram),
    );
  }

  /** Rule duration statistics per time bucket. */
  ruleDurations(params: GetRuleDurations$Params): Promise<RuleDurationSeries> {
    return this.cache.read('ruleDur:' + JSON.stringify(params), () =>
      this.api.invoke(getRuleDurations, params),
    );
  }
}
