// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { datasetOf, linkedBy } from '../core/dataset';
import { dimensionOptions } from '../graphs/measures';

const wf = (id: string, dataset: object | null) => ({ id, dataset });

describe('subjects', () => {
  it('link the workflows that name the same subject field', () => {
    const list = [
      wf('subject-incidents', {
        subject: { field: 'subject_id', label: 'Subject' },
        labels: { one: 'incident', many: 'incidents' },
      }),
      wf('subject-scores', { subject: { field: 'subject_id', label: 'Subject' } }),
      wf('monitoring-errors', null),
      wf('staff', { subject: { field: 'staff_id', label: 'Teacher' } }),
    ];
    expect(linkedBy(list, 'subject_id').map((w) => [w.id, w.many])).toEqual([
      ['subject-scores', 'rows'],
      ['subject-incidents', 'incidents'],
    ]);
    expect(linkedBy(list, '')).toEqual([]);
  });

  it('offer the subject first to break down by, never a personal one', () => {
    const d = datasetOf({
      dataset: {
        fields: { subject_id: 'id', subject: 'dimension' },
        subject: { field: 'subject_id', label: 'Subject' },
      },
    });
    expect(dimensionOptions(d, 'Workbook').map((o) => o.label)).toEqual([
      'All rows',
      'Subject (subject_id)',
      'subject',
      'Workbook',
    ]);
    const personal = datasetOf({
      dataset: { fields: { name: 'personal' }, subject: { field: 'name', label: 'Person' } },
    });
    expect(dimensionOptions(personal, 'Source').map((o) => o.value)).toEqual(['', '@source']);
  });
});
