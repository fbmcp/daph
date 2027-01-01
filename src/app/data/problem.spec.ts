// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { houseProblem } from './houses.repository';
import { incidentProblem } from './incidents.repository';
import { messagesProblem } from './messages.repository';
import { problemMessage } from './problem';

const refused = (status: number, why: string | null, title: string) =>
  new HttpErrorResponse({
    status,
    headers: new HttpHeaders(why ? { 'X-Fbmcp-Refused': why } : {}),
    error: { title },
  });

describe('a refused request', () => {
  it.each([
    [503, 'busy', 'The portal is very busy. Try again in a moment.'],
    [429, 'too-many', 'Too many requests. Wait a moment and try again.'],
  ])('%s %s tells the user to wait, without a number', (status, why, title) => {
    const e = refused(status, why, title);
    expect(problemMessage(e, 'Not saved.', { [status]: 'Something else.' })).toBe(title);
    expect(houseProblem(e, 'Not saved.')).toBe(title);
    expect(messagesProblem(e, 'Not saved.')).toBe(title);
    expect(incidentProblem(e, 'Not saved.')).toBe(title);
  });

  it('shows no text of a service that is down', () => {
    const e = refused(503, null, 'inner words');
    expect(problemMessage(e, 'Not saved.')).toBe('Not saved. (HTTP 503)');
    expect(houseProblem(e, 'Not saved.')).toBe('Not saved. (HTTP 503)');
  });
});
