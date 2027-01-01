// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { Puzzle } from '../data/models/accounts';

/**
 * Finds a number for which SHA-256 of `text.number` begins with `bits` zero bits. A person waits a second for it; a program
 * that wants thousands of accounts pays for each. The browser's own SHA-256 answers every single hash with a promise,
 * which is far slower than counting here. Nothing secret is hashed.
 */
export async function solve({ text, bits }: Puzzle): Promise<string> {
  const start = new TextEncoder().encode(text + '.');
  const fixed = start.length - (start.length % 64);
  const state = INITIAL.slice();
  for (let at = 0; at < fixed; at += 64) compress(state, start, at);

  const block = new Uint8Array(64);
  block.set(start.subarray(fixed));
  const from = start.length - fixed;
  // The number has at most 15 digits; the end mark and the length need nine bytes.
  if (from > 40) throw new Error('This puzzle has no room for an answer.');
  const words = new Uint32Array(8);
  const view = new DataView(block.buffer);
  for (let n = 0; ; n++) {
    const digits = String(n);
    block.fill(0, from);
    for (let i = 0; i < digits.length; i++) block[from + i] = digits.charCodeAt(i);
    block[from + digits.length] = 0x80;
    view.setUint32(60, (start.length + digits.length) * 8);
    words.set(state);
    compress(words, block, 0);
    if (zeroBits(words) >= bits) return digits;
    // The page stays usable.
    if (n % 20_000 === 19_999) await new Promise((next) => setTimeout(next));
  }
}

function zeroBits(hash: Uint32Array): number {
  const first = Math.clz32(hash[0]!);
  return first < 32 ? first : 32 + Math.clz32(hash[1]!);
}

/** The first 32 bits of the fractional part of a root, as SHA-256 takes its constants from the prime numbers. */
const fraction = (root: number) => Math.floor((root - Math.floor(root)) * 2 ** 32) >>> 0;
const PRIMES = (() => {
  const found: number[] = [];
  for (let n = 2; found.length < 64; n++) if (found.every((p) => n % p)) found.push(n);
  return found;
})();
const INITIAL = Uint32Array.from(PRIMES.slice(0, 8), (p) => fraction(Math.sqrt(p)));
const ROUND = Uint32Array.from(PRIMES, (p) => fraction(Math.cbrt(p)));
const plan = new Uint32Array(64);

const turn = (x: number, by: number) => (x >>> by) | (x << (32 - by));

/** One round of SHA-256 over the 64 bytes at `at`. */
function compress(state: Uint32Array, bytes: Uint8Array, at: number): void {
  for (let i = 0; i < 16; i++) {
    const j = at + i * 4;
    plan[i] = (bytes[j]! << 24) | (bytes[j + 1]! << 16) | (bytes[j + 2]! << 8) | bytes[j + 3]!;
  }
  for (let i = 16; i < 64; i++) {
    const a = plan[i - 15]!;
    const b = plan[i - 2]!;
    const s0 = turn(a, 7) ^ turn(a, 18) ^ (a >>> 3);
    const s1 = turn(b, 17) ^ turn(b, 19) ^ (b >>> 10);
    plan[i] = plan[i - 16]! + s0 + plan[i - 7]! + s1;
  }
  let [a, b, c, d, e, f, g, h] = state as unknown as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  for (let i = 0; i < 64; i++) {
    const s1 = turn(e, 6) ^ turn(e, 11) ^ turn(e, 25);
    const t1 = (h + s1 + ((e & f) ^ (~e & g)) + ROUND[i]! + plan[i]!) | 0;
    const s0 = turn(a, 2) ^ turn(a, 13) ^ turn(a, 22);
    const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) | 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) | 0;
  }
  state[0]! += a;
  state[1]! += b;
  state[2]! += c;
  state[3]! += d;
  state[4]! += e;
  state[5]! += f;
  state[6]! += g;
  state[7]! += h;
}
