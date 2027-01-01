// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { Permission } from '../data/models/session';
import { Access, PagePath, pagePermission } from '../core/access';

const MEMBER: Permission[] = ['records.use'];
const CUSTOMER: Permission[] = [
  ...MEMBER,
  'data.read',
  'own.manage',
  'records.share',
  'assistant.use',
];
const VIEWER: Permission[] = [...CUSTOMER, 'operations.read', 'users.search'];
const OPERATOR: Permission[] = [...VIEWER, 'operations.manage', 'support.use'];

/** What fbmcp-a answers for each kind of user. A customer is a viewer where the users are strangers to each other. */
export const PERMISSIONS = {
  none: [],
  /** Was only invited to help with the houses of somebody else. */
  member: MEMBER,
  customer: CUSTOMER,
  viewer: VIEWER,
  operator: OPERATOR,
  admin: [
    ...OPERATOR,
    'administration.use',
    'workflows.manage',
    'agents.manage',
    'detection.manage',
    'hygiene.manage',
    'reports.schedule',
    'alerting.manage',
    'ai.manage',
    'licenses.manage',
    'audit.read',
    'usage.read',
    'users.manage',
    'personal.read',
  ],
} satisfies Record<string, Permission[]>;

export type Kind = keyof typeof PERMISSIONS;

/** Tests only: the portal as this kind of user sees it. */
export function accessOf(kind: Kind, userName: string | null = 'ada.lovelace') {
  const all = new Set<Permission>(PERMISSIONS[kind]);
  const may = (p: Permission) => all.has(p);
  return {
    provide: Access,
    useValue: {
      userName: () => userName,
      may,
      allows: async (p: Permission) => may(p),
      opens: (path: PagePath) => {
        const p = pagePermission(path);
        return p === null || (p !== undefined && may(p));
      },
    },
  };
}
