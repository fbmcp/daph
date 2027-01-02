// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { GuestAiRepository } from '../data/guest-ai.repository';
import type {
  GuestAiChoice,
  GuestAiMode,
  GuestAiModel,
  GuestAiModelChange,
  GuestText,
} from '../data/models/guest-ai';
import { problemFields, problemMessage } from '../data/problem';

/** The form, as it is typed. An empty number keeps what there is. */
export interface GuestAiForm {
  baseUrl: string;
  model: string;
  replyModel: string;
  apiKey: string;
  removeKey: boolean;
  parallel: string;
  thinkingTokens: string;
  limitName: string;
  options: string;
}

export type GuestAiAction = 'save' | 'try' | 'names' | 'remove';

export interface GuestAiState {
  kind: GuestText;
  /** Null until it was read. */
  choice: GuestAiChoice | null;
  model: GuestAiModel | null;
  choiceError: string | null;
  modelError: string | null;
  form: GuestAiForm;
  dirty: boolean;
  names: string[] | null;
  busy: GuestAiAction | 'switch' | null;
  error: string | null;
  fields: Record<string, string>;
  result: { ok: boolean; message: string } | null;
}

export type GuestAiEvent =
  | { type: 'opened'; kind: GuestText }
  | { type: 'choiceRead'; choice: GuestAiChoice }
  | { type: 'choiceFailed'; error: string }
  | { type: 'modelRead'; model: GuestAiModel }
  | { type: 'modelFailed'; error: string }
  | { type: 'picked'; mode: GuestAiMode }
  | { type: 'edited'; edit: Partial<GuestAiForm> }
  | { type: 'started'; action: GuestAiAction }
  | { type: 'named'; names: string[] }
  | { type: 'told'; result: { ok: boolean; message: string } }
  | { type: 'refused'; error: string | null; fields: Record<string, string> }
  | { type: 'ended' };

const EMPTY: GuestAiForm = {
  baseUrl: '',
  model: '',
  replyModel: '',
  apiKey: '',
  removeKey: false,
  parallel: '',
  thinkingTokens: '',
  limitName: 'max_completion_tokens',
  options: '',
};

/** What an admin saved, put in the form. What comes from the installation's settings is not theirs to change, so the form stays empty. */
const formOf = (m: GuestAiModel): GuestAiForm =>
  m.saved
    ? {
        baseUrl: m.baseUrl ?? '',
        model: m.model ?? '',
        replyModel: m.replyModel ?? '',
        apiKey: '',
        removeKey: false,
        parallel: String(m.parallel),
        thinkingTokens: String(m.thinkingTokens),
        limitName: m.limitName,
        options: m.options,
      }
    : EMPTY;

const NUMBERS = ['parallel', 'thinkingTokens'] as const;
const quiet = { error: null, fields: {}, result: null };

/** The AI for one kind of guests' texts: whether it works, and the models that it asks. */
@Injectable()
export class GuestAiBloc extends Bloc<GuestAiEvent, GuestAiState> {
  private readonly repo = inject(GuestAiRepository);

  constructor() {
    super({
      kind: 'reviews',
      choice: null,
      model: null,
      choiceError: null,
      modelError: null,
      form: EMPTY,
      dirty: false,
      names: null,
      busy: null,
      ...quiet,
    });
  }

  protected reduce(state: GuestAiState, event: GuestAiEvent): GuestAiState {
    switch (event.type) {
      case 'opened':
        return { ...state, kind: event.kind };
      case 'choiceRead':
        return { ...state, choice: event.choice, choiceError: null };
      case 'choiceFailed':
        return { ...state, choiceError: event.error };
      case 'modelRead':
        return {
          ...state,
          model: event.model,
          modelError: null,
          form: formOf(event.model),
          dirty: false,
        };
      case 'modelFailed':
        return { ...state, modelError: event.error };
      case 'picked':
        return { ...state, ...quiet, busy: 'switch', choiceError: null };
      case 'edited':
        return { ...state, ...quiet, dirty: true, form: { ...state.form, ...event.edit } };
      case 'started':
        return { ...state, ...quiet, busy: event.action };
      case 'named':
        return { ...state, names: event.names };
      case 'told':
        return { ...state, result: event.result };
      case 'refused':
        return { ...state, error: event.error, fields: event.fields };
      case 'ended':
        return { ...state, busy: null };
    }
  }

  protected override handle(event: GuestAiEvent): void {
    if (event.type === 'opened') {
      void this.readChoice();
      void this.readModel();
    } else if (event.type === 'picked') void this.switchTo(event.mode);
    else if (event.type === 'started') void this.run(event.action);
  }

  private async readChoice(): Promise<void> {
    try {
      this.add({ type: 'choiceRead', choice: await this.repo.choice(this.state().kind) });
    } catch {
      this.add({ type: 'choiceFailed', error: 'This setting could not be read.' });
    }
  }

  private async readModel(): Promise<void> {
    try {
      this.add({ type: 'modelRead', model: await this.repo.model(this.state().kind) });
    } catch (e) {
      this.add({ type: 'modelFailed', error: this.why(e, 'The model could not be read.') });
    }
  }

  private async switchTo(mode: GuestAiMode): Promise<void> {
    try {
      const { kind, model } = this.state();
      const choice = await this.repo.switchTo(kind, mode, model?.hosts ?? []);
      this.add({ type: 'choiceRead', choice });
    } catch (e) {
      const why = Object.values(problemFields(e)).join(' ');
      const error = why || 'The change could not be saved. Please try again.';
      this.add({ type: 'choiceFailed', error });
    } finally {
      this.add({ type: 'ended' });
    }
  }

  private async run(action: GuestAiAction): Promise<void> {
    const { kind, choice: before } = this.state();
    try {
      if (action === 'remove') {
        this.add({ type: 'modelRead', model: await this.repo.removeModel(kind) });
        await this.readChoice();
        const message = 'The address, the model and the key are deleted, and the AI is off.';
        this.add({ type: 'told', result: { ok: true, message } });
        return;
      }
      const wrong = this.wrongNumbers();
      if (Object.keys(wrong).length) {
        this.add({ type: 'refused', error: null, fields: wrong });
        return;
      }
      const change = this.change();
      if (action === 'names')
        this.add({ type: 'named', names: await this.repo.names(kind, change) });
      else if (action === 'try') {
        const r = await this.repo.tryModel(kind, change);
        const message = r.ok ? 'The model answered as it should.' : (r.message ?? 'No answer.');
        this.add({ type: 'told', result: { ok: r.ok, message } });
      } else {
        this.add({ type: 'modelRead', model: await this.repo.saveModel(kind, change) });
        await this.readChoice();
        const stopped = before?.mode === 'on' && this.state().choice?.mode === 'off';
        const message = stopped
          ? 'Saved. The texts would now go to another server, so the AI was switched off. Switch it on above when you agree.'
          : 'Saved.';
        this.add({ type: 'told', result: { ok: true, message } });
      }
    } catch (e) {
      const fields = problemFields(e);
      const error = Object.keys(fields).length ? null : this.why(e, 'That did not work.');
      this.add({ type: 'refused', error, fields });
    } finally {
      this.add({ type: 'ended' });
    }
  }

  private why(e: unknown, fallback: string): string {
    return problemMessage(e, fallback, {
      503: 'The keys of this installation cannot be read right now. Try again in a minute.',
    });
  }

  private wrongNumbers(): Record<string, string> {
    const { form } = this.state();
    return Object.fromEntries(
      NUMBERS.filter((n) => !/^\d{0,9}$/.test(form[n].trim())).map((n) => [n, 'A whole number.']),
    );
  }

  private change(): GuestAiModelChange {
    const { form, kind } = this.state();
    const key = form.apiKey.trim();
    return {
      baseUrl: form.baseUrl.trim(),
      model: form.model.trim(),
      limitName: form.limitName,
      options: form.options.trim(),
      ...(kind === 'reviews' ? { replyModel: form.replyModel.trim() } : {}),
      ...(form.removeKey ? { apiKey: '' } : key ? { apiKey: key } : {}),
      ...Object.fromEntries(NUMBERS.filter((n) => form[n].trim()).map((n) => [n, Number(form[n])])),
    };
  }
}
