// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PORTAL_CONFIG } from '../core/config';
import type { Departure, OwnAccount, Recovery, SignUpForm, SignUpOffer } from './models/accounts';

/**
 * Sign-up, lost second steps, and the user's own account (fbmcp-accounts). Visitors reach the sign-up and the links that
 * stop something without a session.
 */
@Injectable({ providedIn: 'root' })
export class AccountsRepository {
  private readonly http = inject(HttpClient);
  private readonly url = inject(PORTAL_CONFIG).accountsUrl;
  private readonly recoveriesUrl = this.url + '/v1/recoveries';
  private readonly departuresUrl = this.url + '/v1/departures';
  private readonly ownUrl = this.url + '/v1/account';

  /** Whether users have accounts of their own here. */
  get available(): boolean {
    return this.url !== '';
  }

  offer(): Promise<SignUpOffer> {
    return firstValueFrom(this.http.get<SignUpOffer>('/gateway/sign-up'));
  }

  /** The answer is the same whether or not the address has an account. */
  async signUp(form: SignUpForm): Promise<void> {
    await firstValueFrom(this.http.post<void>('/gateway/sign-up', form));
  }

  /** Stops a recovery with the secret from the warning email. */
  async stopWith(secret: string): Promise<void> {
    await firstValueFrom(this.http.post<void>('/gateway/recovery/stop', { secret }));
  }

  /** The signed-in user's own account. */
  own(): Promise<OwnAccount> {
    return firstValueFrom(this.http.get<OwnAccount>(this.ownUrl));
  }

  async acceptTerms(version: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(this.ownUrl + '/terms', { version }));
  }

  /** Sends the user an email with a link to the copy of their data. */
  async sendDataLink(): Promise<void> {
    await firstValueFrom(this.http.post<void>(this.ownUrl + '/data-link', null));
  }

  /** The copy of the user's data, as a ZIP file. The secret from the email works once. */
  myData(secret: string): Promise<Blob> {
    return firstValueFrom(this.http.post('/gateway/my-data', { secret }, { responseType: 'blob' }));
  }

  /** The user's account and all their data go after some days. Until then they can stop it. */
  async deleteOwn(): Promise<void> {
    await firstValueFrom(this.http.post<void>(this.ownUrl + '/deletion', null));
  }

  async keepOwn(): Promise<void> {
    await firstValueFrom(this.http.delete<void>(this.ownUrl + '/deletion'));
  }

  /** Stops the deletion of an account with the secret from the warning email. */
  async keepWith(secret: string): Promise<void> {
    await firstValueFrom(this.http.post<void>('/gateway/deletion/stop', { secret }));
  }

  departures(): Promise<Departure[]> {
    return firstValueFrom(this.http.get<Departure[]>(this.departuresUrl));
  }

  async startDeparture(email: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(this.departuresUrl, { email }));
  }

  async stopDeparture(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${this.departuresUrl}/${encodeURIComponent(id)}`));
  }

  recoveries(): Promise<Recovery[]> {
    return firstValueFrom(this.http.get<Recovery[]>(this.recoveriesUrl));
  }

  /** Whether the user waits now; false when a new link was sent at once. */
  async startRecovery(email: string): Promise<boolean> {
    const started = this.http.post<{ waits: boolean }>(this.recoveriesUrl, { email });
    return (await firstValueFrom(started)).waits;
  }

  async stopRecovery(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${this.recoveriesUrl}/${encodeURIComponent(id)}`));
  }
}
