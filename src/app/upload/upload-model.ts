// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function validateUploadSelection(
  files: readonly { name: string; size: number }[],
  maxFiles: number,
  maxBytes: number,
): { error: string | null; totalBytes: number } {
  let totalBytes = 0;
  for (const f of files) totalBytes += f.size;
  if (!files.length) return { error: null, totalBytes: 0 };
  if (maxFiles > 0 && files.length > maxFiles) {
    return {
      error: `Selected ${files.length} files, which exceeds the limit of ${maxFiles} files per batch.`,
      totalBytes,
    };
  }
  if (maxBytes > 0 && totalBytes > maxBytes) {
    return {
      error: `Total size ${formatBytes(totalBytes)} exceeds the ${formatBytes(maxBytes)} upload limit.`,
      totalBytes,
    };
  }
  return { error: null, totalBytes };
}

export function runFinishedLabel(run: { status: string; rowCount?: number | string | null }): {
  done: boolean;
  ok: boolean;
  text: string;
} {
  const status = run.status.toLowerCase();
  if (status === 'running') {
    const n = Number(run.rowCount ?? 0);
    return {
      done: false,
      ok: true,
      text: n > 0 ? `Processing… ${n.toLocaleString()} rows ingested` : 'Extracting and parsing…',
    };
  }
  const rows = Number(run.rowCount ?? 0);
  const ok = status === 'succeeded' || status === 'completed';
  return {
    done: true,
    ok,
    text: ok
      ? `Complete — ${rows.toLocaleString()} rows ready to explore.`
      : `Run finished with status "${run.status}".`,
  };
}
