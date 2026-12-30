import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ds = require('../app/debrief-share.js');
const subtle = globalThis.crypto.subtle;

function b64urlEncodeBytes(u8) {
  return Buffer.from(u8).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlEncodeJson(obj) {
  return b64urlEncodeBytes(new TextEncoder().encode(JSON.stringify(obj)));
}
async function sha256Hex(u8) {
  const digest = await subtle.digest('SHA-256', u8);
  return Buffer.from(digest).toString('hex');
}
async function genP256() {
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await subtle.exportKey('jwk', kp.publicKey);
  const kid = (await sha256Hex(new TextEncoder().encode(jwk.x + '.' + jwk.y))).slice(0, 16);
  return { privateKey: kp.privateKey, publicJwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, kid };
}
async function signP1363(privateKey, text) {
  const sig = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(text));
  return b64urlEncodeBytes(new Uint8Array(sig));
}
async function buildSignedPackage(root, install, opts = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const createdMs = opts.createdMs ?? (nowSec * 1000);
  const expiresMs = opts.expiresMs ?? (createdMs + 7 * 86400000);
  const certIat = opts.certIat ?? (Math.floor(createdMs / 1000) - 60);
  const certExp = opts.certExp ?? (Math.floor(createdMs / 1000) + 90 * 86400);
  const certHeader = { alg: 'ES256', typ: 'apsil_install_cert/1', kid: root.kid };
  const certPayload = {
    schema: 'apsil_install_cert/1',
    iss: 'api.apsil.eu',
    aud: 'apsil-debrief-verify',
    sub: 'install:' + install.kid,
    kid: install.kid,
    iat: certIat,
    exp: certExp,
    jwk: opts.certJwk ?? install.publicJwk
  };
  const h = b64urlEncodeJson(certHeader);
  const p = b64urlEncodeJson(certPayload);
  const certSig = await signP1363(root.privateKey, h + '.' + p);
  const payloadBytes = opts.payloadBytes ?? new TextEncoder().encode('SYNTH-APREPLAY-PAYLOAD');
  const hash = await sha256Hex(payloadBytes);

  const manifest = {
    schema: 'apsil_share_manifest/1',
    purpose: 'post_session_debrief',
    sender_display_name: 'WingLead',
    recording: { start_utc: new Date(createdMs - 60000).toISOString(), end_utc: new Date(createdMs).toISOString(), frames: 12, sha256: hash },
    recipients_scope: 'participants_of_engagement',
    field_profile: 'debrief_v1',
    includes_telemetry: true,
    created_utc: new Date(createdMs).toISOString(),
    expires_utc: new Date(expiresMs).toISOString(),
    tool: { name: 'Apsil Agent', version: '0.7.6', sdk: 'sc-telemetry-v1' }
  };
  const canon = ds.canonicalizeManifest(manifest);
  const sigVal = await signP1363(install.privateKey, canon);
  manifest.signature = {
    alg: 'ES256',
    key_id: install.kid,
    public_key: install.publicJwk,
    install_cert: h + '.' + p + '.' + certSig,
    value: sigVal
  };
  return {
    schema: 'apsil_debrief_package/1',
    manifest,
    payload: { format: 'apreplay', filename: 'test.debrief.apreplay', encoding: 'base64', data_b64: Buffer.from(payloadBytes).toString('base64') }
  };
}

const root = await genP256();
const rogue = await genP256();
const install = await genP256();
const install2 = await genP256();
const trusted = [{ kid: root.kid, ...root.publicJwk }];

// Canonicalization check (keys sorted, signature omitted)
const canonSample = ds.canonicalizeManifest({ z: 1, signature: { alg: 'ES256' }, a: { d: 2, c: 3 } });
assert.equal(canonSample, '{"a":{"c":3,"d":2},"z":1}', 'canonical JSON must sort recursively and drop signature');

// 1. Valid package
const valid = await buildSignedPackage(root, install);
const r1 = await ds.verifyDebriefPackage(JSON.stringify(valid), { trustedRootKeys: trusted });
assert.equal(r1.ok, true, 'valid package should pass');
assert.equal(r1.code, 'OK');
assert.equal(r1.cert.rootKid, root.kid);

// 2. Tampered payload -> SHA256_MISMATCH
const badPayload = structuredClone(valid);
badPayload.payload.data_b64 = Buffer.from('TAMPERED-BYTES').toString('base64');
assert.equal((await ds.verifyDebriefPackage(badPayload, { trustedRootKeys: trusted })).code, 'SHA256_MISMATCH');

// 3. Tampered manifest -> SIG_INVALID
const badManifest = structuredClone(valid);
badManifest.manifest.sender_display_name = 'Spoofer';
assert.equal((await ds.verifyDebriefPackage(badManifest, { trustedRootKeys: trusted })).code, 'SIG_INVALID');

// 4. Expired -> EXPIRED
const nowMs = Date.now();
const expired = await buildSignedPackage(root, install, { createdMs: nowMs - 10 * 86400000, expiresMs: nowMs - 1000 });
assert.equal((await ds.verifyDebriefPackage(expired, { trustedRootKeys: trusted, nowMs })).code, 'EXPIRED');

// 5. >30 days TTL -> EXPIRY_EXCEEDS_30D
const tooLong = await buildSignedPackage(root, install, { createdMs: nowMs, expiresMs: nowMs + 31 * 86400000 });
assert.equal((await ds.verifyDebriefPackage(tooLong, { trustedRootKeys: trusted, nowMs })).code, 'EXPIRY_EXCEEDS_30D');

// 6. Untrusted root -> CERT_UNTRUSTED_ROOT
const untrusted = await buildSignedPackage(rogue, install);
assert.equal((await ds.verifyDebriefPackage(untrusted, { trustedRootKeys: trusted })).code, 'CERT_UNTRUSTED_ROOT');

// 7. Cert key mismatch -> CERT_KEY_MISMATCH
const keyMismatch = await buildSignedPackage(root, install, { certJwk: install2.publicJwk });
assert.equal((await ds.verifyDebriefPackage(keyMismatch, { trustedRootKeys: trusted })).code, 'CERT_KEY_MISMATCH');

// 8. Expired cert -> CERT_EXPIRED
const expiredCert = await buildSignedPackage(root, install, { certIat: Math.floor(nowMs / 1000) - 200 * 86400, certExp: Math.floor(nowMs / 1000) - 10 * 86400 });
assert.equal((await ds.verifyDebriefPackage(expiredCert, { trustedRootKeys: trusted, nowMs })).code, 'CERT_EXPIRED');

// 9. Co-presence verified & mismatch
const baseT = Date.parse('2026-12-26T00:00:00Z');
const mkFrames = (tOffsetMs, x, y, planet) => Array.from({ length: 10 }, (_, i) => ({
  timestampUtc: new Date(baseT + tOffsetMs + i * 1000).toISOString(),
  worldFrame: 'PLANET_FIXED',
  planet,
  worldPos: { x: x + i, y, z: 100 }
}));
const copOk = ds.evaluateCopresence([{ frames: mkFrames(0, 0, 0, 'Daymar') }], { frames: mkFrames(0, 500, 0, 'Daymar') });
assert.equal(copOk.ok, true);
assert.equal(copOk.status, 'verified');

const copFail = ds.evaluateCopresence([{ frames: mkFrames(0, 0, 0, 'Daymar') }], { frames: mkFrames(3600000, 500000, 0, 'Hurston') });
assert.equal(copFail.ok, false);
assert.equal(copFail.status, 'mismatch');

const copFar = ds.evaluateCopresence([{ frames: mkFrames(0, 0, 0, '') }], { frames: mkFrames(0, 90000, 0, '') });
assert.equal(copFar.ok, false);
assert.equal(copFar.status, 'mismatch');

// 10. Default PINNED_ROOT_KEYS=[] lock -> FEATURE_LOCKED_PENDING_AGREEMENT
const lockedRes = await ds.verifyDebriefPackage(valid);
assert.equal(lockedRes.ok, false);
assert.equal(lockedRes.code, 'FEATURE_LOCKED_PENDING_AGREEMENT');

// 11. Invalid base64 alphabet/length rejected cleanly before atob
const badB64Pkg = structuredClone(valid);
badB64Pkg.payload.data_b64 = '!!!not-base64!!!';
assert.equal((await ds.verifyDebriefPackage(badB64Pkg, { trustedRootKeys: trusted })).code, 'INVALID_PAYLOAD');

console.log('[ALL PASS] test-debrief-share.mjs (14 assertions / 11 crypto, lock, b64 & copresence cases)');
