// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** The first rows of a list, and how many the whole list has. */
export interface Page<T> {
  items: T[];
  total: number;
}

/** The most rows the services give at once. */
export const MAX_PAGE = 500;

/** Every row there is. Not `Infinity`, which JSON cannot hold. */
export const ALL_ROWS = Number.MAX_SAFE_INTEGER;

/** How many pages are asked for at the same time. */
const AT_ONCE = 6;

/** The first `count` rows of a list, however many pages that takes. */
export async function firstRows<T>(
  count: number,
  read: (page: number, pageSize: number) => Promise<Page<T>>,
): Promise<Page<T>> {
  const size = Math.min(count, MAX_PAGE);
  const first = await read(1, size);
  const pages = Math.ceil(Math.min(count, first.total) / size);
  const rest: Page<T>[] = [];
  for (let from = 2; from <= pages; from += AT_ONCE) {
    const some = Array.from({ length: Math.min(AT_ONCE, pages - from + 1) }, (_, i) => from + i);
    rest.push(...(await Promise.all(some.map((page) => read(page, size)))));
  }
  return { items: [first, ...rest].flatMap((p) => p.items).slice(0, count), total: first.total };
}
