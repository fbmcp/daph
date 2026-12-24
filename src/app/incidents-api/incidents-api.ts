// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient, HttpContext, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { PortalConfig, PORTAL_CONFIG } from '../core/config';
import { StrictHttpResponse } from './generated/strict-http-response';

export type IncidentsApiFnOptional<P, R> = (
  http: HttpClient,
  rootUrl: string,
  params?: P,
  context?: HttpContext,
) => Observable<StrictHttpResponse<R>>;

export type IncidentsApiFnRequired<P, R> = (
  http: HttpClient,
  rootUrl: string,
  params: P,
  context?: HttpContext,
) => Observable<StrictHttpResponse<R>>;

/**
 * Calls fbmcp-crud's monitoring incident management API (`incidentsUrl`) with the generated functions.
 * The sign-in interceptor adds the user's token, because `incidentsUrl/api/` is one of its secure routes.
 */
@Injectable({ providedIn: 'root' })
export class IncidentsApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject<PortalConfig>(PORTAL_CONFIG, { optional: true });

  /** Whether this deployment has the incidents API configured. */
  get configured(): boolean {
    return (this.config?.incidentsUrl ?? '') !== '';
  }

  invoke<P, R>(fn: IncidentsApiFnRequired<P, R>, params: P, context?: HttpContext): Promise<R>;
  invoke<P, R>(fn: IncidentsApiFnOptional<P, R>, params?: P, context?: HttpContext): Promise<R>;
  async invoke<P, R>(
    fn: IncidentsApiFnRequired<P, R> | IncidentsApiFnOptional<P, R>,
    params?: P,
    context?: HttpContext,
  ): Promise<R> {
    if (!this.configured) throw new Error('No incidents API is configured (incidentsUrl).');
    const obs = fn(this.http, this.config!.incidentsUrl, params as P, context).pipe(
      filter((r) => r instanceof HttpResponse),
      map((r) => r as StrictHttpResponse<R>),
    );
    return (await firstValueFrom(obs)).body;
  }
}
