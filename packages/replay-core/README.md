# packages/replay-core/ — Apsil Replay (v0.8.25)

Source unique du viewer 3D/2D autonome **Apsil Replay**, servant deux cibles sans duplication :

1. **Cible web CSP stricte** (`https://replay.apsil.eu/`, `connect-src 'none'`, zéro upload, zéro CDN, zéro `'unsafe-inline'`).
2. **Cible hors-ligne `file://`** (compatible navigateur local sans serveur).

## Caractéristiques clés

- **100 % autonome hors-ligne** : `<script defer>`, `version.js` généré par `scripts/Sync-Versions.ps1`, zéro module ES, zéro `fetch()` / `XMLHttpRequest` / `WebSocket` / `EventSource`, zéro CDN.
- **CSP stricte** : `default-src 'self'; connect-src 'none'; img-src 'self' data:; font-src 'self'; style-src 'self'; script-src 'self';` (`0 style=`, `0 .style.`).
- **Jetons de design « Carbone & Ambre Avionique »** : `assets/tokens.css` (synchronisé depuis `apsil-contracts`), 16 `.woff2` SIL OFL 1.1 (`Copyright © 2017-2018 IBM Corp.`), 6 SVG **`100 % vectoriel SVG original`**.
- **Accessibilité & i18n** : thème Okabe-Ito (`[data-theme="colorblind"]`), FR/EN via `data-i18n-fr`/`data-i18n-en` + `syncLocalizedNodes()` sur le shell/modales/palette `Ctrl+K`, détection initiale `navigator.language`.
- **Formats supportés (purge complète des alias hérités)** :
  - Format binaire **`.apreplay`** (magic **`APREPLAY`**, `v1..v6`, plafond anti-bombe 64 MiB), `.jsonl`, `.apsil-session.json` (`apsil_session/1`), Data Pack `apsil_unified_pack/1` (`.json` / `.json.gz`).
  - **Tier 1 intégré (MIT)** : `default-pack.public.js` (**5 archétypes procéduraux génériques APSIL Aerospace**).
  - **Tier 2 optionnel (opt-in hors GitHub)** : `All Rights Reserved` (`hors AGPL-3.0 / hors MIT`, `https://replay.apsil.eu/packs/LICENSE_FANMADE_PACK.txt`).
- **Export WebM & PNG** : `debrief-pack.js` (`captureStream(0)` + `requestFrame()` + fallback `video/webm;codecs=vp8` + conservation ratio 21:9 + cleanup `try/finally` + toast/fallback PNG).
- **Vérificateur `DebriefShare` (`.apdebrief`, verrouillé)** : `app/debrief-share.js` public auditable mais **`PINNED_ROOT_KEYS = []`** → renvoie `FEATURE_LOCKED_PENDING_AGREEMENT` (FR/EN) tant qu'aucun accord écrit RSI n'est publié. Validation stricte base64 avant `atob()`.

## Validation

```powershell
node .\tests\test-debrief-share.mjs
powershell -ExecutionPolicy Bypass -File .\tests\verify_viewer.ps1
```

## Indépendance & Licence

Outil communautaire indépendant, gratuit, **100 % autofinancé** (aucune collecte de dons active ni prévue) et open-source (**`AGPL-3.0`** ; `default-pack.public.js` **MIT**), ni affilié, ni approuvé, ni supporté par Roberts Space Industries (RSI) ou Cloud Imperium Games (CIG).  
Dépôt : `https://github.com/apsil-eu/apsil-web` · Site : `https://apsil.eu` · Contact : `contact@apsil.eu`
