// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient, HttpContext, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { PortalConfig, PORTAL_CONFIG } from '../core/config';
import { StrictHttpResponse } from './generated/strict-http-response';

export type MessagesApiFnOptional<P, R> = (
  http: HttpClient,
  rootUrl: string,
  params?: P,
  context?: HttpContext,
) => Observable<StrictHttpResponse<R>>;

export type MessagesApiFnRequired<P, R> = (
  http: HttpClient,
  rootUrl: string,
  params: P,
  context?: HttpContext,
) => Observable<StrictHttpResponse<R>>;

/**
 * Calls fbmcp-messages (`messagesUrl`, a path of the gateway) with the generated functions.
 */
@Injectable({ providedIn: 'root' })
export class MessagesApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject<PortalConfig>(PORTAL_CONFIG, { optional: true });

  /** Whether this deployment has fbmcp-messages. */
  get configured(): boolean {
    return (this.config?.messagesUrl ?? '') !== '';
  }

  invoke<P, R>(fn: MessagesApiFnRequired<P, R>, params: P, context?: HttpContext): Promise<R>;
  invoke<P, R>(fn: MessagesApiFnOptional<P, R>, params?: P, context?: HttpContext): Promise<R>;
  async invoke<P, R>(
    fn: MessagesApiFnRequired<P, R> | MessagesApiFnOptional<P, R>,
    params?: P,
    context?: HttpContext,
  ): Promise<R> {
    if (!this.configured) throw new Error('No messages API is configured (messagesUrl).');
    const obs = fn(this.http, this.config!.messagesUrl, params as P, context).pipe(
      filter((r) => r instanceof HttpResponse),
      map((r) => r as StrictHttpResponse<R>),
    );
    return (await firstValueFrom(obs)).body;
  }
}
