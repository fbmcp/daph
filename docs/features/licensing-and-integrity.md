# Licensing and Build/Runtime Integrity

`daph` enforces Ed25519-signed `FBM1` licensing and Ed25519-signed asset integrity in the browser, paired with build-time obfuscation, Subresource Integrity (SRI), and dist verification scripts.

## 1. Browser-Side License Verification (`src/app/license/`)

- **Token Format & Cryptography**: `verifier.ts` and `ed25519.ts` implement pure TypeScript Ed25519 signature verification and SHA-512 hashing for `FBM1.<base64url-payload>.<base64url-signature>` tokens matching `fbmcp-l`.
- **Validation Order (`LicenseState`)**: `Missing`, `InvalidFormat`, `UnknownKey`, `InvalidSignature`, `Revoked`, `WrongProduct` (expects `product === 'daph'`), `UnsupportedVersion` (checks `DAPH_MAJOR = 4 <= max_major`), `ClockSkew` (1-day skew window against `DAPH_BUILD_EPOCH` and `iat`), `NotYetValid`, `Expired`, `GracePeriod`, `ExpiringSoon`, `Valid`. Only `Valid`, `ExpiringSoon`, and `GracePeriod` are `usable`.
- **Token Discovery (`LicenseService`)**:
  1. Fetches `/daph.lic` from the portal's origin (`cache: 'no-cache'`).
  2. Fetches `fbmcp-c`'s stored `daph` token via `LicensesRepository.daphToken()`.
  3. Evaluates both against the trusted production public keys (`keys.ts`: decoded from `DAPH_LICENSE_KEYS_BLOB` in production builds or `pubkeys.generated.ts` in development) and selects the usable token with the longest remaining validity (including grace period).
- **Enforcement**:
  - `licensed` route guard (`license-guard.ts`) blocks all data routes and redirects to `/license` (`LicensePage`) when `daph`'s license is unusable.
  - `licenseInterceptor` intercepts HTTP `402` responses from `fbmcp-c`, records the server refusal (`LicenseRefusal`), and navigates to `/license`.
  - `LicenseBanner` (`license-banner.ts`) renders top-of-page warnings during `ExpiringSoon` and `GracePeriod` states.
  - `LicenseUpload` (`license-upload.ts`) on `/license` and `/administration/licenses` lets admins upload `fbmcp-c` or `daph` tokens directly to `fbmcp-c` (`LicensesRepository.store`).

## 2. Build-Time Signing and Hardening (`scripts/`)

Production builds run via `npm run build` (`scripts/build.mjs` + `scripts/harden.mjs` + `scripts/crypto-utils.mjs`):
1. **Key Masking**: Encodes `PRODUCTION_PUBLIC_KEYS` and the Ed25519 public key derived from `INTEGRITY_SIGNING_KEY` (`INTEGRITY_KEY_ID`, default `int-2026-01`) into XOR-masked blobs (`<base64url(mask32)>.<base64url(masked)>`) paired with SHA-512 commitments, injected via `ng build --define`.
2. **Tiered Obfuscation (`harden.mjs`)**: Runs `javascript-obfuscator` on `dist/daph/browser/*.js` seeded by `DAPH_BUILD_EPOCH`:
   - `main-*.js` -> `main` tier (base64 string array rotation/shuffling).
   - Chunks < 40 KB referencing license/integrity symbols -> `strong-small` tier (RC4 string array, split strings, numbers-to-expressions, control-flow flattening).
   - Other chunks < 180 KB -> `light` tier.
   - Chunks >= 180 KB -> `skip`.
3. **SRI Injection**: Computes `sha384-...` digests and injects `integrity="..."` attributes onto all local `<script src="*.js">` and `<link rel="stylesheet" href="*.css">` tags in `index.html`.
4. **Signed Manifest (`integrity.json`)**: Hashes (SHA-512) and measures every file in `dist/daph/browser/` except `config.json`, `daph.lic`, `integrity.json`, and `brand/**`, then signs `FBMINT1.<base64url-payload>` with Ed25519.
5. **Verification (`npm run verify:dist`, `scripts/verify-dist.mjs`)**: Validates `main-*.js` presence, absence of mock chunks and forbidden plaintext strings, valid ESM syntax (via `esbuild`), matching SRI tags, Ed25519 manifest signature, exact file count/size/SHA-512 match, and executes two negative tamper tests (1-byte flip in `main-*.js` and 1-bit flip in `integrity.json` signature).

## 3. Startup and Runtime Integrity Enforcement (`src/app/core/integrity.ts`)

When `DAPH_INTEGRITY_ENABLED` is `true` (disabled in `development` builds):
- **`E_INT_01`**: Crypto self-test failed (RFC 8032 Ed25519 positive/negative check + `FBM1` valid/bad-sig/expired golden vectors + check that test key ID/hex are absent from production keys).
- **`E_INT_02`**: Masked key map SHA-512 digest mismatch or empty integrity key map.
- **`E_INT_03`**: `/integrity.json` fetch failed, Ed25519 signature invalid, schema invalid, or `buildEpochUnix !== DAPH_BUILD_EPOCH`.
- **`E_INT_04`**: Missing `main-*.js` or `styles-*.css` in manifest, or fetched `index.html` / `.js` / `.css` byte length or SHA-512 hash mismatch.
- **`E_INT_05`**: Post-bootstrap or route-guard check (`verifyRuntimeIntegrity`) detected key/crypto failure or removal of the `licensed` guard from any protected route; destroys `ApplicationRef` and halts rendering.
