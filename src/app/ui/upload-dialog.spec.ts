// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { formatBytes, runFinishedLabel, validateUploadSelection } from './upload-dialog';

describe('upload-dialog helpers', () => {
  it('formats byte counts cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('validates max file count and total size caps', () => {
    expect(
      validateUploadSelection(
        [
          { name: 'a.zip', size: 100 },
          { name: 'b.cab', size: 200 },
        ],
        5,
        1000,
      ),
    ).toEqual({ error: null, totalBytes: 300 });

    const tooMany = validateUploadSelection(
      [
        { name: '1', size: 10 },
        { name: '2', size: 10 },
        { name: '3', size: 10 },
      ],
      2,
      1000,
    );
    expect(tooMany.error).toContain('limit of 2 files');

    const tooBig = validateUploadSelection([{ name: 'huge.zip', size: 2000 }], 5, 1024);
    expect(tooBig.error).toContain('upload limit');
  });

  it('summarizes running, succeeded, and failed run states', () => {
    expect(runFinishedLabel({ status: 'running', rowCount: 0 })).toEqual({
      done: false,
      ok: true,
      text: 'Extracting and parsing…',
    });
    expect(runFinishedLabel({ status: 'succeeded', rowCount: '1250' })).toEqual({
      done: true,
      ok: true,
      text: 'Complete — 1,250 rows ready to explore.',
    });
    expect(runFinishedLabel({ status: 'failed', rowCount: 0 })).toEqual({
      done: true,
      ok: false,
      text: 'Run finished with status "failed".',
    });
  });
});
