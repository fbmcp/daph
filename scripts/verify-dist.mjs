// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import {
  loadIntegritySigningKey,
  loadProductionLicenseKeys,
  sha512Hex,
  sriSha384,
  verifyManifestSignature,
} from './crypto-utils.mjs';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist/daph/browser');

const EXCLUDED_EXACT = new Set(['config.json', 'daph.lic', 'integrity.json']);
function isExcludedRelPath(relPosix) {
  return EXCLUDED_EXACT.has(relPosix) || relPosix === 'brand' || relPosix.startsWith('brand/');
}

function walkFiles(dir, baseDir = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      const relPosix = path.relative(baseDir, full).split(path.sep).join('/');
      out.push({ full, relPosix });
    }
  }
  return out;
}

function verifyDistDirectory(dir, expectedPublicKeyHex, checkForbiddenStrings = true) {
  assert.ok(fs.existsSync(dir), `Missing dist directory: ${dir}`);

  const jsFiles = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
  assert.ok(jsFiles.some((f) => /^main-[A-Za-z0-9_-]+\.js$/.test(f)), 'Missing main-*.js');

  if (checkForbiddenStrings) {
    const prodKeys = Object.values(loadProductionLicenseKeys(rootDir));
    const forbiddenLiterals = [
      ...prodKeys,
      'Ed25519 signature verification failed',
      'Unknown signing key id',
      'Mock mode: no license is checked',
      'scripted demo assistant',
    ];
    for (const fileName of jsFiles) {
      assert.ok(!/mock/i.test(fileName), `Mock chunk leaked into dist: ${fileName}`);
      const content = fs.readFileSync(path.join(dir, fileName), 'utf8');
      for (const lit of forbiddenLiterals) {
        assert.ok(
          !content.toLowerCase().includes(lit.toLowerCase()),
          `Forbidden plaintext marker '${lit}' found in ${fileName}`,
        );
      }
      // Ensure valid ES module syntax after obfuscation.
      esbuild.transformSync(content, { loader: 'js', format: 'esm' });
    }
  }

  // Verify index.html SRI attributes for all local script/stylesheet tags.
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const scriptMatches = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+\.js)"[^>]*>/gi)];
  assert.ok(scriptMatches.length > 0, 'No <script src="*.js"> found in index.html');
  for (const m of scriptMatches) {
    const tag = m[0];
    const src = m[1];
    const sri = /\bintegrity="(sha384-[^"]+)"/i.exec(tag)?.[1];
    assert.ok(sri, `Missing sha384 integrity attribute on script '${src}'`);
    const actualSri = sriSha384(fs.readFileSync(path.join(dir, src)));
    assert.equal(sri, actualSri, `SRI mismatch for script '${src}'`);
  }

  const linkMatches = [...html.matchAll(/<link\b[^>]*\bhref="([^"]+\.css)"[^>]*>/gi)].filter((m) =>
    /\brel=["']?stylesheet["']?/i.test(m[0]),
  );
  assert.ok(linkMatches.length > 0, 'No stylesheet <link> found in index.html');
  for (const m of linkMatches) {
    const tag = m[0];
    const href = m[1];
    const sri = /\bintegrity="(sha384-[^"]+)"/i.exec(tag)?.[1];
    assert.ok(sri, `Missing sha384 integrity attribute on stylesheet '${href}'`);
    const actualSri = sriSha384(fs.readFileSync(path.join(dir, href)));
    assert.equal(sri, actualSri, `SRI mismatch for stylesheet '${href}'`);
  }

  // Verify signed integrity.json manifest and every file hash/size.
  const envelope = JSON.parse(fs.readFileSync(path.join(dir, 'integrity.json'), 'utf8'));
  assert.ok(
    verifyManifestSignature(envelope, expectedPublicKeyHex),
    'integrity.json Ed25519 signature verification failed',
  );
  const manifest = JSON.parse(Buffer.from(envelope.payload, 'base64url').toString('utf8'));
  assert.equal(manifest.v, 1);
  assert.equal(manifest.component, 'daph');
  assert.ok(manifest.buildEpochUnix > 0);

  const onDisk = walkFiles(dir).filter(({ relPosix }) => !isExcludedRelPath(relPosix));
  assert.equal(
    Object.keys(manifest.files).length,
    onDisk.length,
    'Manifest file count does not match non-excluded files on disk',
  );

  for (const [relPosix] of Object.entries(manifest.files)) {
    assert.ok(!isExcludedRelPath(relPosix), `Excluded file appeared in manifest: ${relPosix}`);
  }

  for (const { full, relPosix } of onDisk) {
    const entry = manifest.files[relPosix];
    assert.ok(entry, `File missing from integrity.json: ${relPosix}`);
    const buf = fs.readFileSync(full);
    assert.equal(buf.byteLength, entry.size, `Size mismatch for ${relPosix}`);
    assert.equal(sha512Hex(buf), entry.sha512, `SHA-512 mismatch for ${relPosix}`);
  }

  return { jsCount: jsFiles.length, manifestCount: onDisk.length };
}

function runNegativeTamperTests(expectedPublicKeyHex) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'daph-verify-'));
  try {
    fs.cpSync(distDir, tmp, { recursive: true });

    // 1. Flip 1 byte in main-*.js and confirm manifest check fails.
    const mainJs = fs.readdirSync(tmp).find((f) => /^main-.*\.js$/.test(f));
    const mainPath = path.join(tmp, mainJs);
    const bytes = fs.readFileSync(mainPath);
    bytes[0] ^= 0x01;
    fs.writeFileSync(mainPath, bytes);
    assert.throws(
      () => verifyDistDirectory(tmp, expectedPublicKeyHex, false),
      /mismatch|invalid/i,
      'Expected tamper check to reject modified main-*.js',
    );

    // 2. Restore main-*.js, flip 1 bit in integrity.json signature, and confirm signature check fails.
    fs.copyFileSync(path.join(distDir, mainJs), mainPath);
    const intPath = path.join(tmp, 'integrity.json');
    const env = JSON.parse(fs.readFileSync(intPath, 'utf8'));
    const sigBuf = Buffer.from(env.sig, 'base64url');
    sigBuf[0] ^= 0x01;
    env.sig = sigBuf.toString('base64url');
    fs.writeFileSync(intPath, JSON.stringify(env));
    assert.throws(
      () => verifyDistDirectory(tmp, expectedPublicKeyHex, false),
      /signature verification failed/i,
      'Expected tamper check to reject modified integrity.json signature',
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const signing = loadIntegritySigningKey(rootDir);
const summary = verifyDistDirectory(distDir, signing.publicKeyHex, true);
runNegativeTamperTests(signing.publicKeyHex);
console.log(
  `Verified dist (${summary.jsCount} JS bundles, ${summary.manifestCount} manifest entries, SRI, syntax, negative tamper checks).`,
);
