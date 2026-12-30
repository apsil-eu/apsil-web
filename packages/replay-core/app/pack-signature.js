(function (global) {
  'use strict';

  var OFFICIAL_PACK_KEYS = [
    {
      kty: 'EC',
      crv: 'P-256',
      alg: 'ES256',
      use: 'sig',
      kid: '0024bed2f4020612',
      x: 'yBXI0uauMi7581Rn3cdQlGqFmVDvFeGpoPw8f8MRZ8M',
      y: 'desaoQ7FTp9j3M29HIUs4SEY5a6eSdHKPpJLDRJUDC0'
    }
  ];

  function canonicalizeValue(val) {
    if (val === null || val === undefined) return 'null';
    var t = typeof val;
    if (t === 'boolean' || t === 'number') {
      if (t === 'number' && !isFinite(val)) return 'null';
      return JSON.stringify(val);
    }
    if (t === 'string') return JSON.stringify(val);
    if (Array.isArray(val)) {
      var items = [];
      for (var i = 0; i < val.length; i++) {
        items.push(canonicalizeValue(val[i]));
      }
      return '[' + items.join(',') + ']';
    }
    if (t === 'object') {
      var keys = Object.keys(val).sort(function (a, b) {
        return a < b ? -1 : (a > b ? 1 : 0);
      });
      var pairs = [];
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (val[key] === undefined) continue;
        pairs.push(JSON.stringify(key) + ':' + canonicalizeValue(val[key]));
      }
      return '{' + pairs.join(',') + '}';
    }
    return 'null';
  }

  function canonicalizePackPayload(packObj) {
    if (!packObj || typeof packObj !== 'object') {
      throw new Error('Invalid pack object');
    }
    var cloneMeta = {};
    if (packObj.meta && typeof packObj.meta === 'object') {
      var mk = Object.keys(packObj.meta);
      for (var i = 0; i < mk.length; i++) {
        if (mk[i] === 'signature') continue;
        cloneMeta[mk[i]] = packObj.meta[mk[i]];
      }
    }
    var payloadObj = {};
    var pk = Object.keys(packObj);
    for (var j = 0; j < pk.length; j++) {
      payloadObj[pk[j]] = pk[j] === 'meta' ? cloneMeta : packObj[pk[j]];
    }
    return canonicalizeValue(payloadObj);
  }

  function base64UrlToBytes(b64u) {
    if (typeof b64u !== 'string' || !/^[A-Za-z0-9_-]+$/.test(b64u)) {
      return null;
    }
    var b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
    while ((b64.length % 4) !== 0) b64 += '=';
    var bin;
    if (typeof atob === 'function') {
      bin = atob(b64);
    } else if (typeof Buffer !== 'undefined') {
      var buf = Buffer.from(b64, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    } else {
      return null;
    }
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i) & 0xFF;
    }
    return out;
  }

  function bytesToHex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) {
      var h = bytes[i].toString(16);
      out += h.length === 1 ? ('0' + h) : h;
    }
    return out;
  }

  function getSubtleCrypto() {
    if (global && global.crypto && global.crypto.subtle) return global.crypto.subtle;
    if (typeof crypto !== 'undefined' && crypto && crypto.subtle) return crypto.subtle;
    return null;
  }

  function findTrustedKey(keys, kid) {
    if (!Array.isArray(keys) || !kid) return null;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k && k.kty === 'EC' && k.crv === 'P-256' && k.kid === kid && typeof k.x === 'string' && typeof k.y === 'string') {
        return k;
      }
    }
    return null;
  }

  function verifyPackSignature(packObj, options) {
    var opts = options || {};
    var trustedKeys = Array.isArray(opts.trustedKeys) ? opts.trustedKeys : OFFICIAL_PACK_KEYS;
    if (!packObj || typeof packObj !== 'object' || !packObj.meta || typeof packObj.meta !== 'object') {
      return Promise.resolve({ status: 'invalid', verified: false, code: 'MALFORMED_PACK', kid: null, signedUtc: null, error: 'Missing pack metadata.' });
    }
    var sig = packObj.meta.signature;
    if (sig === undefined || sig === null) {
      return Promise.resolve({ status: 'unsigned', verified: false, code: 'UNSIGNED', kid: null, signedUtc: null });
    }
    if (typeof sig !== 'object') {
      return Promise.resolve({ status: 'invalid', verified: false, code: 'SIG_MALFORMED', kid: null, signedUtc: null, error: 'Signature field is not an object.' });
    }
    var kid = typeof sig.kid === 'string' ? sig.kid.trim() : '';
    var signedUtc = typeof sig.signed_utc === 'string' ? sig.signed_utc : null;
    if (sig.alg !== 'ES256') {
      return Promise.resolve({ status: 'invalid', verified: false, code: 'UNSUPPORTED_ALG', kid: kid || null, signedUtc: signedUtc, error: 'Unsupported signature algorithm.' });
    }
    var keyJwk = findTrustedKey(trustedKeys, kid);
    if (!keyJwk) {
      return Promise.resolve({ status: 'invalid', verified: false, code: 'UNKNOWN_KEY', kid: kid || null, signedUtc: signedUtc, error: 'Signing key ID is not trusted.' });
    }
    if (typeof sig.payload_sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(sig.payload_sha256)) {
      return Promise.resolve({ status: 'invalid', verified: false, code: 'SIG_MALFORMED', kid: kid, signedUtc: signedUtc, error: 'Invalid payload_sha256 format.' });
    }
    var sigBytes = base64UrlToBytes(sig.value);
    if (!sigBytes || sigBytes.length !== 64) {
      return Promise.resolve({ status: 'invalid', verified: false, code: 'SIG_MALFORMED', kid: kid, signedUtc: signedUtc, error: 'Signature must be 64-byte IEEE P1363 base64url.' });
    }

    var subtle = getSubtleCrypto();
    if (!subtle) {
      return Promise.resolve({ status: 'unverified_no_crypto', verified: false, code: 'NO_WEBCRYPTO', kid: kid, signedUtc: signedUtc });
    }

    var canonBytes;
    try {
      canonBytes = new TextEncoder().encode(canonicalizePackPayload(packObj));
    } catch (err) {
      return Promise.resolve({ status: 'invalid', verified: false, code: 'MALFORMED_PACK', kid: kid, signedUtc: signedUtc, error: String(err && err.message ? err.message : err) });
    }

    return subtle.digest('SHA-256', canonBytes).then(function (hashBuf) {
      var actualHex = bytesToHex(new Uint8Array(hashBuf));
      if (actualHex !== sig.payload_sha256.toLowerCase()) {
        return { status: 'invalid', verified: false, code: 'HASH_MISMATCH', kid: kid, signedUtc: signedUtc, error: 'Pack payload hash mismatch.' };
      }
      var importJwk = { kty: 'EC', crv: 'P-256', x: keyJwk.x, y: keyJwk.y, ext: true, key_ops: ['verify'] };
      return subtle.importKey('jwk', importJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
        .then(function (cryptoKey) {
          return subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, cryptoKey, sigBytes, canonBytes);
        })
        .then(function (valid) {
          if (!valid) {
            return { status: 'invalid', verified: false, code: 'SIG_INVALID', kid: kid, signedUtc: signedUtc, error: 'ES256 signature verification failed.' };
          }
          return { status: 'verified', verified: true, code: 'OK', kid: kid, signedUtc: signedUtc };
        });
    }).catch(function (err) {
      return { status: 'invalid', verified: false, code: 'SIG_INVALID', kid: kid, signedUtc: signedUtc, error: String(err && err.message ? err.message : err) };
    });
  }

  var api = {
    OFFICIAL_PACK_KEYS: OFFICIAL_PACK_KEYS,
    canonicalizeValue: canonicalizeValue,
    canonicalizePackPayload: canonicalizePackPayload,
    verifyPackSignature: verifyPackSignature
  };

  if (global) {
    var internal = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});
    internal.packSignature = api;
    global.ApsilPackSignature = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
