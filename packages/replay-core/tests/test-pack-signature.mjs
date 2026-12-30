#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packSig = require(path.resolve(__dirname, '../app/pack-signature.js'));

function signPack(packObj, privPem, kid, signedUtc = '2026-12-27T15:00:00Z') {
  const clone = structuredClone(packObj);
  if (clone.meta) delete clone.meta.signature;
  const canon = packSig.canonicalizePackPayload(clone);
  const canonBuf = Buffer.from(canon, 'utf8');
  const payloadSha = crypto.createHash('sha256').update(canonBuf).digest('hex');
  const sigBuf = crypto.sign('sha256', canonBuf, { key: privPem, dsaEncoding: 'ieee-p1363' });
  clone.meta.signature = {
    alg: 'ES256',
    kid,
    signed_utc: signedUtc,
    payload_sha256: payloadSha,
    value: sigBuf.toString('base64url')
  };
  return clone;
}

async function main() {
  let checks = 0;

  // 1. Unsigned community pack allowed
  const unsignedPack = {
    meta: { schema: 'apsil_unified_pack/1', pack_format: '2.0', profile: 'community' },
    ships: [],
    models_3d: {},
    interiors_25d: {}
  };
  const rUnsigned = await packSig.verifyPackSignature(unsignedPack);
  assert.equal(rUnsigned.status, 'unsigned');
  assert.equal(rUnsigned.verified, false);
  assert.equal(rUnsigned.code, 'UNSIGNED');
  checks++;

  // 2. Synthetic P-256 valid signature
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pubJwk = publicKey.export({ format: 'jwk' });
  const privPem = privateKey.export({ format: 'pem', type: 'pkcs8' });
  const synthKid = crypto.createHash('sha256').update(pubJwk.x + '.' + pubJwk.y).digest('hex').slice(0, 16);
  const trusted = [{ kty: 'EC', crv: 'P-256', alg: 'ES256', kid: synthKid, x: pubJwk.x, y: pubJwk.y }];

  const signed = signPack(unsignedPack, privPem, synthKid);
  const rValid = await packSig.verifyPackSignature(signed, { trustedKeys: trusted });
  assert.equal(rValid.status, 'verified');
  assert.equal(rValid.verified, true);
  assert.equal(rValid.code, 'OK');
  assert.equal(rValid.kid, synthKid);
  checks++;

  // 3. Tampered payload -> HASH_MISMATCH
  const tamperedHash = structuredClone(signed);
  tamperedHash.meta.profile = 'evil-tampered';
  const rTamperHash = await packSig.verifyPackSignature(tamperedHash, { trustedKeys: trusted });
  assert.equal(rTamperHash.status, 'invalid');
  assert.equal(rTamperHash.code, 'HASH_MISMATCH');
  checks++;

  // 4. Tampered signature with matching payload_sha256 -> SIG_INVALID
  const tamperedSig = structuredClone(signed);
  const rawSig = Buffer.from(tamperedSig.meta.signature.value, 'base64url');
  rawSig[0] ^= 0xFF;
  tamperedSig.meta.signature.value = rawSig.toString('base64url');
  const rTamperSig = await packSig.verifyPackSignature(tamperedSig, { trustedKeys: trusted });
  assert.equal(rTamperSig.status, 'invalid');
  assert.equal(rTamperSig.code, 'SIG_INVALID');
  checks++;

  // 5. Unknown key ID -> UNKNOWN_KEY
  const rUnknown = await packSig.verifyPackSignature(signed, { trustedKeys: packSig.OFFICIAL_PACK_KEYS });
  assert.equal(rUnknown.status, 'invalid');
  assert.equal(rUnknown.code, 'UNKNOWN_KEY');
  checks++;

  // 6. Optional staged Tier 2 pack verification (opt-in via APSIL_STAGED_TIER2_PACK_GZ env var)
  const stagedGz = process.env.APSIL_STAGED_TIER2_PACK_GZ || null;
  let stagedChecked = false;
  if (stagedGz && fs.existsSync(stagedGz)) {
    const gz = fs.readFileSync(stagedGz);
    const jsonTxt = zlib.gunzipSync(gz).toString('utf8');
    const fanmadeObj = JSON.parse(jsonTxt);
    const rOfficial = await packSig.verifyPackSignature(fanmadeObj);
    assert.equal(rOfficial.status, 'verified', 'Staged Tier 2 pack failed verification: ' + JSON.stringify(rOfficial));
    assert.equal(rOfficial.verified, true);
    assert.equal(rOfficial.kid, '0024bed2f4020612');
    checks++;

    const badOfficial = structuredClone(fanmadeObj);
    badOfficial.meta.profile = 'tampered-tier2';
    const rBadOfficial = await packSig.verifyPackSignature(badOfficial);
    assert.equal(rBadOfficial.status, 'invalid');
    checks++;
    stagedChecked = true;
  }

  console.log(`[PASS] test-pack-signature.mjs (${checks} checks, staged_tier2_verified=${stagedChecked})`);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
