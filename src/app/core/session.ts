// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse, HttpEvent, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, Observable, switchMap, throwError } from 'rxjs';
import { forgetLeaver, forgetVisit, keepOnlyFor } from './browser-data';
import { Confirmation } from './confirmation';
import { KeyStore } from './key-store';
import {
  multipart,
  newKey,
  publicKeyOf,
  REFUSED_HEADER,
  signatureOf,
  SignedContent,
  TIME_HEADER,
} from './request-signing';

/** The gateway's own addresses, and the start of all others behind it. */
export const GATEWAY = '/gateway/';
const SESSION = GATEWAY + 'session';

/** Why the page that tells about a sign-out is on screen. */
export type SignedOutReason = 'failed' | 'ended' | 'unreachable';

/** Opens an address outside the portal, or the portal anew. */
export const LEAVE = new InjectionToken<(address: string) => void>('LEAVE', {
  factory: () => (address) => window.location.assign(address),
});

/**
 * The user's session at the gateway. The browser holds a cookie that no script can read, and a key that signs every request.
 * There are no tokens here. The gateway decides whether the session counts; this only tells the app what it said.
 */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly keys = inject(KeyStore);
  private readonly router = inject(Router);
  private readonly leave = inject(LEAVE);
  private readonly confirmation = inject(Confirmation);

  private key: CryptoKeyPair | null = null;
  /** How far the gateway's clock is ahead of this computer's, in milliseconds. */
  private ahead = 0;
  /** The user has signed in again while this page was open, which gives the same session another name. */
  private renewed = false;

  private readonly signedInNow = signal(false);
  readonly signedIn = this.signedInNow.asReadonly();
  /** The gateway did not answer at the start, so nobody knows whether there is a session. */
  readonly unreachable = signal(false);
  /** The last try to sign out did not work: the user is still signed in. */
  readonly signOutFailed = signal(false);
  /** The firewall took the text of a request for an attack. */
  readonly textRefused = signal(false);

  /** Asks once, before the first page, whether there is still a session. */
  async begin(): Promise<void> {
    try {
      this.key = await this.keys.read();
      if (!this.key) return forgetLeaver();
      const answer = await this.fetch(SESSION);
      if (answer.ok) {
        keepOnlyFor(((await answer.json()) as { userId: string }).userId);
        this.signedInNow.set(true);
      } else if (answer.status === 401) forgetLeaver();
      else this.unreachable.set(true);
    } catch {
      this.unreachable.set(true);
    }
  }

  /** Makes a new key and goes to the sign-in page. `page` opens afterwards. */
  async signIn(page: string): Promise<void> {
    try {
      const key = await newKey();
      const address = await this.start({ publicKey: await publicKeyOf(key), returnTo: page });
      await this.keys.write(key);
      this.leave(address);
    } catch (e) {
      console.warn(e);
      await this.signedOutPage('unreachable', page);
    }
  }

  /** The address where the user gives password and second step again. Session and key stay in use. */
  async signInAgain(): Promise<string> {
    if (!this.key) throw new Error('There is no session.');
    this.renewed = true;
    const publicKey = await publicKeyOf(this.key);
    return this.start({ publicKey, returnTo: '/confirmed', again: true });
  }

  /** Takes over rights that the user has just got. Without it they come with the next renewal, minutes later. */
  async refresh(): Promise<void> {
    const answer = await this.fetch(SESSION + '/refresh', { method: 'POST' });
    if (!answer.ok) throw new Error(`refresh: ${answer.status}`);
  }

  private async start(request: object): Promise<string> {
    const answer = await fetch(SESSION + '/sign-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      cache: 'no-store',
    });
    if (!answer.ok) throw new Error(`sign-in: ${answer.status}`);
    return ((await answer.json()) as { address: string }).address;
  }

  /** Ends the session here and at the sign-in server. The page is loaded anew, so nothing of the user stays in it. */
  async signOut(): Promise<boolean> {
    this.signOutFailed.set(false);
    const answer = await this.fetch(SESSION + '/sign-out', { method: 'POST' }).catch(() => null);
    if (!answer?.ok && answer?.status !== 401) {
      this.signOutFailed.set(true);
      return false;
    }
    forgetVisit();
    await this.keys.clear();
    this.leave('/signed-out');
    return true;
  }

  /** `fetch` for an address behind the gateway, signed. */
  async fetch(
    url: string,
    init: Omit<RequestInit, 'body'> & { body?: string } = {},
  ): Promise<Response> {
    const send = async () => {
      const headers = new Headers(init.headers);
      for (const [name, value] of await this.headers(init.method ?? 'GET', url, init.body ?? null))
        headers.set(name, value);
      return fetch(url, { ...init, headers, cache: 'no-store' });
    };
    const answer = await send();
    return refusable(answer.status) && (await this.recover(answer.headers)) ? send() : answer;
  }

  /** The headers that sign a request. Without a key there are none, and the gateway refuses it. */
  async headers(method: string, url: string, content: SignedContent): Promise<[string, string][]> {
    this.key ??= await this.keys.read();
    return this.key
      ? Object.entries(await signatureOf(this.key, method, url, content, Date.now() + this.ahead))
      : [];
  }

  /** What to do about a refused request; true when it can be sent again. A refused request has done nothing yet. */
  async recover(headers: { get(name: string): string | null }): Promise<boolean> {
    switch (headers.get(REFUSED_HEADER)) {
      case 'clock':
        this.ahead = Number(headers.get(TIME_HEADER)) - Date.now();
        return Number.isFinite(this.ahead);
      case 'signature': {
        // Another tab may have signed in again, with a new key.
        const stored = await this.keys.read();
        const same =
          !stored || !this.key || (await publicKeyOf(stored)) === (await publicKeyOf(this.key));
        this.key = stored;
        if (!same) return true;
        await this.ended();
        return false;
      }
      case 'confirm':
        return this.confirmation.ask();
      case 'firewall':
        this.textRefused.set(true);
        return false;
      case 'signed-out':
        // It was on its way with the old name while the user signed in again.
        if (this.renewed && (await this.goesOn())) return true;
        await this.ended();
        return false;
      default:
        return false;
    }
  }

  private async goesOn(): Promise<boolean> {
    const headers = await this.headers('GET', SESSION, null);
    return (await fetch(SESSION, { headers, cache: 'no-store' })).ok;
  }

  private async ended(): Promise<void> {
    this.key = null;
    if (!this.signedInNow()) return;
    this.signedInNow.set(false);
    await this.signedOutPage('ended', this.router.url);
  }

  private async signedOutPage(reason: SignedOutReason, from: string): Promise<void> {
    await this.router.navigate(['/signed-out'], { queryParams: { reason, from } });
  }
}

/** With these the gateway or a service refuses a request before anything has happened. */
const refusable = (status: number) => status === 401 || status === 403;

/** Signs what the app sends to the services. Nothing else gets a signature. */
export const sessionInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(GATEWAY)) return next(req);
  const session = inject(Session);
  const { request, content } = signable(req);
  const send = (): Observable<HttpEvent<unknown>> =>
    from(session.headers(request.method, request.urlWithParams, content)).pipe(
      switchMap((headers) => next(request.clone({ setHeaders: Object.fromEntries(headers) }))),
    );
  return send().pipe(
    catchError((e: unknown) =>
      e instanceof HttpErrorResponse && refusable(e.status)
        ? from(session.recover(e.headers)).pipe(
            switchMap((again) => (again ? send() : throwError(() => e))),
          )
        : throwError(() => e),
    ),
  );
};

/** The same request with a body whose bytes are known. */
function signable(req: HttpRequest<unknown>): {
  request: HttpRequest<unknown>;
  content: SignedContent;
} {
  let content = req.serializeBody();
  let type = req.headers.get('Content-Type') ?? req.detectContentTypeHeader();
  if (content === null) return { request: req, content };
  if (content instanceof FormData) ({ body: content, contentType: type } = multipart(content));
  else if (content instanceof URLSearchParams) content = content.toString();
  else if (content instanceof ArrayBuffer) content = new Blob([content]);
  return {
    request: req.clone({
      body: content,
      ...(type ? { setHeaders: { 'Content-Type': type } } : {}),
    }),
    content,
  };
}
