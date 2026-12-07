<!-- Copyright (c) 2026 Ioannis Brant-Ioannidis -->
<!-- SPDX-License-Identifier: MIT -->

# Licensing

daph has its own offline license (`daph`), an FBM1 token from fbmcp-l. fbmcp-c enforces it too: every `/api/v1` call except `/me` and `/licenses/*` answers 402 while daph's or fbmcp-c's license is not usable. The portal checks daph's license itself so it can say why before a call fails.

## Where daph's license comes from

`LicenseService` reads two places and keeps the usable license that runs longest (`src/app/license/license.service.ts:116`):

1. `daph.lic` on the portal's own origin, next to `config.json`. The Docker image serves it from the `/licenses` mount. A missing file is normal.
2. fbmcp-c's copy: `GET /api/v1/licenses/daph/token`. It comes from fbmcp-c's license folder or an admin upload.

The check runs in the browser with `src/app/license/verifier.ts`: the same order and states as fbmcp-c and the agents. Ed25519 and SHA-512 are implemented in TypeScript because `crypto.subtle` only exists over HTTPS or localhost.

## What the user sees

- **Data pages** (`/overview`, `/explore`, `/dashboards`, `/fleet`, `/settings`) need a usable daph license (`licensed` guard, `src/app/license/license-guard.ts:11`). Without it they open `/license`.
- **402 from fbmcp-c** (its own license or daph's) also opens `/license`, with fbmcp-c's reason (`src/app/license/license-guard.ts:21`). The live work stream stops instead of retrying.
- **`/license`** shows daph's and fbmcp-c's state and reason, a **Check again** button, and the upload form for admins.
- **The banner**, one line under the top bar, shows while daph or fbmcp-c is expiring soon or in its grace period, and when an agent reports a license that is not valid. It can be hidden for the browser session.
- **Settings → Licenses** lists everything, including each agent's fbmcp-w, fbme, fbmp and fbmdr state.

## Uploading

Admins paste a token or pick a `.lic` file and choose fbmcp-c or daph. The portal sends `PUT /api/v1/licenses/{product}`. fbmcp-c checks the token, stores it, and logs it without the token. A refused token shows fbmcp-c's reason.

## Keys

Every build trusts only fbmcp-l's real daph keys (`src/app/license/pubkeys.generated.ts`). No build accepts fbmcp-l's test keys. To update the keys, run `fbmcp-l export-pubkeys daph` and copy `fbmcp-l/daph/keys/public/pubkeys.generated.ts` to `src/app/license/`.

The unit tests check fbmcp-l's golden vectors (`src/app/license/daph.vectors.json`). They read the test key from that file (`testPublicKeyHex`) and pass it to the verifier themselves (`src/app/license/verifier.spec.ts`).

## Mock mode

Mock mode checks no daph license: `LicenseService` shows daph as valid without a token, so the bundle holds no license. The mock answers the license calls with demo data: daph valid, fbmcp-c expiring in 21 days (so the banner shows), and agents with a mix of states. An upload is accepted when its product matches; the mock does not check fbmcp-c's signature.
