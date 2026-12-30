# Licences tierces / Third-Party Licenses — Apsil Web (`apsil.eu`)

Version active : v0.8.25 · SDK : sc-5.0.4 (`6142464d`) · Dépôt public : `https://github.com/apsil-eu/apsil-web`

Ce document complète [LICENSE](LICENSE) (`AGPL-3.0`), [CONTRIBUTING.md](CONTRIBUTING.md) (CLA) et [NOTICE.md](NOTICE.md).  
This document supplements [LICENSE](LICENSE) (`AGPL-3.0`), [CONTRIBUTING.md](CONTRIBUTING.md) (CLA), and [NOTICE.md](NOTICE.md).

---

## Version française (FR)

### 1. Viewer autonome `packages/replay-core` (0 dépendance tierce embarquée)

- **Cible hors-ligne (`file://`) & cible web (`CSP connect-src 'none'`)** : `0` package npm, `0` CDN, `0` URL réseau, APIs Web standard uniquement (WebGL, Canvas 2D, `DecompressionStream`, `FileReader`, WebCrypto `crypto.subtle`).
- **Zéro asset `.p4k`** extrait de *Star Citizen* : les **5 archétypes procéduraux génériques (gamme APSIL Aerospace)** (`default-pack.public.js`, **MIT**) et les 6 icônes/logos SVG (**`100 % vectoriel SVG original`**) sont originaux.
- **Pack Tier 2 optionnel (`/packs/`)** : hébergé hors GitHub, opt-in explicite de session, jamais auto-chargé, licence propriétaire non-commerciale **`All Rights Reserved`** (`hors AGPL-3.0 / hors MIT`, `https://replay.apsil.eu/packs/LICENSE_FANMADE_PACK.txt`).

### 2. Protocole & Schémas Star Citizen (`cig-oss/starcitizen-sdk`)

- Référence officielle : **`sc-5.0.4`** (commit `6142464d`, `https://github.com/cig-oss/starcitizen-sdk`), miroirs de schémas dans `apsil-contracts` (`https://github.com/apsil-eu/apsil-contracts`).
- Licence applicable : *Star Citizen Developer Terms and Licence* (100 % gratuit, autofinancé, aucune collecte de dons active ni prévue, zéro pub, zéro paywall, non-affiliation obligatoire).

### 3. Polices SIL Open Font License 1.1 (auto-hébergées)

Les **16 fichiers `.woff2`** (`design-tokens/assets/fonts/` dans `apsil-contracts`, synchronisés dans `apps/site`, `apps/portal`, `packages/replay-core`) sont couverts par **SIL OFL 1.1** (`OFL.txt`) :

| Famille | Copyright / Titulaire | Licence |
|---|---|---|
| **Chakra Petch** | Copyright 2018 The Chakra Petch Project Authors | **SIL OFL 1.1** |
| **IBM Plex Sans** | Copyright © 2017-2018 IBM Corp. (Reserved Font Name `"Plex"`) | **SIL OFL 1.1** |
| **IBM Plex Mono** | Copyright © 2017-2018 IBM Corp. (Reserved Font Name `"Plex"`) | **SIL OFL 1.1** |

- **Poids OCR de l'agent compagnon (Gate G7)** : `models/ocr_mini_cnn_v1.bin` et `v4.bin` sont distribués sous **`GNU AGPL-3.0`** avec `apsil-agent`. **Aucun fichier de police Microsoft (`.ttf`/`.otf`) n'est redistribué** ; les jeux d'entraînement internes ne sont pas redistribuables ; le fallback `Windows.Media.Ocr` reste 100 % indépendant.

### 4. API Backend `apps/api/` (`.NET 10 LTS`) — 11 paquets NuGet (4 directs + 7 transitifs)

| Paquet NuGet | Version | Type | Auteur / Éditeur | Licence |
|---|---|---|---|---|
| `Fido2` (`Fido2NetLib`) | `4.3.3` | Direct | Anders Åberg / Fido2NetLib | **MIT** |
| `Microsoft.Bcl.Cryptography` | `10.0.16` | Direct | Microsoft | **MIT** |
| `Microsoft.IdentityModel.JsonWebTokens` | `8.25.0` | Direct | Microsoft | **MIT** |
| `Npgsql` | `9.0.3` | Direct | Npgsql Development Team | **PostgreSQL License** |
| `Fido2.Models` (`Fido2NetLib`) | `4.3.3` | Transitif | Anders Åberg / Fido2NetLib | **MIT** |
| `libsodium` | `1.0.20.1` | Transitif | Copyright © 2024 Frank Denis (empaqueté NuGet) | **ISC** |
| `Microsoft.Bcl.Memory` | `9.0.14` | Transitif | Microsoft | **MIT** |
| `Microsoft.IdentityModel.Abstractions` | `8.25.0` | Transitif | Microsoft | **MIT** |
| `Microsoft.IdentityModel.Logging` | `8.25.0` | Transitif | Microsoft | **MIT** |
| `Microsoft.IdentityModel.Tokens` | `8.25.0` | Transitif | Microsoft | **MIT** |
| `NSec.Cryptography` | `25.4.0` | Transitif | Copyright © 2025 Klaus Hartke / NSec | **MIT** |

### 5. Outils de QA (non distribués) & Contact

- **Microsoft Edge Headless (CDP)** (Microsoft Software License Terms), **Windows PowerShell 5.1** (Microsoft Windows EULA), **Node.js**, **Git** (GPL-2.0), **GitHub CLI `gh`** (MIT).
- Contact support, vie privée & incidents (24 h) : `contact@apsil.eu` (`https://apsil.eu`).

---

## English Version (EN)

### 1. Standalone viewer `packages/replay-core` (0 embedded third-party dependencies)

- **Offline (`file://`) & web (`CSP connect-src 'none'`) targets**: `0` npm packages, `0` CDNs, `0` network URLs, standard Web APIs only (WebGL, Canvas 2D, `DecompressionStream`, `FileReader`, WebCrypto `crypto.subtle`).
- **Zero `.p4k` assets** extracted from *Star Citizen*: the **18 generic procedural v2 archetypes** (`default-pack.public.js`, **MIT**) and the 6 SVG icons/logos (**`100% original vector SVG`**) are original.
- **Optional Tier 2 pack (`/packs/`)**: hosted off GitHub, explicit session opt-in, never auto-loaded, proprietary non-commercial license **`All Rights Reserved`** (`outside AGPL-3.0 / outside MIT`, `https://replay.apsil.eu/packs/LICENSE_FANMADE_PACK.txt`).

### 2. Star Citizen Protocol & Schemas (`cig-oss/starcitizen-sdk`)

- Official reference: **`sc-5.0.4`** (commit `6142464d`, `https://github.com/cig-oss/starcitizen-sdk`), schema mirrors in `apsil-contracts` (`https://github.com/apsil-eu/apsil-contracts`).
- Governing license: *Star Citizen Developer Terms and Licence* (100% free, self-funded, no active or planned donation collection, zero ads, zero paywalls, mandatory non-affiliation).

### 3. SIL Open Font License 1.1 Fonts (self-hosted)

All **16 `.woff2` files** (from `apsil-contracts` `design-tokens/assets/fonts/`, synced to `apps/site`, `apps/portal`, `packages/replay-core`) are licensed under **SIL OFL 1.1** (`OFL.txt`):

| Family | Copyright Holder | License |
|---|---|---|
| **Chakra Petch** | Copyright 2018 The Chakra Petch Project Authors | **SIL OFL 1.1** |
| **IBM Plex Sans** | Copyright © 2017-2018 IBM Corp. (Reserved Font Name `"Plex"`) | **SIL OFL 1.1** |
| **IBM Plex Mono** | Copyright © 2017-2018 IBM Corp. (Reserved Font Name `"Plex"`) | **SIL OFL 1.1** |

- **Companion agent OCR weights (Gate G7)**: `models/ocr_mini_cnn_v1.bin` and `v4.bin` are distributed under **`GNU AGPL-3.0`** with `apsil-agent`. **Zero Microsoft font files (`.ttf`/`.otf`) are redistributed**; internal training datasets are not redistributable; the `Windows.Media.Ocr` fallback remains 100% independent.

### 4. Backend API `apps/api/` (`.NET 10 LTS`) — 11 NuGet packages (4 direct + 7 transitive)

| NuGet Package | Version | Kind | Author / Publisher | License |
|---|---|---|---|---|
| `Fido2` (`Fido2NetLib`) | `4.3.3` | Direct | Anders Åberg / Fido2NetLib | **MIT** |
| `Microsoft.Bcl.Cryptography` | `10.0.16` | Direct | Microsoft | **MIT** |
| `Microsoft.IdentityModel.JsonWebTokens` | `8.25.0` | Direct | Microsoft | **MIT** |
| `Npgsql` | `9.0.3` | Direct | Npgsql Development Team | **PostgreSQL License** |
| `Fido2.Models` (`Fido2NetLib`) | `4.3.3` | Transitive | Anders Åberg / Fido2NetLib | **MIT** |
| `libsodium` | `1.0.20.1` | Transitive | Copyright © 2024 Frank Denis (NuGet package) | **ISC** |
| `Microsoft.Bcl.Memory` | `9.0.14` | Transitive | Microsoft | **MIT** |
| `Microsoft.IdentityModel.Abstractions` | `8.25.0` | Transitive | Microsoft | **MIT** |
| `Microsoft.IdentityModel.Logging` | `8.25.0` | Transitive | Microsoft | **MIT** |
| `Microsoft.IdentityModel.Tokens` | `8.25.0` | Transitive | Microsoft | **MIT** |
| `NSec.Cryptography` | `25.4.0` | Transitive | Copyright © 2025 Klaus Hartke / NSec | **MIT** |

### 5. QA Tools (not distributed) & Contact

- **Microsoft Edge Headless (CDP)** (Microsoft Software License Terms), **Windows PowerShell 5.1** (Microsoft Windows EULA), **Node.js**, **Git** (GPL-2.0), **GitHub CLI `gh`** (MIT).
- Support, privacy & 24h incident contact: `contact@apsil.eu` (`https://apsil.eu`).
