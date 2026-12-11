// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own session types. Repositories answer in these, so the compiler checks the backends' shapes against them
// there: a change shows up as a type error in data/ and not as a surprise in a view.

export interface SessionUser {
  roles: Array<string>;
  userId: string;
  userName: string;
}

export interface User {
  name: string;
  userId: string;
}
