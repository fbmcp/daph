// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import JavaScriptObfuscator from 'javascript-obfuscator';
import {
  loadIntegritySigningKey,
  sha512Hex,
  signManifestPayload,
  sriSha384,
} from './crypto-utils.mjs';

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

const MOCK_MARKERS = [
  'Mock mode: no license is checked',
  'scripted demo assistant',
  'mock-stream',
  'mock-assist',
  'mock-api',
];

function tierForChunk(fileName, code) {
  if (fileName.startsWith('main-')) return 'main';
  if (
    code.length < 40_000 &&
    /(FBM1\.|ed25519|verifyLicense|E_INT_|LicensePage|LicenseBanner)/.test(code)
  ) {
    return 'strong-small';
  }
  if (code.length < 180_000) return 'light';
  return 'skip';
}

function obfuscateCode(code, tier, seed) {
  const base = {
    compact: true,
    target: 'browser',
    seed,
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false,
    renameProperties: false,
    reservedNames: ['^ng', '^ɵ'],
    selfDefending: false,
    debugProtection: false,
    deadCodeInjection: false,
  };

  if (tier === 'main') {
    return JavaScriptObfuscator.obfuscate(code, {
      ...base,
      stringArray: true,
      stringArrayEncoding: ['base64'],
      stringArrayRotate: true,
      stringArrayShuffle: true,
      stringArrayThreshold: 1,
      splitStrings: false,
      simplify: true,
      numbersToExpressions: false,
      controlFlowFlattening: false,
    }).getObfuscatedCode();
  }

  if (tier === 'strong-small') {
    return JavaScriptObfuscator.obfuscate(code, {
      ...base,
      stringArray: true,
      stringArrayEncoding: ['rc4'],
      stringArrayRotate: true,
      stringArrayShuffle: true,
      stringArrayThreshold: 0.75,
      splitStrings: true,
      splitStringsChunkLength: 10,
      numbersToExpressions: true,
      simplify: true,
      controlFlowFlattening: true,
      controlFlowFlatteningThreshold: 0.3,
    }).getObfuscatedCode();
  }

  return JavaScriptObfuscator.obfuscate(code, {
    ...base,
    stringArray: true,
    stringArrayEncoding: ['base64'],
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayThreshold: 0.5,
    numbersToExpressions: false,
    controlFlowFlattening: false,
  }).getObfuscatedCode();
}

function injectSriIntoHtml(html, distDir) {
  const sriCache = new Map();
  const sriFor = (assetPath) => {
    const clean = assetPath.split(/[?#]/)[0];
    if (/^(https?:)?\/\//i.test(clean) || clean.startsWith('data:')) return null;
    if (!sriCache.has(clean)) {
      const full = path.join(distDir, clean);
      if (!fs.existsSync(full)) {
        throw new Error(`index.html references missing asset '${clean}'.`);
      }
      sriCache.set(clean, sriSha384(fs.readFileSync(full)));
    }
    return sriCache.get(clean);
  };

  let updated = html.replace(/<script\b([^>]*?)\bsrc="([^"]+\.js)"([^>]*)>/gi, (full, a, src, b) => {
    const sri = sriFor(src);
    if (!sri) return full;
    const pre = a.replace(/\s*\bintegrity="[^"]*"/gi, '').trimEnd();
    const post = b.replace(/\s*\bintegrity="[^"]*"/gi, '');
    return `<script${pre} src="${src}" integrity="${sri}"${post}>`;
  });

  updated = updated.replace(/<link\b([^>]*?)\bhref="([^"]+\.css)"([^>]*)>/gi, (full, a, href, b) => {
    const attrs = `${a} ${b}`;
    if (!/\brel=["']?stylesheet["']?/i.test(attrs)) return full;
    const sri = sriFor(href);
    if (!sri) return full;
    const pre = a.replace(/\s*\bintegrity="[^"]*"/gi, '').trimEnd();
    const post = b.replace(/\s*\bintegrity="[^"]*"/gi, '');
    return `<link${pre} href="${href}" integrity="${sri}"${post}>`;
  });

  return updated;
}

/** Obfuscates JS chunks, injects SHA-384 SRI into `index.html`, and writes signed `integrity.json`. */
export function hardenDist({
  rootDir = process.cwd(),
  distDir = path.join(rootDir, 'dist/daph/browser'),
  buildEpoch,
} = {}) {
  if (!fs.existsSync(distDir)) {
    throw new Error(`Build output directory not found: ${distDir}`);
  }
  const epoch = Number.isSafeInteger(buildEpoch) && buildEpoch > 0
    ? buildEpoch
    : Math.floor(Date.now() / 1000);
  const seed = (epoch % 2147483646) + 1;
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

  const stats = { main: 0, 'strong-small': 0, light: 0, skip: 0 };
  const jsFiles = fs.readdirSync(distDir).filter((f) => f.endsWith('.js')).sort();
  let mainSizeKb = '0.0';
  for (const fileName of jsFiles) {
    const full = path.join(distDir, fileName);
    const code = fs.readFileSync(full, 'utf8');
    for (const marker of MOCK_MARKERS) {
      if (code.includes(marker)) {
        throw new Error(`Mock marker '${marker}' leaked into raw bundle '${fileName}'.`);
      }
    }
    const tier = tierForChunk(fileName, code);
    stats[tier]++;
    if (tier === 'skip') continue;
    const obf = obfuscateCode(code, tier, seed);
    fs.writeFileSync(full, obf, 'utf8');
    if (tier === 'main') {
      mainSizeKb = (Buffer.byteLength(obf, 'utf8') / 1024).toFixed(1);
    }
  }

  const indexPath = path.join(distDir, 'index.html');
  const html = fs.readFileSync(indexPath, 'utf8');
  fs.writeFileSync(indexPath, injectSriIntoHtml(html, distDir), 'utf8');

  const files = {};
  const all = walkFiles(distDir).sort((a, b) => a.relPosix.localeCompare(b.relPosix));
  for (const { full, relPosix } of all) {
    if (isExcludedRelPath(relPosix)) continue;
    const buf = fs.readFileSync(full);
    files[relPosix] = {
      sha512: sha512Hex(buf),
      size: buf.byteLength,
    };
  }

  const signing = loadIntegritySigningKey(rootDir);
  const manifestPayload = {
    v: 1,
    component: 'daph',
    version: String(pkg.version),
    buildEpochUnix: epoch,
    files,
  };
  const envelope = signManifestPayload(manifestPayload, signing.privateKey, signing.kid);
  fs.writeFileSync(path.join(distDir, 'integrity.json'), JSON.stringify(envelope, null, 2) + '\n', 'utf8');

  console.log(
    `Hardened ${distDir}: main=${mainSizeKb}kB; obfuscated main=${stats.main} strong-small=${stats['strong-small']} light=${stats.light} skipped=${stats.skip}; manifest entries=${Object.keys(files).length} (kid=${signing.kid}${signing.ephemeral ? ', local-dev-key' : ''})`,
  );
  return { stats, filesCount: Object.keys(files).length, kid: signing.kid };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const epoch = Number(process.env.DAPH_BUILD_EPOCH) || undefined;
  hardenDist({ buildEpoch: epoch });
}
