# Notice de conformité, indépendance et vie privée / Compliance, Independence & Privacy Notice — Apsil Web

SDK : `sc-5.0.4` (`6142464d`) · Dépôt public : `https://github.com/apsil-eu/apsil-web`

---

## Version française (FR)

- **Indépendance** : Apsil (`apsil.eu`) est un outil communautaire indépendant, gratuit et open-source, ni affilié, ni approuvé, ni sponsorisé, ni supporté par Roberts Space Industries (RSI) ou Cloud Imperium Games (CIG).
- **Licences & frontière 3 tiers** :
  - Code applicatif (`apsil-web` et `apsil-agent`) : **`GNU AGPL-3.0`** (contributions sous **DCO 1.1 / *inbound=outbound* `AGPL-3.0`** dans [CONTRIBUTING.md](CONTRIBUTING.md), sans dual-licensing commercial ; lien source `AGPL-3.0 §13` vers `https://github.com/apsil-eu/apsil-web`).
  - Contrats (`apsil-contracts`) et **Tier 1** (`packages/replay-core/default-pack.public.js` : archétypes procéduraux génériques originaux, `100 % vectoriel SVG original`) : **MIT** (+ **SIL OFL 1.1** pour les polices).
  - Poids OCR entraînés de l'agent compagnon (`models/ocr_mini_cnn_v1.bin`, `v4.bin`) : distribués sous **`GNU AGPL-3.0`** avec `apsil-agent` (Gate G7 : aucun fichier de police Microsoft redistribué, jeux d'entraînement internes non redistribuables, fallback `Windows.Media.Ocr` indépendant).
  - **Tier 2** (`/packs/apsil-base-pack.js`, `.json.gz`, `.sha256`) : **propriétaire non-commercial (`All Rights Reserved`, hors `AGPL-3.0` / hors `MIT`)**, hébergé séparément (opt-in explicite de session, hors GitHub, jamais auto-chargé), usage personnel gratuit uniquement (`https://replay.apsil.eu/packs/LICENSE_FANMADE_PACK.txt`).
- **Fonctions locales `public-local` & verrou `DebriefShare`** :
  - Côté Agent (`.NET 10 LTS`, zéro droit admin) : `SoloHud` et alertes `Audio` sont passifs, locaux et désactivés par défaut (`Enabled = false`) ; `OcrShareExporter` exporte uniquement des positions OCR brutes (`0` octet gRPC, `0` identifiant).
  - `DebriefShare` (`.apdebrief`) : l'exportateur et l'endpoint d'émission de certificats sont strictement exclus des builds `public-local` et des dépôts publics en attente d'accord écrit RSI. Le vérificateur `packages/replay-core/app/debrief-share.js` et les schémas `debrief/` sont publics et auditables mais **verrouillés cryptographiquement (`PINNED_ROOT_KEYS = []`)** en attente d'accord écrit RSI (`FEATURE_LOCKED_PENDING_AGREEMENT`).
- **Compatibilité** : Compatible avec Star Citizen 5.0+ (Telemetry SDK `sc-5.0.4`, commit `6142464d`). Format binaire `.apreplay` (`APREPLAY`, `v1..v6`).
- **Financement** : **100 % autofinancé**, zéro publicité, zéro sponsor commercial, zéro paywall, **aucune collecte de dons active ni prévue**.
- **Vie privée & RGPD** : le lecteur web (`packages/replay-core`) et la vitrine (`apps/site`) fonctionnent sans upload sous `CSP connect-src 'none'`. Les comptes portail (optionnels, Discord OAuth2 / Passkeys) sont hébergés dans l'UE (DE/FR), sans conservation d'IP en clair (sel HMAC-SHA256 éphémère en RAM). Contact support, vie privée & notification d'incident sous **24 h** : `contact@apsil.eu`.
- **Inventaire des licences tierces** : voir [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

---

## English Version (EN)

- **Independence**: Apsil (`apsil.eu`) is an independent, free, and open-source community tool, neither affiliated with, endorsed by, sponsored by, nor supported by Roberts Space Industries (RSI) or Cloud Imperium Games (CIG).
- **Licenses & 3-tier boundary**:
  - Application code (`apsil-web` and `apsil-agent`): **`GNU AGPL-3.0`** (contributions under **DCO 1.1 / *inbound=outbound* `AGPL-3.0`** in [CONTRIBUTING.md](CONTRIBUTING.md), zero commercial dual-licensing; `AGPL-3.0 §13` source link to `https://github.com/apsil-eu/apsil-web`).
  - Contracts (`apsil-contracts`) and **Tier 1** (`packages/replay-core/default-pack.public.js`: original generic procedural archetypes, `100% original vector SVG`): **MIT** (+ **SIL OFL 1.1** for fonts).
  - Companion agent trained OCR weights (`models/ocr_mini_cnn_v1.bin`, `v4.bin`): distributed under **`GNU AGPL-3.0`** with `apsil-agent` (Gate G7: zero Microsoft font files redistributed, internal training datasets not redistributable, independent `Windows.Media.Ocr` fallback).
  - **Tier 2** (`/packs/apsil-base-pack.js`, `.json.gz`, `.sha256`): **proprietary non-commercial (`All Rights Reserved`, outside `AGPL-3.0` / outside `MIT`)**, hosted separately (explicit session opt-in, off GitHub, never auto-loaded), free personal use only (`https://replay.apsil.eu/packs/LICENSE_FANMADE_PACK.txt`).
- **`public-local` features & `DebriefShare` lock**:
  - Agent side (`.NET 10 LTS`, zero admin rights): `SoloHud` and local `Audio` alerts are passive, local, and disabled by default (`Enabled = false`); `OcrShareExporter` exports raw OCR positions only (`0` gRPC bytes, `0` identifiers).
  - `DebriefShare` (`.apdebrief`): the exporter and certificate-issuance endpoint are strictly excluded from `public-local` builds and public repositories pending written RSI approval. The verifier `packages/replay-core/app/debrief-share.js` and `debrief/` schemas are public for auditability but **cryptographically locked (`PINNED_ROOT_KEYS = []`)** pending written RSI approval (`FEATURE_LOCKED_PENDING_AGREEMENT`).
- **Compatibility**: Compatible with Star Citizen 5.0+ (Telemetry SDK `sc-5.0.4`, commit `6142464d`). Binary `.apreplay` format (`APREPLAY`, `v1..v6`).
- **Funding**: **100% self-funded**, zero ads, zero commercial sponsors, zero paywalls, **no active or planned donation collection**.
- **Privacy & GDPR**: the web viewer (`packages/replay-core`) and landing site (`apps/site`) operate with zero uploads under `CSP connect-src 'none'`. Optional portal accounts (Discord OAuth2 / Passkeys) are hosted in the EU (DE/FR), with zero plaintext IP retention (ephemeral RAM HMAC-SHA256 salt). Support, privacy & **24h** incident contact: `contact@apsil.eu`.
- **Third-party inventory**: see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
