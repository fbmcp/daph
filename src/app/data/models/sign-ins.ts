// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** One browser in which the user is signed in, as the gateway lists it. */
export interface SignIn {
  id: string;
  /** Browser and system, for example "Firefox, Windows". */
  browser: string;
  signedInAt: string;
  lastSeenAt: string;
  /** This very browser. */
  current: boolean;
}
