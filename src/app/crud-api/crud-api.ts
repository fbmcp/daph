// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient, HttpContext, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { StrictHttpResponse } from './generated/strict-http-response';
import { PortalConfig, PORTAL_CONFIG } from '../core/config';

export type CrudApiFnOptional<P, R> = (
  http: HttpClient,
  rootUrl: string,
  params?: P,
  context?: HttpContext,
) => Observable<StrictHttpResponse<R>>;
export type CrudApiFnRequired<P, R> = (
  http: HttpClient,
  rootUrl: string,
  params: P,
  context?: HttpContext,
) => Observable<StrictHttpResponse<R>>;

/**
 * Calls fbmcp-crud's real-estate API (`crudUrl`) with the generated functions. The sign-in interceptor adds the
 * user's token, because `crudUrl/api/` is one of its secure routes (app.config.ts).
 */
@Injectable({ providedIn: 'root' })
export class CrudApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject<PortalConfig>(PORTAL_CONFIG);

  /** Whether the deployment has the API at all. */
  get configured(): boolean {
    return this.config.crudUrl !== '';
  }

  invoke<P, R>(fn: CrudApiFnRequired<P, R>, params: P, context?: HttpContext): Promise<R>;
  invoke<P, R>(fn: CrudApiFnOptional<P, R>, params?: P, context?: HttpContext): Promise<R>;
  async invoke<P, R>(
    fn: CrudApiFnRequired<P, R> | CrudApiFnOptional<P, R>,
    params: P,
    context?: HttpContext,
  ): Promise<R> {
    if (!this.configured) throw new Error('No houses API is configured (crudUrl).');
    const obs = fn(this.http, this.config.crudUrl, params, context).pipe(
      filter((r) => r instanceof HttpResponse),
      map((r) => r as StrictHttpResponse<R>),
    );
    return (await firstValueFrom(obs)).body;
  }
}
