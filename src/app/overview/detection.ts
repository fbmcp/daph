// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  AGENT_STALE_SECONDS,
  BASELINE_DAYS,
  DEFAULT_THRESHOLDS,
  MAX_ITEMS,
  TERMINAL_SHARE,
  THRESHOLD_FIELDS,
  Thresholds,
} from './attention';

/**
 * Everything that decides what the portal calls unusual, in one object: the Overview's thresholds, the usual-day
 * window, how long an agent or run may be silent, and the sizes of the lists. fbmcp-c stores the portal-wide values
 * (`/settings/detection`) and answers with its own defaults, which are the ones below.
 */
export interface Detection extends Thresholds {
  /** A spike is "mostly" one terminal when that terminal holds more than this share of the extra events. */
  terminalShare: number;
  /** The usual day is the average of this many whole UTC days. */
  baselineDays: number;
  /** An enabled agent unseen for this long counts as offline. */
  agentStaleMinutes: number;
  /** An unfinished run that sent nothing for this long is not going on. */
  runSilenceMinutes: number;
  /** The most items "needs attention" lists. */
  overviewMaxItems: number;
  /** Monitoring: a source is quiet when its usual day has at least this many events… */
  quietMinUsual: number;
  /** …and the last 24 hours hold at most this share of them. */
  quietShare: number;
  subsystemLimit: number;
  facetLimit: number;
  ruleBuckets: number;
  /** A heatmap bucket shorter than a day needs at least this many extra events. */
  heatMinExtraFloor: number;
  /** Data whose newest event is at most this old counts as live. */
  liveSlackMinutes: number;
}

export const DEFAULT_DETECTION: Detection = {
  ...DEFAULT_THRESHOLDS,
  terminalShare: TERMINAL_SHARE,
  baselineDays: BASELINE_DAYS,
  agentStaleMinutes: AGENT_STALE_SECONDS / 60,
  runSilenceMinutes: 10,
  overviewMaxItems: MAX_ITEMS,
  quietMinUsual: 200,
  quietShare: 0.1,
  subsystemLimit: 25,
  facetLimit: 30,
  ruleBuckets: 120,
  heatMinExtraFloor: 5,
  liveSlackMinutes: 60,
};

/** The defaults with the values in `overrides` on top; values that are not numbers are ignored. */
export function detectionOf(overrides: object | null | undefined): Detection {
  const out = { ...DEFAULT_DETECTION };
  for (const [k, v] of Object.entries(overrides ?? {})) {
    if (k in out && typeof v === 'number' && Number.isFinite(v)) out[k as keyof Detection] = v;
  }
  return out;
}

/** The thresholds part of `d`, for `resolveThresholds`. */
export function thresholdsIn(d: Detection): Thresholds {
  return {
    eventsRatio: d.eventsRatio,
    eventsMinExtra: d.eventsMinExtra,
    terminalRatio: d.terminalRatio,
    terminalMinExtra: d.terminalMinExtra,
    failRatio: d.failRatio,
    failMin: d.failMin,
    slowRatio: d.slowRatio,
    slowMin: d.slowMin,
  };
}

export interface DetectionField {
  key: keyof Detection;
  label: string;
  hint: string;
  unit?: string;
  /** The range fbmcp-c accepts. */
  min: number;
  max: number;
  /** Whole numbers only. */
  whole?: boolean;
}

export interface DetectionGroup {
  id: string;
  title: string;
  intro: string;
  fields: readonly DetectionField[];
}

const thresholdField = (key: keyof Thresholds): DetectionField => {
  const f = THRESHOLD_FIELDS.find((x) => x.key === key)!;
  return { key, label: f.label, hint: f.hint, min: f.min, max: key.endsWith('Ratio') ? 1000 : 1e9 };
};

/** The settings by group, in the order the Detection page shows them. The ranges are fbmcp-c's. */
export const DETECTION_GROUPS: readonly DetectionGroup[] = [
  {
    id: 'events',
    title: 'Events',
    intro: 'When a workflow has far more events in the last 24 hours than on a usual day.',
    fields: [thresholdField('eventsRatio'), thresholdField('eventsMinExtra')],
  },
  {
    id: 'terminals',
    title: 'Terminals',
    intro: 'When one terminal stands out against its own usual day.',
    fields: [
      thresholdField('terminalRatio'),
      thresholdField('terminalMinExtra'),
      {
        key: 'terminalShare',
        label: 'Terminal: share of the extra events',
        hint: 'A spike is named after a terminal when it holds more than this share of the extra events (0 to 1).',
        min: 0,
        max: 1,
      },
    ],
  },
  {
    id: 'flows',
    title: 'Flows',
    intro: 'When a rule fails more often, or takes longer, than usual.',
    fields: [
      thresholdField('failRatio'),
      thresholdField('failMin'),
      thresholdField('slowRatio'),
      thresholdField('slowMin'),
    ],
  },
  {
    id: 'usual',
    title: 'The usual day',
    intro: 'What "usual" is measured against.',
    fields: [
      {
        key: 'baselineDays',
        label: 'Days that make the usual day',
        hint: 'The usual day is the average of this many whole UTC days before today.',
        unit: 'days',
        min: 1,
        max: 90,
        whole: true,
      },
    ],
  },
  {
    id: 'agents-runs',
    title: 'Agents and runs',
    intro: 'When silence means something stopped.',
    fields: [
      {
        key: 'agentStaleMinutes',
        label: 'Agent counts as offline after',
        hint: 'An enabled agent not seen for this long is offline.',
        unit: 'minutes',
        min: 1,
        max: 1440,
        whole: true,
      },
      {
        key: 'runSilenceMinutes',
        label: 'Run counts as stopped after',
        hint: 'An unfinished run that sent nothing for this long is not going on.',
        unit: 'minutes',
        min: 1,
        max: 1440,
        whole: true,
      },
    ],
  },
  {
    id: 'overview',
    title: 'Overview',
    intro: 'The "needs attention" list.',
    fields: [
      {
        key: 'overviewMaxItems',
        label: 'Most items listed',
        hint: 'The list shows the worst first, this many at most.',
        min: 1,
        max: 50,
        whole: true,
      },
    ],
  },
  {
    id: 'monitoring',
    title: 'Monitoring',
    intro: 'The Monitoring dashboard.',
    fields: [
      {
        key: 'quietMinUsual',
        label: 'Quiet source: usual events at least',
        hint: 'A source can only be quiet when its usual day has at least this many events.',
        min: 0,
        max: 1e9,
      },
      {
        key: 'quietShare',
        label: 'Quiet source: share of its usual day',
        hint: 'A source is quiet when the last 24 hours hold at most this share of its usual day (0 to 1).',
        min: 0,
        max: 1,
      },
      {
        key: 'subsystemLimit',
        label: 'Most subsystems listed',
        hint: 'The subsystem breakdown lists this many at most.',
        min: 1,
        max: 200,
        whole: true,
      },
      {
        key: 'facetLimit',
        label: 'Most facet values listed',
        hint: 'Each facet breakdown lists this many values at most.',
        min: 1,
        max: 200,
        whole: true,
      },
      {
        key: 'ruleBuckets',
        label: 'Most time buckets in rule charts',
        hint: 'More buckets draw finer charts and read more data.',
        min: 10,
        max: 500,
        whole: true,
      },
    ],
  },
  {
    id: 'charts',
    title: 'Charts and live data',
    intro: 'Heatmaps, and when data counts as live.',
    fields: [
      {
        key: 'heatMinExtraFloor',
        label: 'Heatmap: fewest extra events',
        hint: 'A bucket shorter than a day needs at least this many extra events to be colored.',
        min: 0,
        max: 1e6,
      },
      {
        key: 'liveSlackMinutes',
        label: 'Data counts as live when newer than',
        hint: 'Older data (a stopped feed, an archive) moves the pages\' "now" to the end of that data.',
        unit: 'minutes',
        min: 1,
        max: 10080,
        whole: true,
      },
    ],
  },
];

/** Every field, flat. */
export const DETECTION_FIELDS: readonly DetectionField[] = DETECTION_GROUPS.flatMap(
  (g) => g.fields,
);
