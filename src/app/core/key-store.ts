// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Injectable } from '@angular/core';

const DATABASE = 'daph';
const STORE = 'session';
const KEY = 'key';

/** Keeps the session's key in the browser's own storage, where all tabs find it and no script can read its private half. */
@Injectable({ providedIn: 'root' })
export class KeyStore {
  read(): Promise<CryptoKeyPair | null> {
    return this.run('readonly', (s) => s.get(KEY)).then((k) => (k as CryptoKeyPair) ?? null);
  }

  async write(key: CryptoKeyPair): Promise<void> {
    await this.run('readwrite', (s) => s.put(key, KEY));
  }

  async clear(): Promise<void> {
    await this.run('readwrite', (s) => s.delete(KEY));
  }

  private run(
    mode: IDBTransactionMode,
    what: (store: IDBObjectStore) => IDBRequest,
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(DATABASE, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(STORE, mode);
        const request = what(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(request.result);
        };
        tx.onabort = tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      };
    });
  }
}
