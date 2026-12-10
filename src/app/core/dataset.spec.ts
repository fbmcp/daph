import { datasetOf, personalFields, plural, sourceLabel } from './dataset';

describe('dataset', () => {
  const kyc = datasetOf({
    dataset: {
      shape: 'records',
      key: 'subject_id',
      fields: { subject_id: 'id', site: 'dimension', name: 'personal', email: 'personal' },
      source: { label: 'Site' },
    },
  });
  const empty = datasetOf({ dataset: null });

  it('reads a records dataset', () => {
    expect(kyc.shape).toBe('records');
    expect(kyc.key).toBe('subject_id');
    expect(kyc.sourceLabel).toBe('Site');
  });

  it('treats a workflow without a dataset as events', () => {
    expect(empty).toEqual({
      shape: 'events',
      mode: 'append',
      group: undefined,
      key: undefined,
      fields: {},
      fieldMeta: {},
      sourceLabel: undefined,
      labels: undefined,
      subject: undefined,
      order: {},
      views: [],
    });
  });

  it('parses rich field metadata and dataset.group while keeping fields role map', () => {
    const rich = datasetOf({
      dataset: {
        shape: 'measurements',
        group: 'Markets',
        fields: {
          price: {
            role: 'measure',
            label: 'Close price',
            unit: 'USD',
            format: 'currency',
            defaultAgg: 'avg',
            polarity: 'higherBetter',
          },
          symbol: 'dimension',
        },
      },
    });
    expect(rich.group).toBe('Markets');
    expect(rich.fields).toEqual({ price: 'measure', symbol: 'dimension' });
    expect(rich.fieldMeta['price']).toEqual({
      role: 'measure',
      label: 'Close price',
      unit: 'USD',
      format: 'currency',
      defaultAgg: 'avg',
      polarity: 'higherBetter',
    });
    expect(rich.fieldMeta['symbol']).toEqual({ role: 'dimension' });
  });

  it('reads the order of a dimension’s values and drops what is not a list of texts', () => {
    const d = datasetOf({
      dataset: { order: { level: ['low', 3, 'high'], bad: 'x' } },
    });
    expect(d.order).toEqual({ level: ['low', 'high'] });
  });

  it('keeps the views that are objects', () => {
    const d = datasetOf({
      dataset: { views: [{ kind: 'measures', title: 'Rows' }, 'chart', null] },
    });
    expect(d.views).toEqual([{ kind: 'measures', title: 'Rows' }]);
  });

  it('uses the shared source label, else Source', () => {
    expect(sourceLabel([kyc])).toBe('Site');
    expect(sourceLabel([kyc, empty])).toBe('Source');
    expect(sourceLabel([empty])).toBe('Source');
  });

  it('collects personal fields', () => {
    expect([...personalFields([kyc, empty])].sort()).toEqual(['email', 'name']);
  });

  it('makes a label plural', () => {
    expect(plural('Site')).toBe('Sites');
    expect(plural('Sources')).toBe('Sources');
    expect(plural('Branch')).toBe('Branches');
    expect(plural('Entity')).toBe('Entities');
  });
});
