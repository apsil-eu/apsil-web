# Politique de sécurité / Security Policy — Apsil Web

Version active : v0.8.25 · Dépôt public : `https://github.com/apsil-eu/apsil-web`

---

## Version française (FR)

- **Signalement privé** : envoyez toute vulnérabilité à `contact@apsil.eu` avec l'objet `[INCIDENT-SEC]`.
- **Délai de notification (CIG Developer Terms §5 / RGPD Art. 33–34)** : confinement cible `< 2 h`, notification sous **24 heures** à RSI Support et aux utilisateurs concernés pour tout incident mettant en risque le SDK ou des comptes.
- **Isolation CSP stricte** (`apps/site/`, `packages/replay-core/`) :
  `default-src 'self'; connect-src 'none'; img-src 'self' data:; font-src 'self'; style-src 'self'; script-src 'self';`
  (`0 style=`, `0 .style.`, zéro `fetch()` / `XHR` / CDN externe).
- **Durcissements API `.NET 10 LTS` (`apps/api/`)** :
  - Profil `public-local` : l'endpoint d'émission de certificats, `IssueInstallCert` et `APSIL_SHARE_CERT_ES256_PEM*` exclus à la compilation (`#if BUILD_FULL_LAB`, RBAC `tester`/`admin` requis même en `full-lab`). Aucun fallback silencieux sur la clé JWT hors Development.
  - Plafonds HTTP (`MaxRequestBodySize = 65536`, `FormOptions.BufferBodyLengthLimit = 65536`, lecture stream bornée incluant `Transfer-Encoding: chunked`) avec réponses JSON structurées `{ "error", "error_description" }`.
  - Limitation de débit (`RateBuckets`) indexée par HMAC-SHA256 avec sel éphémère en RAM (zéro adresse IP en clair conservée en mémoire).
- **Vérificateur `DebriefShare`** : `PINNED_ROOT_KEYS = []` en production (renvoie `FEATURE_LOCKED_PENDING_AGREEMENT`) tant qu'aucun accord écrit RSI n'est reçu. Validation stricte de l'alphabet/longueur base64 avant `atob()` et assainissement SVG (`sanitizeOfflineSvg`) sur `svgDataUrl`.

---

## English Version (EN)

- **Private disclosure**: report any vulnerability to `contact@apsil.eu` with subject `[INCIDENT-SEC]`.
- **Notification SLA (CIG Developer Terms §5 / GDPR Art. 33–34)**: target containment `< 2 h`, notification within **24 hours** to RSI Support and affected users for any incident impacting SDK materials or user accounts.
- **Strict CSP isolation** (`apps/site/`, `packages/replay-core/`):
  `default-src 'self'; connect-src 'none'; img-src 'self' data:; font-src 'self'; style-src 'self'; script-src 'self';`
  (`0 style=`, `0 .style.`, zero `fetch()` / `XHR` / external CDNs).
- **`.NET 10 LTS` API hardening (`apps/api/`)**:
  - `public-local` profile: the certificate-issuance endpoint, `IssueInstallCert`, and `APSIL_SHARE_CERT_ES256_PEM*` compiled out (`#if BUILD_FULL_LAB`, RBAC `tester`/`admin` enforced in `full-lab`). No silent fallback to the JWT key outside Development.
  - Request body caps (`MaxRequestBodySize = 65536`, `FormOptions.BufferBodyLengthLimit = 65536`, bounded stream reading including `Transfer-Encoding: chunked`) returning structured JSON `{ "error", "error_description" }`.
  - Rate-limiting buckets (`RateBuckets`) keyed with an ephemeral RAM HMAC-SHA256 salt (zero plaintext IP addresses kept in memory).
- **`DebriefShare` verifier**: `PINNED_ROOT_KEYS = []` in production (returns `FEATURE_LOCKED_PENDING_AGREEMENT`) until written RSI approval is granted. Strict base64 alphabet/length validation before `atob()` and SVG sanitization (`sanitizeOfflineSvg`) on `svgDataUrl`.
