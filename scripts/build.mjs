// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import {
  encodeMaskedKeyMap,
  loadIntegritySigningKey,
  loadProductionLicenseKeys,
} from './crypto-utils.mjs';
import { hardenDist } from './harden.mjs';

const rootDir = process.cwd();
const buildEpoch = Number(process.env.DAPH_BUILD_EPOCH) || Math.floor(Date.now() / 1000);

const licenseKeys = loadProductionLicenseKeys(rootDir);
const maskedLicense = encodeMaskedKeyMap(licenseKeys);

const integritySigning = loadIntegritySigningKey(rootDir);
const maskedIntegrity = encodeMaskedKeyMap({
  [integritySigning.kid]: integritySigning.publicKeyHex,
});

const ngBin = path.join(
  rootDir,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'ng.cmd' : 'ng',
);

const args = [
  'build',
  '--configuration',
  'production',
  '--define',
  'DAPH_ALLOW_MOCK=false',
  '--define',
  'DAPH_INTEGRITY_ENABLED=true',
  '--define',
  `DAPH_BUILD_EPOCH=${buildEpoch}`,
  '--define',
  `DAPH_LICENSE_KEYS_BLOB=${JSON.stringify(maskedLicense.blob)}`,
  '--define',
  `DAPH_LICENSE_KEYS_DIGEST=${JSON.stringify(maskedLicense.digest)}`,
  '--define',
  `DAPH_INTEGRITY_KEYS_BLOB=${JSON.stringify(maskedIntegrity.blob)}`,
  '--define',
  `DAPH_INTEGRITY_KEYS_DIGEST=${JSON.stringify(maskedIntegrity.digest)}`,
];

execFileSync(ngBin, args, {
  cwd: rootDir,
  stdio: 'inherit',
});

hardenDist({ rootDir, buildEpoch });
