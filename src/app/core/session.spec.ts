// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient, provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedIn } from './auth';
import { Confirmation } from './confirmation';
import { KeyStore } from './key-store';
import { contentHash, newKey } from './request-signing';
import { RefusedText } from './refused-text';
import { LEAVE, Session, sessionInterceptor } from './session';

@Component({ template: '' })
class Blank {}

interface Sent {
  url: string;
  method: string;
  headers: Headers;
  body: Uint8Array;
}

/** Keys as the browser's storage keeps them. */
class Keys {
  key: CryptoKeyPair | null = null;
  read = async () => this.key;
  write = async (key: CryptoKeyPair) => void (this.key = key);
  clear = async () => void (this.key = null);
}

const bytes = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const url64 = (b: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** Checks a signature the way the gateway does. */
async function isSigned(sent: Sent, key: CryptoKeyPair): Promise<boolean> {
  const h = (name: string) => sent.headers.get(name) ?? '';
  const text = `fbmcp-request-1\n${sent.method}\n${sent.url}\n${h('X-Fbmcp-Body')}\n${h('X-Fbmcp-Time')}\n${h('X-Fbmcp-Number')}`;
  const same = url64(await contentHash(new Blob([sent.body as BlobPart]))) === h('X-Fbmcp-Body');
  return (
    same &&
    crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key.publicKey,
      bytes(h('X-Fbmcp-Signature')) as BufferSource,
      new TextEncoder().encode(text),
    )
  );
}

describe('the session', () => {
  const keys = new Keys();
  const left: string[] = [];
  let sent: Sent[];
  let answers: (() => Response)[];

  const refused =
    (rule: string, more: Record<string, string> = {}) =>
    () =>
      new Response(null, { status: 401, headers: { 'X-Fbmcp-Refused': rule, ...more } });
  const ok =
    (body: unknown = {}) =>
    () =>
      Response.json(body);

  beforeEach(async () => {
    keys.key = await newKey();
    sent = [];
    answers = [];
    left.length = 0;
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const body = init.body
          ? new Uint8Array(
              await (
                init.body instanceof Blob ? init.body : new Response(init.body as BodyInit)
              ).arrayBuffer(),
            )
          : new Uint8Array();
        sent.push({ url, method: init.method ?? 'GET', headers: new Headers(init.headers), body });
        return (answers.shift() ?? ok())();
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'signed-out', component: Blank },
          { path: 'homes', component: Blank, canActivate: [signedIn] },
        ]),
        provideHttpClient(withFetch(), withInterceptors([sessionInterceptor])),
        { provide: KeyStore, useValue: keys },
        { provide: LEAVE, useValue: (address: string) => left.push(address) },
      ],
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const begun = async () => {
    answers.push(ok({ userId: 'ada' }));
    const session = TestBed.inject(Session);
    await session.begin();
    expect(session.signedIn()).toBe(true);
    sent.length = 0;
    return session;
  };

  it('signs every request to the services with a number of its own, and nothing else', async () => {
    const session = await begun();
    const http = TestBed.inject(HttpClient);
    await session.fetch('/gateway/assist/v1/chat', { method: 'POST', body: '{"é":1}' });
    await firstValueFrom(http.get('/gateway/core/api/v1/x', { params: { q: 'a b/ü' } }));
    await firstValueFrom(http.post('/gateway/houses/api/v1/houses', { name: 'é' }));
    await firstValueFrom(http.get('/config.json'));
    for (const s of sent.slice(0, 3)) expect(await isSigned(s, keys.key!)).toBe(true);
    expect(sent[2]!.headers.get('Content-Type')).toContain('application/json');
    expect(new Set(sent.slice(0, 3).map((s) => s.headers.get('X-Fbmcp-Number'))).size).toBe(3);
    expect(sent[3]!.headers.has('X-Fbmcp-Signature')).toBe(false);
  });

  it('signs files as they are sent', async () => {
    await begun();
    const form = new FormData();
    form.append('terminal', 'T1');
    form.append('files', new File(['a;b\n1;2'], 'day "1".csv', { type: 'text/csv' }));
    await firstValueFrom(TestBed.inject(HttpClient).post('/gateway/core/api/v1/w/ingest', form));
    expect(await isSigned(sent[0]!, keys.key!)).toBe(true);
    const type = sent[0]!.headers.get('Content-Type')!;
    const boundary = '--' + type.replace('multipart/form-data; boundary=', '');
    expect(new TextDecoder().decode(sent[0]!.body).split('\r\n')).toEqual([
      boundary,
      'Content-Disposition: form-data; name="terminal"',
      '',
      'T1',
      boundary,
      'Content-Disposition: form-data; name="files"; filename="day %221%22.csv"',
      'Content-Type: text/csv',
      '',
      'a;b\n1;2',
      boundary + '--',
      '',
    ]);
  });

  it('takes the time from the gateway when the computer’s clock is wrong', async () => {
    await begun();
    const right = Date.now() + 3_600_000;
    answers.push(refused('clock', { 'X-Fbmcp-Time': String(right) }), ok({ a: 1 }));
    const http = TestBed.inject(HttpClient);
    expect(await firstValueFrom(http.get('/gateway/core/api/v1/x'))).toEqual({ a: 1 });
    expect(Math.abs(Number(sent[1]!.headers.get('X-Fbmcp-Time')) - right)).toBeLessThan(5000);
    expect(await isSigned(sent[1]!, keys.key!)).toBe(true);
  });

  it('uses the key of another tab that signed in again', async () => {
    const session = await begun();
    keys.key = await newKey();
    answers.push(refused('signature'), ok());
    expect((await session.fetch('/gateway/core/api/v1/x')).ok).toBe(true);
    expect(await isSigned(sent[1]!, keys.key)).toBe(true);
    expect(session.signedIn()).toBe(true);
  });

  it('says so when the session has ended, and tries nothing again', async () => {
    const session = await begun();
    answers.push(refused('signed-out'));
    const http = TestBed.inject(HttpClient);
    await expect(firstValueFrom(http.get('/gateway/core/api/v1/x'))).rejects.toMatchObject({
      status: 401,
    });
    expect(sent).toHaveLength(1);
    expect(session.signedIn()).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/signed-out?reason=ended&from=%2F');
  });

  it('says so when the firewall refused a text, and keeps the session', async () => {
    const session = await begun();
    answers.push(
      () => new Response(null, { status: 403, headers: { 'X-Fbmcp-Refused': 'firewall' } }),
    );
    const http = TestBed.inject(HttpClient);
    await expect(
      firstValueFrom(http.post('/gateway/houses/api/v1/x', { name: '; DROP TABLE houses' })),
    ).rejects.toMatchObject({ status: 403 });
    expect(sent).toHaveLength(1);
    expect(session.signedIn()).toBe(true);
    const line = TestBed.createComponent(RefusedText);
    await line.whenStable();
    const el = line.nativeElement as HTMLElement;
    expect(el.textContent).toContain('looks like an attack');
    el.querySelector('button')!.click();
    await line.whenStable();
    expect(el.textContent.trim()).toBe('');
  });

  it('sends a change again after the user has signed in again, with the same key', async () => {
    const session = await begun();
    const confirmation = TestBed.inject(Confirmation);
    const confirm = () =>
      new Response(null, { status: 403, headers: { 'X-Fbmcp-Refused': 'confirm' } });
    const http = TestBed.inject(HttpClient);
    const change = () => firstValueFrom(http.put('/gateway/core/api/v1/x', { a: 1 }));

    answers.push(confirm, ok({ address: 'https://id.test/auth' }), refused('signed-out'));
    const first = change();
    await vi.waitFor(() => expect(confirmation.asking()).toBe(true));
    const key = keys.key;
    expect(await session.signInAgain()).toBe('https://id.test/auth');
    const start = JSON.parse(new TextDecoder().decode(sent[1]!.body)) as Record<string, unknown>;
    expect(start).toMatchObject({ returnTo: '/confirmed', again: true });
    expect(keys.key).toBe(key);
    // This one was under way while the session got its new name.
    const read = firstValueFrom(http.get('/gateway/core/api/v1/y'));
    expect(await read).toEqual({});
    expect(session.signedIn()).toBe(true);
    confirmation.answer(true);
    expect(await first).toEqual({});
    expect(new TextDecoder().decode(sent.at(-1)!.body)).toBe('{"a":1}');

    answers.push(confirm);
    const second = change();
    await vi.waitFor(() => expect(confirmation.asking()).toBe(true));
    confirmation.answer(false);
    await expect(second).rejects.toMatchObject({ status: 403 });
  });

  it('starts a sign-in with a new key that no script can read', async () => {
    keys.key = null;
    answers.push(ok({ address: 'https://id.test/auth' }));
    await TestBed.inject(Session).begin();
    expect(sent).toHaveLength(0);
    await TestBed.inject(Router).navigateByUrl('/homes?x=1');
    expect(left).toEqual(['https://id.test/auth']);
    const start = JSON.parse(new TextDecoder().decode(sent[0]!.body)) as Record<string, string>;
    expect(start['returnTo']).toBe('/homes?x=1');
    expect(atob(start['publicKey']!)).toHaveLength(91);
    expect(keys.key!.privateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('pkcs8', keys.key!.privateKey)).rejects.toThrow();
  });

  it('does not say "signed out" when the session could not be ended', async () => {
    const session = await begun();
    answers.push(() => new Response(null, { status: 502 }));
    expect(await session.signOut()).toBe(false);
    expect(session.signOutFailed()).toBe(true);
    expect(session.signedIn()).toBe(true);
    expect(left).toEqual([]);
    expect(await session.signOut()).toBe(true);
    expect(left).toEqual(['/signed-out']);
    expect(keys.key).toBeNull();
  });

  it('keeps nothing of one user for the next', async () => {
    localStorage.setItem('daph.user', 'grace');
    localStorage.setItem('daph.savedQuestions', '["mine"]');
    localStorage.setItem('daph.theme', 'dark');
    sessionStorage.setItem('daph.chat', 'secret');
    await begun();
    expect(localStorage.getItem('daph.savedQuestions')).toBeNull();
    expect(sessionStorage.getItem('daph.chat')).toBeNull();
    expect(localStorage.getItem('daph.theme')).toBe('dark');
    localStorage.setItem('daph.savedQuestions', '["ada"]');
    answers.push(ok({ userId: 'ada' }));
    await TestBed.inject(Session).begin();
    expect(localStorage.getItem('daph.savedQuestions')).toBe('["ada"]');
  });

  it('does not ask for a sign-in when the gateway did not answer', async () => {
    answers.push(() => new Response(null, { status: 502 }));
    await TestBed.inject(Session).begin();
    await TestBed.inject(Router).navigateByUrl('/homes');
    expect(TestBed.inject(Router).url).toBe('/signed-out?reason=unreachable&from=%2Fhomes');
    expect(left).toEqual([]);
  });
});
