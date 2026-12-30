APSIL REPLAY — DOSSIER DE PACK PERSONNALISE (custom-pack/)
==========================================================

FR :
Placez ici un fichier JS de pack communautaire nomme exactement `pack.js`
(par exemple `apsil-base-pack.js` telecharge depuis https://apsil.eu/packs.html,
ou tout wrapper communautaire definissant `window.__APSIL_CUSTOM_PACK_GZ_B64__`).

- Si ce fichier reste le stub MIT par defaut (`null`), Apsil Replay demarre avec
  les 18 archetypes proceduraux MIT integres, sans requete reseau et sans erreur.
- Si vous remplacez `pack.js` par votre pack (en usage local `file://` ou sur une
  instance web auto-hebergee), le viewer le charge automatiquement au demarrage,
  sans popup et sans cookie.
- Pour revenir au mode MIT par defaut, restaurez la ligne :
  window.__APSIL_CUSTOM_PACK_GZ_B64__ = null;

EN :
Drop a community pack JS wrapper named exactly `pack.js` in this folder
(for example `apsil-base-pack.js` downloaded from https://apsil.eu/packs.html,
or any community wrapper assigning `window.__APSIL_CUSTOM_PACK_GZ_B64__`).

- While this file stays the default MIT stub (`null`), Apsil Replay boots with
  the 18 built-in MIT procedural archetypes, zero network requests, zero errors.
- If you replace `pack.js` with your pack (local `file://` or self-hosted web),
  the viewer auto-loads it on startup with zero popup and zero cookies.
- To revert to the MIT default, restore:
  window.__APSIL_CUSTOM_PACK_GZ_B64__ = null;
