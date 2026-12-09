import {
  allRecords,
  datasetOf,
  personalFields,
  plural,
  snapshotLine,
  sourceLabel,
} from './dataset';

describe('dataset', () => {
  const kyc = datasetOf({
    dataset: {
      shape: 'records',
      key: 'student_id',
      fields: { student_id: 'id', school: 'dimension', name: 'personal', email: 'personal' },
      source: { label: 'School' },
    },
  });
  const atm = datasetOf({ dataset: null });

  it('reads a records dataset', () => {
    expect(kyc.shape).toBe('records');
    expect(kyc.key).toBe('student_id');
    expect(kyc.sourceLabel).toBe('School');
  });

  it('treats a workflow without a dataset as events', () => {
    expect(atm).toEqual({
      shape: 'events',
      mode: 'append',
      key: undefined,
      fields: {},
      sourceLabel: undefined,
      views: [],
    });
  });

  it('keeps the views that are objects', () => {
    const d = datasetOf({
      dataset: { views: [{ kind: 'measures', title: 'Rows' }, 'chart', null] },
    });
    expect(d.views).toEqual([{ kind: 'measures', title: 'Rows' }]);
  });

  it('drops the time axis only when every picked workflow is records', () => {
    expect(allRecords([kyc])).toBe(true);
    expect(allRecords([kyc, atm])).toBe(false);
    expect(allRecords([])).toBe(false);
  });

  it('uses the shared source label, else Source', () => {
    expect(sourceLabel([kyc])).toBe('School');
    expect(sourceLabel([kyc, atm])).toBe('Source');
    expect(sourceLabel([atm])).toBe('Source');
  });

  it('collects personal fields', () => {
    expect([...personalFields([kyc, atm])].sort()).toEqual(['email', 'name']);
  });

  it('says when a snapshot workflow was last replaced', () => {
    const dataset = { shape: 'records', mode: 'snapshot' };
    expect(
      snapshotLine({ dataset, snapshot: { runId: 'r', at: '2026-12-09T14:05:00Z', rows: 686 } }),
    ).toBe('Snapshot of 9 Dec 2026 14:05 UTC, 686 rows');
    expect(snapshotLine({ dataset, snapshot: null })).toBe('No snapshot committed yet');
    expect(snapshotLine({ dataset: null, snapshot: null })).toBeNull();
  });

  it('makes a label plural', () => {
    expect(plural('School')).toBe('Schools');
    expect(plural('Sources')).toBe('Sources');
  });
});
