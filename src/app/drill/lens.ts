/**
 * What "Break down by" can be. Sources, categories, rules, outcomes and a dataset's dimensions are all the same
 * question ("where is it?"), so one selector offers them, built from the workflows in view.
 */
export type LensKind = 'source' | 'category' | 'rule' | 'outcome' | 'dimension';
