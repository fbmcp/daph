# Licensing

daph has its own offline license (`daph`), an FBM1 token from fbmcp-l. fbmcp-c enforces it too: every operator API
call except the license endpoints answers 402 while daph's or fbmcp-c's license is not usable. The portal checks
daph's license itself so it can say why before a call fails.

## Where daph's license comes from

The portal reads two places and keeps the usable license that runs longest:

1. `daph.lic` on the portal's own origin, next to `config.json`. A missing file is normal.
2. fbmcp-c's copy of daph's token, from fbmcp-c's license folder or an admin upload.

The check runs in the browser, with the same order and states as fbmcp-c and the agents: missing, format, key,
signature, revoked, dates, major version. Ed25519 and SHA-512 are implemented in TypeScript because the browser's
crypto only exists over HTTPS or localhost.

## What the user sees

- **Data pages** need a usable daph license. Without it they open `/license`.
- **A 402 from fbmcp-c** also opens `/license`, with fbmcp-c's reason. The live work stream stops instead of
  retrying.
- **`/license`** shows daph's and fbmcp-c's state and reason, a **Check again** button, and the upload form for
  admins.
- **The banner**, under the top bar, shows while daph or fbmcp-c is expiring soon or in its grace period, and when an
  agent reports a license that is not valid. A missing fbma or fbmq license raises no banner: only workflows that read
  an API or a database need them. It can be hidden for the browser session.
- **Settings > Licenses** lists everything, including each agent's fbmcp-w, fbme, fbmp, fbmdr, fbma and fbmq state.

## Uploading

Admins paste a token or pick a `.lic` file and choose fbmcp-c or daph. The portal sends it to fbmcp-c, which checks
the token, stores it and logs it without the token. A refused token shows fbmcp-c's reason.

## Keys

Every build trusts only fbmcp-l's real daph keys. No build accepts fbmcp-l's test keys. The unit tests check fbmcp-l's
golden vectors.
