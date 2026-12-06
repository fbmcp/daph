// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { CreateWorkRequest, RunDto, RunEventDto, WorkItemDto } from '../api/generated/models';

/*
 * Work items and their runs, simulated from the time they were created: an agent claims a pending
 * item after a few seconds, the run reports its stages and files, then its result. Every read
 * computes the state for "now", so the list, the detail page and the streams always agree.
 */

interface Sim {
  workId: string;
  workflowId: string;
  revision: number | null;
  archives: string[];
  setNames: string[];
  targetAgentId: string | null;
  requestId: string | null;
  requestedBy: string;
  created: number; // ms
  /** The claim delay and run length, ms. */
  claimAfter: number;
  runFor: number;
  outcome: 'succeeded' | 'partiallySucceeded' | 'failed' | 'abandoned';
  cancelledAt: number | null;
  runId: string;
  agent: string;
}

const AGENTS = ['agent-1', 'agent-2', 'agent-3', 'agent-5'];
const sims: Sim[] = [];
let counter = 0;

function ulid(t: number): string {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let time = '';
  let n = t;
  for (let i = 0; i < 10; i++) {
    time = alphabet[n % 32] + time;
    n = Math.floor(n / 32);
  }
  let rand = '';
  for (let i = 0; i < 16; i++) rand += alphabet[(counter * 7 + i * 13 + t) % 32];
  counter++;
  return time + rand;
}

function add(
  req: CreateWorkRequest,
  created: number,
  outcome: Sim['outcome'],
  by = 'ops.maria',
): Sim {
  const s: Sim = {
    workId: ulid(created),
    workflowId: req.workflowId,
    revision: req.revision === null || req.revision === undefined ? null : Number(req.revision),
    archives: req.archives,
    setNames: (req.sets ?? []).map((x) => x.split('=')[0]),
    targetAgentId: req.targetAgentId ?? null,
    requestId: req.requestId ?? null,
    requestedBy: by,
    created,
    claimAfter: 2500 + (counter % 3) * 1000,
    runFor: 6000 + req.archives.length * 2500,
    outcome,
    cancelledAt: null,
    runId: ulid(created + 1),
    agent: req.targetAgentId ?? AGENTS[counter % AGENTS.length],
  };
  sims.unshift(s);
  return s;
}

// A little history, so the list is not empty.
const now0 = Date.now();
const MIN = 60_000;
for (const [ago, wf, outcome, n] of [
  [400, 'atm-errors', 'succeeded', 3],
  [260, 'network-timeouts', 'partiallySucceeded', 2],
  [190, 'printer-faults', 'abandoned', 1],
  [95, 'atm-errors', 'failed', 1],
  [30, 'network-timeouts', 'succeeded', 4],
] as const) {
  add(
    {
      workflowId: wf,
      revision: 3,
      archives: Array.from({ length: n }, (_, i) => `/data/in/T-00${i + 1}_20261130.zip`),
    },
    now0 - ago * MIN,
    outcome,
    ago > 200 ? 'ops.nikos' : 'ops.maria',
  );
}

export function createWork(req: CreateWorkRequest): WorkItemDto {
  const existing = req.requestId ? sims.find((s) => s.requestId === req.requestId) : undefined;
  return item(
    existing ?? add(req, Date.now(), Math.random() < 0.85 ? 'succeeded' : 'partiallySucceeded'),
  );
}

export function cancelWork(workId: string): WorkItemDto | null {
  const s = sims.find((x) => x.workId === workId);
  if (!s) return null;
  const st = status(s, Date.now());
  if (st === 'pending' || st === 'claimed') s.cancelledAt = Date.now();
  return item(s);
}

export function retryWork(workId: string): WorkItemDto | null {
  const s = sims.find((x) => x.workId === workId);
  if (!s) return null;
  const st = status(s, Date.now());
  if (st !== 'abandoned' && st !== 'cancelled') return null;
  return item(
    add(
      {
        workflowId: s.workflowId,
        revision: s.revision,
        archives: s.archives,
        targetAgentId: s.targetAgentId,
      },
      Date.now(),
      'succeeded',
    ),
  );
}

export function listWork(statusFilter?: string, workflowId?: string): WorkItemDto[] {
  return sims
    .map((s) => item(s))
    .filter(
      (w) =>
        (!statusFilter || w.status === statusFilter) &&
        (!workflowId || w.workflowId === workflowId),
    );
}

export function getWork(workId: string): WorkItemDto | null {
  const s = sims.find((x) => x.workId === workId);
  return s ? item(s) : null;
}

export function getRun(runId: string): RunDto | null {
  const s = sims.find((x) => x.runId === runId);
  if (!s) return null;
  const now = Date.now();
  const events = runEvents(s, now);
  if (events.length === 0) return null;
  const last = events.at(-1)!;
  const result = events.find((e) => e.type === 'run.result');
  return {
    runId: s.runId,
    origin: 'work',
    workId: s.workId,
    cycleId: null,
    agentId: s.agent,
    workflowId: s.workflowId,
    revision: s.revision,
    configHash: 'sha256:5f0c…',
    status: result ? String((result.data as Record<string, unknown>)['status']) : 'running',
    createdAt: events[0].time,
    firstEventAt: events[0].time,
    lastEventAt: last.time,
    lastSeq: last.seq,
    finishedAt: result?.time ?? null,
    rowCount: s.archives.length * 1840,
  };
}

/** Every run so far, newest first, for the history list. */
export function listRuns(workflowId?: string, agentId?: string): RunDto[] {
  return sims
    .map((s) => getRun(s.runId))
    .filter(
      (r): r is RunDto =>
        r !== null &&
        (!workflowId || r.workflowId === workflowId) &&
        (!agentId || r.agentId === agentId),
    );
}

/** The run's result as the agent reported it (null while it runs), for `GET /runs/{id}`. */
export function resultOf(runId: string): Record<string, unknown> | null {
  const s = sims.find((x) => x.runId === runId);
  if (!s) return null;
  const done = runEvents(s, Date.now()).find((e) => e.type === 'run.result');
  return done ? (done.data as Record<string, unknown>) : null;
}

export function eventsOf(runId: string, afterSeq = 0): RunEventDto[] | null {
  const s = sims.find((x) => x.runId === runId);
  return s ? runEvents(s, Date.now()).filter((e) => Number(e.seq) > afterSeq) : null;
}

function status(s: Sim, now: number): string {
  const t = now - s.created;
  if (s.cancelledAt !== null && (s.cancelledAt - s.created < s.claimAfter || t < s.claimAfter))
    return 'cancelled';
  if (t < s.claimAfter) return 'pending';
  if (s.cancelledAt !== null) return now - s.cancelledAt > 2000 ? 'cancelled' : 'claimed';
  if (s.outcome === 'abandoned' && t >= s.claimAfter + s.runFor / 2) return 'abandoned';
  if (t < s.claimAfter + s.runFor) return 'claimed';
  return 'finished';
}

function item(s: Sim): WorkItemDto {
  const now = Date.now();
  const st = status(s, now);
  const claimed =
    st !== 'pending' && !(st === 'cancelled' && (s.cancelledAt ?? 0) - s.created < s.claimAfter);
  const end =
    st === 'finished'
      ? s.created + s.claimAfter + s.runFor
      : st === 'cancelled'
        ? Math.max(s.cancelledAt ?? 0, s.created)
        : st === 'abandoned'
          ? s.created + s.claimAfter + s.runFor / 2
          : null;
  const updated = end ?? (claimed ? s.created + s.claimAfter : s.created);
  return {
    workId: s.workId,
    workflowId: s.workflowId,
    revision: s.revision,
    archives: s.archives,
    setNames: s.setNames,
    targetAgentId: s.targetAgentId,
    offeredTo: s.targetAgentId,
    requestId: s.requestId,
    requestedBy: s.requestedBy,
    status: st,
    attempts: claimed ? 1 : 0,
    maxAttempts: 3,
    cancelRequested: s.cancelledAt !== null,
    claimedBy: claimed ? s.agent : null,
    claimedAt: claimed ? new Date(s.created + s.claimAfter).toISOString() : null,
    leaseExpiresAt: st === 'claimed' ? new Date(now + 60_000).toISOString() : null,
    runId: claimed ? s.runId : null,
    resultStatus:
      st === 'finished' ? s.outcome : st === 'cancelled' && claimed ? 'cancelled' : null,
    createdAt: new Date(s.created).toISOString(),
    updatedAt: new Date(updated).toISOString(),
    finishedAt: end === null ? null : new Date(end).toISOString(),
  };
}

/** The run's events up to now: start, each archive's checks, stages, files, then the result. */
function runEvents(s: Sim, now: number): RunEventDto[] {
  const start = s.created + s.claimAfter;
  const stop =
    s.cancelledAt !== null
      ? Math.max(start, s.cancelledAt + 1500)
      : s.outcome === 'abandoned'
        ? start + s.runFor / 2
        : start + s.runFor;
  const all: { at: number; type: string; data: Record<string, unknown> }[] = [];
  all.push({
    at: start,
    type: 'run.started',
    data: { workflowId: s.workflowId, archives: s.archives, instanceId: s.agent },
  });
  s.archives.forEach((a, i) => {
    const t = start + 400 + i * 300;
    all.push({
      at: t,
      type: 'archive.checked',
      data: { path: a, sha256: 'b1946ac9…', size: 18_400_000 + i * 913_000 },
    });
    all.push({
      at: t + 100,
      type: 'terminal.resolved',
      data: { archive: a, terminal: a.match(/T-\d+/)?.[0] ?? '' },
    });
  });
  const stageStart = start + 600 + s.archives.length * 300;
  all.push({ at: stageStart, type: 'stage.started', data: { stage: 'extract' } });
  // The agent's own process, sampled every 1.5 s while it works (cpu and memory climb, then settle).
  for (let t = start + 1500, i = 0; t < start + s.runFor - 400; t += 1500, i++) {
    all.push({
      at: t,
      type: 'run.resources',
      data: {
        cpuPct: Math.round(30 + 45 * Math.abs(Math.sin(i * 0.9 + s.archives.length))),
        ramBytes: (380 + Math.min(i, 8) * 55 + s.archives.length * 20) * 1024 * 1024,
      },
    });
  }
  const files = s.archives.length * 4;
  const span = start + s.runFor - 1500 - stageStart;
  for (let i = 0; i < files; i++) {
    all.push({
      at: stageStart + ((i + 1) / files) * span,
      type: 'file.finished',
      data: {
        archive: s.archives[Math.floor(i / 4)],
        path: `logs/app.${i % 4}.log`,
        recordsSeen: 22_000 + i * 731,
        recordsMatched: 380 + ((i * 97) % 220),
      },
    });
  }
  all.push({ at: start + s.runFor - 1200, type: 'stage.finished', data: { stage: 'extract' } });
  all.push({
    at: start + s.runFor - 900,
    type: 'stage.finished',
    data: { stage: 'report', rowsOut: s.archives.length * 1840, rowsRejected: 0 },
  });
  const status = s.cancelledAt !== null ? 'cancelled' : s.outcome;
  all.push({ at: start + s.runFor - 400, type: 'run.finished', data: { status } });
  all.push({
    at: start + s.runFor,
    type: 'run.result',
    data: {
      status,
      rowsOut: s.archives.length * 1840,
      // What the agent measured about itself (docs/features/runs.md, "Run statistics").
      stats: {
        files,
        records: Array.from({ length: files }, (_, i) => 22_000 + i * 731).reduce(
          (a, b) => a + b,
          0,
        ),
        bytes: s.archives.reduce((a, _x, i) => a + 18_400_000 + i * 913_000, 0),
        rows: s.archives.length * 1840,
        rejected: 0,
      },
      summary: [{ group: { terminal: 'T-001', day: '2026-11-30' }, matched: 1840 }],
    },
  });
  const cut = Math.min(now, stop);
  const kept = all.filter(
    (e) => e.at <= cut || (s.cancelledAt !== null && e.type === 'run.result' && now >= stop),
  );
  if (s.cancelledAt !== null && now >= stop) {
    const result = kept.find((e) => e.type === 'run.result');
    if (!result)
      kept.push({ at: stop, type: 'run.result', data: { status: 'cancelled', rowsOut: 0 } });
  }
  if (s.outcome === 'abandoned')
    return withSeq(kept.filter((e) => e.type !== 'run.result' && e.type !== 'run.finished'));
  return withSeq(kept.sort((a, b) => a.at - b.at));
}

function withSeq(
  list: { at: number; type: string; data: Record<string, unknown> }[],
): RunEventDto[] {
  return list.map((e, i) => ({
    seq: i + 1,
    type: e.type,
    time: new Date(e.at).toISOString(),
    data: e.data as RunEventDto['data'],
  }));
}
