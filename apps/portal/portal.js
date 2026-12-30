/* ==========================================================================
   APSIL — apps/portal (portal.js)
   Same-origin BFF (/api/*) when served over HTTP(S); graceful offline demo on file://
   Zero-build / Zero-CDN / Zero inline styles / Zero tokens in localStorage
   ========================================================================== */

(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var LANG_KEY = "apsil-lang";
  var THEME_KEY = "apsil-theme";
  var PENDING_USER_CODE_KEY = "apsil_pending_user_code";
  var USER_CODE_RE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;
  var REL = window.__APSIL_RELEASE__ || {};
  var AGENT_TAG = REL.agentTag || "";
  var SDK_TAG = REL.sdkTag || (REL.sdk && REL.sdk.tag) || "5.0+";

  var ICON_DEFS = {
    "icon-shard-ok": [
      { tag: "polygon", attrs: { points: "12 3 19.5 7.5 19.5 16.5 12 21 4.5 16.5 4.5 7.5" } },
      { tag: "path", attrs: { d: "M8.5 12.2 L11 14.8 L16 9.5" } }
    ],
    "icon-eye": [
      { tag: "path", attrs: { d: "M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z" } },
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } }
    ],
    "icon-menu": [
      { tag: "line", attrs: { x1: "4", y1: "6", x2: "20", y2: "6" } },
      { tag: "line", attrs: { x1: "4", y1: "12", x2: "20", y2: "12" } },
      { tag: "line", attrs: { x1: "4", y1: "18", x2: "20", y2: "18" } }
    ],
    "icon-home": [
      { tag: "path", attrs: { d: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" } }
    ],
    "icon-link": [
      { tag: "polyline", attrs: { points: "8 8 4 12 8 16" } },
      { tag: "polyline", attrs: { points: "16 8 20 12 16 16" } },
      { tag: "line", attrs: { x1: "14", y1: "5", x2: "10", y2: "19" } }
    ],
    "icon-devices": [
      { tag: "rect", attrs: { x: "3", y: "5", width: "18", height: "12", rx: "2" } },
      { tag: "line", attrs: { x1: "8", y1: "21", x2: "16", y2: "21" } },
      { tag: "line", attrs: { x1: "12", y1: "17", x2: "12", y2: "21" } }
    ],
    "icon-shield": [
      { tag: "path", attrs: { d: "M12 3l7 3v5c0 5-3.2 8.7-7 10-3.8-1.3-7-5-7-10V6l7-3z" } }
    ],
    "icon-external": [
      { tag: "path", attrs: { d: "M14 5h5v5" } },
      { tag: "line", attrs: { x1: "19", y1: "5", x2: "11", y2: "13" } },
      { tag: "path", attrs: { d: "M19 14v5H5V5h5" } }
    ],
    "icon-admin": [
      { tag: "rect", attrs: { x: "4", y: "4", width: "7", height: "7", rx: "1" } },
      { tag: "rect", attrs: { x: "13", y: "4", width: "7", height: "7", rx: "1" } },
      { tag: "rect", attrs: { x: "4", y: "13", width: "7", height: "7", rx: "1" } },
      { tag: "rect", attrs: { x: "13", y: "13", width: "7", height: "7", rx: "1" } }
    ],
    "icon-users": [
      { tag: "circle", attrs: { cx: "9", cy: "8", r: "3" } },
      { tag: "path", attrs: { d: "M3 19c0-3.3 2.7-5 6-5s6 1.7 6 5" } },
      { tag: "circle", attrs: { cx: "17", cy: "9", r: "2.3" } },
      { tag: "path", attrs: { d: "M16 14.3c2.6.2 5 1.5 5 4.7" } }
    ],
    "icon-log": [
      { tag: "line", attrs: { x1: "8", y1: "6", x2: "20", y2: "6" } },
      { tag: "line", attrs: { x1: "8", y1: "12", x2: "20", y2: "12" } },
      { tag: "line", attrs: { x1: "8", y1: "18", x2: "20", y2: "18" } },
      { tag: "circle", attrs: { cx: "4.5", cy: "6", r: "0.9" } },
      { tag: "circle", attrs: { cx: "4.5", cy: "12", r: "0.9" } },
      { tag: "circle", attrs: { cx: "4.5", cy: "18", r: "0.9" } }
    ],
    "icon-logout": [
      { tag: "path", attrs: { d: "M10 4H5v16h5" } },
      { tag: "polyline", attrs: { points: "15 8 20 12 15 16" } },
      { tag: "line", attrs: { x1: "9", y1: "12", x2: "20", y2: "12" } }
    ],
    "icon-search": [
      { tag: "circle", attrs: { cx: "11", cy: "11", r: "6.5" } },
      { tag: "line", attrs: { x1: "16", y1: "16", x2: "20.5", y2: "20.5" } }
    ],
    "icon-refresh": [
      { tag: "path", attrs: { d: "M20 12a8 8 0 1 1-2.3-5.6" } },
      { tag: "polyline", attrs: { points: "20 4 20 8.5 15.5 8.5" } }
    ]
  };

  var I18N = {
    fr: {
      "doc.title": "Apsil — Portail Compte, Appareils & Administration",
      "brand.title": "Apsil Portail",
      "nav.aria": "Navigation du portail",
      "nav.menu.aria": "Ouvrir le menu de navigation",
      "nav.replay": "Ouvrir Replay",
      "nav.colorblind": "Okabe-Ito",
      "nav.colorblindOn": "Okabe-Ito : ON",
      "nav.colorblindAria": "Activer le mode daltonien Okabe-Ito",
      "nav.colorblindTitle": "Mode daltonien Okabe-Ito",
      "nav.site": "Vitrine",
      "nav.packs": "Packs",
      "nav.security": "Sécurité & Transparence",
      "sb.group.account": "MON COMPTE",
      "sb.group.admin": "ADMINISTRATION",
      "sb.group.links": "ÉCOSYSTÈME",
      "sb.overview": "Vue d'ensemble",
      "sb.pairing": "Appairage RFC 8628",
      "sb.devices": "Appareils & Passkeys",
      "sb.privacy": "Confidentialité RGPD",
      "sb.replay": "Ouvrir Replay",
      "sb.admin": "Console Admin",
      "sb.adminUsers": "Comptes & Rôles",
      "sb.audit": "Journal d'audit",
      "sb.mode.local": "Mode local · DPAPI",
      "sb.mode.live": "Session BFF · UE",
      "page.title": "Portail Compte & Appareils",
      "page.subtitle": "Gestion sans mot de passe (Discord OAuth2 PKCE + Passkeys WebAuthn), appairage RFC 8628 et contrôle RGPD local.",
      "banner.aria": "Notice RGPD et fonctionnement local",
      "banner.optionalTitle": "Compte optionnel :",
      "banner.optionalDesc": "Apsil Agent et Apsil Replay fonctionnent 100 % localement sans compte ni connexion.",
      "banner.sub": "Cookies HttpOnly · Zéro token en localStorage · Liaison sortante RFC 8628 · connect-src 'self' (/api/*) — simulation hors-ligne réservée à file://.",
      "error.banner.title": "API de session indisponible",
      "error.banner.desc": "Impossible de contacter le serveur d'authentification. Aucun mode démo simulé n'est affiché sur HTTP(S) ; vos fichiers locaux restent pleinement utilisables.",
      "error.banner.retry": "Réessayer",
      "auth.discord": "Connexion via Discord",
      "auth.passkeyLogin": "Connexion par Passkey",
      "auth.passkeyLoginTitle": "Requiert un compte déjà initialisé via Discord et une Passkey enregistrée",
      "auth.addPasskey": "Ajouter une Passkey WebAuthn",
      "auth.logout": "Déconnexion",
      "auth.state.loading": "Vérification…",
      "auth.state.error": "Service indisponible",
      "auth.state.live": "Connecté · Discord / Passkey",
      "auth.state.demo": "Simulation locale · Discord OAuth2",
      "auth.state.off": "Non connecté",
      "auth.mode.live": "API live · UE",
      "auth.mode.demo": "Démo hors-ligne (file://)",
      "auth.mode.error": "API indisponible",
      "auth.name.loading": "—",
      "auth.name.error": "Hors service",
      "auth.name.off": "Session déconnectée",
      "auth.meta.loading": "Vérification de la session auprès de l'API…",
      "auth.meta.error": "L'API d'authentification ne répond pas ou est temporairement indisponible. Réessayez dans un instant.",
      "auth.meta.live": "Session BFF sécurisée (cookie HttpOnly, zéro token dans le navigateur). Passkeys FIDO2 & Discord OAuth2.",
      "auth.meta.demo": "Mode aperçu hors-ligne (file:// uniquement). Aucune requête réseau émise.",
      "auth.meta.off": "Première connexion via Discord OAuth2 (scope identify). La connexion par Passkey WebAuthn nécessite un compte déjà initialisé via Discord et une Passkey enregistrée.",
      "auth.error.missing_code": "Paramètres de retour Discord manquants. Veuillez réessayer.",
      "auth.error.invalid_state": "Session d'authentification expirée ou invalide. Veuillez relancer la connexion.",
      "auth.error.token_exchange_failed": "Discord a refusé l'échange du code d'autorisation. Veuillez réessayer.",
      "auth.error.identity_failed": "Impossible de récupérer votre identité Discord.",
      "auth.error.discord_unavailable": "Discord est temporairement indisponible. Veuillez réessayer plus tard.",
      "auth.error.discord_timeout": "Délai dépassé lors de la communication avec Discord.",
      "auth.error.generic": "Échec de l'authentification Discord.",
      "role.admin": "Admin",
      "role.tester": "Testeur",
      "role.user": "Utilisateur",
      "rfc.title": "Appairage Apsil Agent (RFC 8628)",
      "rfc.subtitle": "Liaison sortante sans secret OAuth embarqué ni port ouvert.",
      "rfc.hint": "Code affiché dans Apsil Agent",
      "rfc.codeLabel": "Code d'appairage",
      "rfc.codeAria": "Code d'appairage RFC 8628",
      "rfc.deviceLabel": "Nom de l'appareil",
      "rfc.deviceAria": "Nom de l'appareil",
      "rfc.devicePlaceholder": "Nom de l'appareil",
      "rfc.scope.ok": "Autorisé",
      "rfc.scope.avail": "Disponible",
      "rfc.scope.realtime": "Publication temps réel & transfert serveur",
      "rfc.scope.locked": "Verrouillé · Accord RSI",
      "rfc.btnGen": "Nouveau code démo",
      "rfc.btnPair": "Valider l'appairage",
      "privacy.title": "Confidentialité & droits RGPD",
      "privacy.subtitle": "Stockage local DPAPI et visibilité configurable.",
      "privacy.selectLabel": "Visibilité cible par défaut",
      "privacy.lockedBadge": "Verrouillé · Accord RSI",
      "privacy.lockedNote": "Préférence réservée aux futures fonctions multi-joueurs — sans effet sur vos captures locales solo (aucune position transmise).",
      "privacy.opt.exact": "Exact — Δ relatif au mètre",
      "privacy.opt.approx": "Approx (Recommandé) — Δ à 1 km + 8 secteurs",
      "privacy.opt.zone": "Zone — Libellé de zone uniquement",
      "privacy.opt.status": "Statut — HP & états, aucune position",
      "privacy.bullet1": "Passphrase gRPC & refresh tokens chiffrés localement sous Windows DPAPI (CurrentUser), jamais envoyés au portail.",
      "privacy.bullet2": "Droit d'accès, d'export (POST /me/export) et de suppression en cascade : contact@apsil.eu. Journal d'audit sans IP purgé automatiquement à 180 j.",
      "privacy.bullet3": "Signalement d'incident (24 h) : contact@apsil.eu avec l'objet [INCIDENT-SEC].",
      "privacy.bullet4": "Transfert hors UE ponctuel vers Discord Inc. (USA, scope identify seul) uniquement en cas de connexion portail. Droit de réclamation : CNIL (cnil.fr) ou autorité UE.",
      "privacy.btnExport": "Exporter mes données (JSON)",
      "privacy.btnDelete": "Supprimer mon compte",
      "privacy.btnReset": "Réinitialiser la simulation",
      "dialog.confirmTitle": "Confirmation",
      "dialog.close": "Fermer",
      "dialog.cancel": "Annuler",
      "dialog.confirm": "Confirmer",
      "dialog.save": "Continuer",
      "dialog.passkeyTitle": "Nouvelle Passkey WebAuthn",
      "dialog.passkeyDesc": "Nom de cette Passkey (ex. PC Bureau Windows Hello) :",
      "dialog.passkeyLabel": "Nom de la Passkey",
      "devices.title": "Appareils & Passkeys",
      "devices.subtitle": "Révocation immédiate · Rotation des refresh tokens · Clés FIDO2",
      "devices.tableTitle": "Mes appareils appairés",
      "devices.col.device": "Appareil",
      "devices.col.code": "Code / ID",
      "devices.col.storage": "Stockage secret",
      "devices.col.seen": "Dernière activité",
      "devices.col.status": "Statut",
      "devices.col.action": "Action",
      "devices.empty.in": "Aucun appareil appairé pour le moment.",
      "devices.empty.out": "Connectez-vous pour afficher vos appareils.",
      "devices.status.active": "Actif",
      "devices.status.revoked": "Révoqué",
      "devices.btn.revoke": "Révoquer",
      "passkeys.tableTitle": "Mes Passkeys WebAuthn (FIDO2)",
      "passkeys.col.label": "Passkey",
      "passkeys.col.type": "Type",
      "passkeys.col.created": "Créée le",
      "passkeys.col.last": "Dernière utilisation",
      "passkeys.col.action": "Action",
      "passkeys.empty.in": "Aucune Passkey enregistrée. Cliquez sur « Ajouter une Passkey WebAuthn » pour activer Windows Hello / FIDO2.",
      "passkeys.empty.out": "Connectez-vous pour afficher ou gérer vos Passkeys.",
      "passkeys.btn.delete": "Supprimer",
      "audit.heading": "Journal d'audit du compte",
      "audit.heading.demo": "Journal d'audit des opérations (simulation locale)",
      "audit.badge": "Sans IP",
      "audit.empty": "Aucune entrée pour cette session.",
      "admin.title": "Console Admin",
      "admin.subtitle": "Compteurs techniques agrégés uniquement — zéro IP, zéro email non fourni, zéro télémétrie de jeu.",
      "admin.badge": "Admin · RGPD",
      "admin.refresh": "Actualiser",
      "admin.kpi.aria": "Indicateurs clés de la plateforme",
      "admin.kpi.users": "Comptes inscrits",
      "admin.kpi.devices": "Appareils appairés",
      "admin.kpi.passkeys": "Passkeys FIDO2",
      "admin.kpi.sessions": "Sessions web actives",
      "admin.kpi.waiting": "En attente de /api/admin/overview",
      "admin.stats.title": "Statistiques agrégées de la plateforme",
      "admin.stats.badge": "Agrégé · Sans PII",
      "admin.stats.col.metric": "Indicateur",
      "admin.stats.col.value": "Valeur",
      "admin.stats.col.detail": "Détail",
      "admin.users.title": "Administration — Comptes & Attribution des rôles",
      "admin.search.aria": "Rechercher un utilisateur",
      "admin.search.placeholder": "Rechercher un nom d'utilisateur...",
      "admin.filter.aria": "Filtrer par rôle",
      "admin.filter.all": "Tout",
      "admin.filter.admin": "Admin",
      "admin.filter.tester": "Tester",
      "admin.filter.user": "User",
      "admin.users.col.user": "Utilisateur",
      "admin.users.col.role": "Rôle actuel",
      "admin.users.col.devices": "Appareils",
      "admin.users.col.passkeys": "Passkeys",
      "admin.users.col.created": "Inscrit le",
      "admin.users.col.last": "Dernière activité",
      "admin.users.col.action": "Modifier le rôle",
      "admin.users.empty": "Aucun compte enregistré.",
      "admin.users.emptyFilter": "Aucun compte ne correspond au filtre actuel.",
      "admin.users.apply": "Appliquer",
      "admin.users.roleAria": "Nouveau rôle pour ",
      "admin.users.bootstrapTip": "Admin bootstrap protégé via APSIL_ADMIN_DISCORD_IDS",
      "admin.page.size": "Par page",
      "admin.page.sizeAria": "Utilisateurs par page",
      "admin.page.prev": "Précédent",
      "admin.page.next": "Suivant",
      "admin.page.summary": "{start}–{end} sur {total} · Page {page}/{pages}",
      "admin.page.empty": "0 résultat · Page 1/1",
      "replay.title": "Ouvrir Apsil Replay (3D/2D local)",
      "replay.desc": "Chargez vos fichiers .apreplay ou .jsonl localement sans téléversement (plafond anti-bombe : 64 Mio).",
      "replay.cta": "Lancer Apsil Replay",
      "replay.security": "Politique Sécurité & RGPD",
      "footer.replay": "Apsil Replay",
      "footer.source": "Code source (AGPL-3.0 §13)",
      "footer.rightTitle": "RGPD & Indépendance",
      "footer.legal": "Apsil est un outil communautaire indépendant, gratuit et open-source (AGPL-3.0 ; contrats et 5 archétypes MIT), ni affilié, ni approuvé, ni supporté par Roberts Space Industries (RSI) ou Cloud Imperium Games (CIG). Compatible avec Star Citizen 5.0+ (Telemetry SDK " + SDK_TAG + "). Contact : contact@apsil.eu.",
      "footer.legalSecondary": "100 % autofinancé, aucune collecte de dons active ni prévue, zéro télémétrie envoyée en mode public-local. Stockage DPAPI local, hébergement UE (FR/DE), zéro actif .p4k, zéro pub, zéro paywall · contact@apsil.eu."
    },
    en: {
      "doc.title": "Apsil — Account Portal, Devices & Administration",
      "brand.title": "Apsil Portal",
      "nav.aria": "Portal navigation",
      "nav.menu.aria": "Open navigation menu",
      "nav.replay": "Open Replay",
      "nav.colorblind": "Okabe-Ito",
      "nav.colorblindOn": "Okabe-Ito: ON",
      "nav.colorblindAria": "Enable Okabe-Ito colorblind mode",
      "nav.colorblindTitle": "Okabe-Ito colorblind mode",
      "nav.site": "Landing",
      "nav.packs": "Packs",
      "nav.security": "Security & Transparency",
      "sb.group.account": "MY ACCOUNT",
      "sb.group.admin": "ADMINISTRATION",
      "sb.group.links": "ECOSYSTEM",
      "sb.overview": "Overview",
      "sb.pairing": "RFC 8628 Pairing",
      "sb.devices": "Devices & Passkeys",
      "sb.privacy": "GDPR Privacy",
      "sb.replay": "Open Replay",
      "sb.admin": "Admin Console",
      "sb.adminUsers": "Accounts & Roles",
      "sb.audit": "Audit Log",
      "sb.mode.local": "Local mode · DPAPI",
      "sb.mode.live": "BFF session · EU",
      "page.title": "Account & Devices Portal",
      "page.subtitle": "Passwordless sign-in (Discord OAuth2 PKCE + WebAuthn Passkeys), RFC 8628 pairing and local GDPR controls.",
      "banner.aria": "GDPR and local-first notice",
      "banner.optionalTitle": "Optional account:",
      "banner.optionalDesc": "Apsil Agent and Apsil Replay work 100% locally with no account or sign-in required.",
      "banner.sub": "HttpOnly cookies · Zero tokens in localStorage · Outbound RFC 8628 flow · connect-src 'self' (/api/*) — offline demo strictly limited to file://.",
      "error.banner.title": "Session API unavailable",
      "error.banner.desc": "Unable to reach the authentication server. No simulated demo mode is shown over HTTP(S); your local files remain fully usable.",
      "error.banner.retry": "Retry",
      "auth.discord": "Sign in with Discord",
      "auth.passkeyLogin": "Sign in with Passkey",
      "auth.passkeyLoginTitle": "Requires an account already initialized via Discord and a registered Passkey",
      "auth.addPasskey": "Add a WebAuthn Passkey",
      "auth.logout": "Sign out",
      "auth.state.loading": "Checking…",
      "auth.state.error": "Service unavailable",
      "auth.state.live": "Signed in · Discord / Passkey",
      "auth.state.demo": "Local simulation · Discord OAuth2",
      "auth.state.off": "Signed out",
      "auth.mode.live": "Live API · EU",
      "auth.mode.demo": "Offline demo (file://)",
      "auth.mode.error": "API unavailable",
      "auth.name.loading": "—",
      "auth.name.error": "Unavailable",
      "auth.name.off": "Signed-out session",
      "auth.meta.loading": "Checking session status with the API…",
      "auth.meta.error": "The authentication API did not respond or is temporarily unavailable. Please try again shortly.",
      "auth.meta.live": "Secured BFF session (HttpOnly cookie, zero browser tokens). FIDO2 Passkeys & Discord OAuth2.",
      "auth.meta.demo": "Offline preview mode (file:// only). Zero network requests sent.",
      "auth.meta.off": "First sign-in via Discord OAuth2 (identify scope). Passkey sign-in requires an account initialized via Discord with a registered Passkey.",
      "auth.error.missing_code": "Missing Discord callback parameters. Please try again.",
      "auth.error.invalid_state": "Authentication state expired or invalid. Please start sign-in again.",
      "auth.error.token_exchange_failed": "Discord rejected the authorization code exchange. Please try again.",
      "auth.error.identity_failed": "Unable to fetch your Discord identity.",
      "auth.error.discord_unavailable": "Discord is temporarily unavailable. Please try again later.",
      "auth.error.discord_timeout": "Timed out while contacting Discord.",
      "auth.error.generic": "Discord authentication failed.",
      "role.admin": "Admin",
      "role.tester": "Tester",
      "role.user": "User",
      "rfc.title": "Apsil Agent Pairing (RFC 8628)",
      "rfc.subtitle": "Outbound authorization without embedded OAuth secrets or open ports.",
      "rfc.hint": "Code shown in Apsil Agent",
      "rfc.codeLabel": "Pairing code",
      "rfc.codeAria": "RFC 8628 pairing code",
      "rfc.deviceLabel": "Device label",
      "rfc.deviceAria": "Device label",
      "rfc.devicePlaceholder": "Device label",
      "rfc.scope.ok": "Allowed",
      "rfc.scope.avail": "Available",
      "rfc.scope.realtime": "Real-time publishing & server upload",
      "rfc.scope.locked": "Locked · RSI approval",
      "rfc.btnGen": "New demo code",
      "rfc.btnPair": "Approve pairing",
      "privacy.title": "Privacy & GDPR rights",
      "privacy.subtitle": "Local DPAPI storage and configurable visibility.",
      "privacy.selectLabel": "Default target visibility",
      "privacy.lockedBadge": "Locked · RSI approval",
      "privacy.lockedNote": "Preference reserved for future multiplayer features — no effect on local solo captures (no position transmitted).",
      "privacy.opt.exact": "Exact — 1 m relative Δ",
      "privacy.opt.approx": "Approx (Recommended) — 1 km Δ + 8 sectors",
      "privacy.opt.zone": "Zone — Zone label only",
      "privacy.opt.status": "Status — HP & states, no position",
      "privacy.bullet1": "gRPC passphrase & refresh tokens are encrypted locally via Windows DPAPI (CurrentUser), never sent to the portal.",
      "privacy.bullet2": "Access, export (POST /me/export) and cascading deletion requests: contact@apsil.eu. IP-free audit log automatically purged at 180d.",
      "privacy.bullet3": "Incident reporting (24 h): contact@apsil.eu with subject [INCIDENT-SEC].",
      "privacy.bullet4": "One-time non-EU transfer to Discord Inc. (USA, identify scope only) strictly if you sign in via portal. Right to complain: CNIL (cnil.fr) or EU authority.",
      "privacy.btnExport": "Export my data (JSON)",
      "privacy.btnDelete": "Delete my account",
      "privacy.btnReset": "Reset simulation",
      "dialog.confirmTitle": "Confirmation",
      "dialog.close": "Close",
      "dialog.cancel": "Cancel",
      "dialog.confirm": "Confirm",
      "dialog.save": "Continue",
      "dialog.passkeyTitle": "New WebAuthn Passkey",
      "dialog.passkeyDesc": "Label for this Passkey (e.g. Desktop Windows Hello):",
      "dialog.passkeyLabel": "Passkey label",
      "devices.title": "Devices & Passkeys",
      "devices.subtitle": "Instant revocation · Refresh token rotation · FIDO2 keys",
      "devices.tableTitle": "My paired devices",
      "devices.col.device": "Device",
      "devices.col.code": "Code / ID",
      "devices.col.storage": "Secret storage",
      "devices.col.seen": "Last activity",
      "devices.col.status": "Status",
      "devices.col.action": "Action",
      "devices.empty.in": "No paired devices yet.",
      "devices.empty.out": "Sign in to view your devices.",
      "devices.status.active": "Active",
      "devices.status.revoked": "Revoked",
      "devices.btn.revoke": "Revoke",
      "passkeys.tableTitle": "My WebAuthn Passkeys (FIDO2)",
      "passkeys.col.label": "Passkey",
      "passkeys.col.type": "Type",
      "passkeys.col.created": "Created on",
      "passkeys.col.last": "Last used",
      "passkeys.col.action": "Action",
      "passkeys.empty.in": "No Passkeys registered. Click \"Add a WebAuthn Passkey\" to enable Windows Hello / FIDO2.",
      "passkeys.empty.out": "Sign in to view or manage your Passkeys.",
      "passkeys.btn.delete": "Delete",
      "audit.heading": "Account audit log",
      "audit.heading.demo": "Operations audit log (local simulation)",
      "audit.badge": "No IP",
      "audit.empty": "No entries for this session.",
      "admin.title": "Admin Console",
      "admin.subtitle": "Aggregated technical counters only — zero IPs, zero uncollected emails, zero game telemetry.",
      "admin.badge": "Admin · GDPR",
      "admin.refresh": "Refresh",
      "admin.kpi.aria": "Platform key metrics",
      "admin.kpi.users": "Registered accounts",
      "admin.kpi.devices": "Paired devices",
      "admin.kpi.passkeys": "FIDO2 Passkeys",
      "admin.kpi.sessions": "Active web sessions",
      "admin.kpi.waiting": "Waiting for /api/admin/overview",
      "admin.stats.title": "Aggregated platform statistics",
      "admin.stats.badge": "Aggregated · No PII",
      "admin.stats.col.metric": "Metric",
      "admin.stats.col.value": "Value",
      "admin.stats.col.detail": "Detail",
      "admin.users.title": "Administration — Accounts & Role Assignment",
      "admin.search.aria": "Search username",
      "admin.search.placeholder": "Search username...",
      "admin.filter.aria": "Filter by role",
      "admin.filter.all": "All",
      "admin.filter.admin": "Admin",
      "admin.filter.tester": "Tester",
      "admin.filter.user": "User",
      "admin.users.col.user": "User",
      "admin.users.col.role": "Current role",
      "admin.users.col.devices": "Devices",
      "admin.users.col.passkeys": "Passkeys",
      "admin.users.col.created": "Created",
      "admin.users.col.last": "Last active",
      "admin.users.col.action": "Update role",
      "admin.users.empty": "No accounts registered.",
      "admin.users.emptyFilter": "No accounts match the current filter.",
      "admin.users.apply": "Apply",
      "admin.users.roleAria": "New role for ",
      "admin.users.bootstrapTip": "Bootstrap admin protected via APSIL_ADMIN_DISCORD_IDS",
      "admin.page.size": "Per page",
      "admin.page.sizeAria": "Users per page",
      "admin.page.prev": "Prev",
      "admin.page.next": "Next",
      "admin.page.summary": "{start}–{end} of {total} · Page {page}/{pages}",
      "admin.page.empty": "0 results · Page 1/1",
      "replay.title": "Open Apsil Replay (local 3D/2D)",
      "replay.desc": "Load .apreplay or .jsonl files locally without uploading (anti-bomb cap: 64 MiB).",
      "replay.cta": "Launch Apsil Replay",
      "replay.security": "Security & GDPR Policy",
      "footer.replay": "Apsil Replay",
      "footer.source": "Source code (AGPL-3.0 §13)",
      "footer.rightTitle": "GDPR & Independence",
      "footer.legal": "Apsil is an independent, free and open-source (AGPL-3.0; contracts and 5 archetypes MIT) community tool, neither affiliated with, endorsed by, nor supported by Roberts Space Industries (RSI) or Cloud Imperium Games (CIG). Compatible with Star Citizen 5.0+ (Telemetry SDK " + SDK_TAG + "). Contact: contact@apsil.eu.",
      "footer.legalSecondary": "100% self-funded, no active or planned donation collection, zero telemetry uploaded in public-local mode. Local DPAPI secret storage, EU hosting (FR/DE), zero .p4k game assets, zero ads, zero paywalls · contact@apsil.eu."
    }
  };

  var currentLang = "fr";
  var activeNavSection = "overview";

  function tr(key) {
    var dict = I18N[currentLang] || I18N.fr;
    if (Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
    if (Object.prototype.hasOwnProperty.call(I18N.fr, key)) return I18N.fr[key];
    return key;
  }

  function hydrateIcons() {
    var slots = document.querySelectorAll("[data-icon]");
    for (var i = 0; i < slots.length; i += 1) {
      var el = slots[i];
      var defs = ICON_DEFS[el.getAttribute("data-icon")];
      if (!defs) continue;
      while (el.firstChild) {
        el.removeChild(el.firstChild);
      }
      var svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1.75");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.setAttribute("aria-hidden", "true");
      for (var j = 0; j < defs.length; j += 1) {
        var node = document.createElementNS(SVG_NS, defs[j].tag);
        var attrs = defs[j].attrs;
        for (var k in attrs) {
          if (Object.prototype.hasOwnProperty.call(attrs, k)) {
            node.setAttribute(k, attrs[k]);
          }
        }
        svg.appendChild(node);
      }
      el.appendChild(svg);
    }
  }

  function updateColorblindLabel() {
    var btn = document.getElementById("btn-toggle-colorblind");
    if (!btn) return;
    var isCb = document.documentElement.getAttribute("data-theme") === "colorblind";
    btn.setAttribute("aria-pressed", isCb ? "true" : "false");
    btn.classList.toggle("is-active", isCb);
    var labelEl = btn.querySelector(".portal-cb-btn__label");
    if (labelEl) {
      labelEl.textContent = isCb ? tr("nav.colorblindOn") : tr("nav.colorblind");
    } else {
      btn.textContent = isCb ? tr("nav.colorblindOn") : tr("nav.colorblind");
    }
    btn.setAttribute("aria-label", tr("nav.colorblindAria"));
  }

  function initColorblindToggle() {
    var btn = document.getElementById("btn-toggle-colorblind");
    function apply(mode) {
      var isCb = mode === "colorblind";
      if (isCb) {
        document.documentElement.setAttribute("data-theme", "colorblind");
      } else {
        document.documentElement.removeAttribute("data-theme");
      }
      updateColorblindLabel();
      try {
        window.localStorage.setItem(THEME_KEY, isCb ? "colorblind" : "default");
      } catch (_e) { /* ignore */ }
    }
    var saved = "default";
    try { saved = window.localStorage.getItem(THEME_KEY) || "default"; } catch (_e) { saved = "default"; }
    apply(saved);
    if (btn) {
      btn.addEventListener("click", function () {
        apply(document.documentElement.getAttribute("data-theme") === "colorblind" ? "default" : "colorblind");
      });
    }
  }

  function updateBreadcrumb() {
    var crumb = document.getElementById("portal-breadcrumb");
    if (!crumb) return;
    var keyMap = {
      overview: "sb.overview",
      pairing: "sb.pairing",
      devices: "sb.devices",
      privacy: "sb.privacy",
      admin: "sb.admin",
      "admin-users": "sb.adminUsers",
      audit: "sb.audit"
    };
    crumb.textContent = tr(keyMap[activeNavSection] || "sb.overview");
  }

  function applyLanguage(lang) {
    currentLang = (lang === "en") ? "en" : "fr";
    document.documentElement.lang = currentLang;
    document.title = tr("doc.title");

    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i += 1) {
      var key = nodes[i].getAttribute("data-i18n");
      var val = tr(key);
      if (val && val !== key) {
        nodes[i].textContent = val;
      }
    }

    var ariaNodes = document.querySelectorAll("[data-i18n-aria]");
    for (var j = 0; j < ariaNodes.length; j += 1) {
      ariaNodes[j].setAttribute("aria-label", tr(ariaNodes[j].getAttribute("data-i18n-aria")));
    }

    var phNodes = document.querySelectorAll("[data-i18n-placeholder]");
    for (var p = 0; p < phNodes.length; p += 1) {
      phNodes[p].setAttribute("placeholder", tr(phNodes[p].getAttribute("data-i18n-placeholder")));
    }

    var titleNodes = document.querySelectorAll("[data-i18n-title]");
    for (var t = 0; t < titleNodes.length; t += 1) {
      titleNodes[t].setAttribute("title", tr(titleNodes[t].getAttribute("data-i18n-title")));
    }

    var langBtn = document.getElementById("btn-toggle-lang");
    if (langBtn) {
      langBtn.setAttribute("aria-pressed", currentLang === "en" ? "true" : "false");
      langBtn.setAttribute("aria-label", currentLang === "en" ? "Switch to French" : "Basculer en anglais");
      var opts = langBtn.querySelectorAll("[data-lang-opt]");
      for (var k = 0; k < opts.length; k += 1) {
        var optLang = opts[k].getAttribute("data-lang-opt");
        var active = optLang === currentLang;
        opts[k].classList.toggle("is-active", active);
        opts[k].textContent = active ? optLang.toUpperCase() : optLang.toLowerCase();
      }
    }

    updateColorblindLabel();
    updateBreadcrumb();
    if (!portalState.liveMode && portalState.signedIn) {
      portalState.devices = localizeDemoDevices(portalState.devices);
      portalState.passkeys = localizeDemoPasskeys(portalState.passkeys);
      portalState.auditLog = buildDemoAuditLog();
    }
    renderAuthProfile();
    renderDevicesTable();
    renderPasskeysTable();
    renderAuditLog();
    if (portalState.adminStats) {
      renderAdminStats(portalState.adminStats);
    }
    updateAdminFilterLabels();
    if (portalState.adminUsers.length > 0 || (portalState.liveMode && portalState.userRole === "admin")) {
      renderAdminUsers(portalState.adminUsers);
    }

    try {
      window.localStorage.setItem(LANG_KEY, currentLang);
    } catch (_e) { /* ignore */ }
  }

  function detectInitialLanguage() {
    try {
      var saved = window.localStorage.getItem(LANG_KEY);
      if (saved === "fr" || saved === "en") return saved;
    } catch (_e) { /* ignore */ }
    var navLang = (navigator.language || "fr").toLowerCase();
    return navLang.indexOf("fr") === 0 ? "fr" : "en";
  }

  function initLanguageToggle() {
    var btn = document.getElementById("btn-toggle-lang");
    currentLang = detectInitialLanguage();
    if (btn) {
      btn.addEventListener("click", function () {
        applyLanguage(currentLang === "fr" ? "en" : "fr");
      });
    }
  }

  function initSidebar() {
    var btn = document.getElementById("btn-sidebar-toggle");
    var sidebar = document.getElementById("portal-sidebar");
    var backdrop = document.getElementById("portal-sidebar-backdrop");
    var links = document.querySelectorAll(".portal-side-link[data-nav-section]");

    function closeDrawer() {
      if (sidebar) sidebar.classList.remove("is-open");
      if (backdrop) backdrop.hidden = true;
      if (btn) btn.setAttribute("aria-expanded", "false");
    }

    function openDrawer() {
      if (sidebar) sidebar.classList.add("is-open");
      if (backdrop) backdrop.hidden = false;
      if (btn) btn.setAttribute("aria-expanded", "true");
    }

    if (btn && sidebar) {
      btn.addEventListener("click", function () {
        if (sidebar.classList.contains("is-open")) {
          closeDrawer();
        } else {
          openDrawer();
        }
      });
    }
    if (backdrop) {
      backdrop.addEventListener("click", closeDrawer);
    }
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") closeDrawer();
    });

    for (var i = 0; i < links.length; i += 1) {
      links[i].addEventListener("click", function () {
        var section = this.getAttribute("data-nav-section");
        if (section) {
          activeNavSection = section;
          for (var j = 0; j < links.length; j += 1) {
            links[j].classList.toggle("is-active", links[j] === this);
          }
          updateBreadcrumb();
        }
        closeDrawer();
      });
    }
  }

  var toastTimer = null;
  function showToast(message) {
    var toast = document.getElementById("portal-toast");
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(function () {
      toast.hidden = true;
    }, 4500);
  }

  function buildInitialDevices() {
    var verSuffix = AGENT_TAG ? (" " + AGENT_TAG) : "";
    if (currentLang === "en") {
      return [
        { id: "dev-01", label: "Desktop PC — Apsil Agent" + verSuffix, code: "W7K2-9M4P", storage: "DPAPI (CurrentUser)", lastSeen: "Today, 21:14", status: "active" },
        { id: "dev-02", label: "Travel Laptop — Apsil Agent" + verSuffix, code: "R3N8-5Q1X", storage: "DPAPI (CurrentUser)", lastSeen: "Yesterday, 19:42", status: "active" },
        { id: "dev-03", label: "Old Living Room PC — Windows 10", code: "L9P4-2B6V", storage: "DPAPI (CurrentUser)", lastSeen: "2026-11-12", status: "revoked" }
      ];
    }
    return [
      { id: "dev-01", label: "PC Bureau — Apsil Agent" + verSuffix, code: "W7K2-9M4P", storage: "DPAPI (CurrentUser)", lastSeen: "Aujourd'hui, 21:14", status: "active" },
      { id: "dev-02", label: "Laptop Déplacement — Apsil Agent" + verSuffix, code: "R3N8-5Q1X", storage: "DPAPI (CurrentUser)", lastSeen: "Hier, 19:42", status: "active" },
      { id: "dev-03", label: "Ancien Poste Salon — Windows 10", code: "L9P4-2B6V", storage: "DPAPI (CurrentUser)", lastSeen: "12/11/2026", status: "revoked" }
    ];
  }

  function localizeDemoDevices(devs) {
    if (!Array.isArray(devs) || devs.length === 0) return buildInitialDevices();
    var defaults = buildInitialDevices();
    var byId = {};
    for (var i = 0; i < defaults.length; i += 1) byId[defaults[i].id] = defaults[i];
    return devs.map(function (d) {
      if (byId[d.id]) {
        var nextSeen = d.status === "revoked" && d.lastSeen !== byId[d.id].lastSeen ? d.lastSeen : byId[d.id].lastSeen;
        return { id: d.id, label: byId[d.id].label, code: d.code, storage: d.storage, lastSeen: nextSeen, status: d.status };
      }
      return d;
    });
  }

  function localizeDemoPasskeys(pks) {
    var defLabel = currentLang === "en" ? "Windows Hello (demo)" : "Windows Hello (démo)";
    var defLast = currentLang === "en" ? "Just now" : "À l'instant";
    return (pks || []).map(function (p) {
      if (p.id === "pk-demo-1") {
        return { id: p.id, label: defLabel, cred_type: p.cred_type, created_at: p.created_at, last_used: defLast };
      }
      return p;
    });
  }

  function buildDemoAuditLog() {
    return currentLang === "en"
      ? [
          { time: "21:14:00", text: "Local preview mode initialized (0 telemetry data)." },
          { time: "21:14:05", text: "2 demo devices shown (DPAPI CurrentUser storage)." }
        ]
      : [
          { time: "21:14:00", text: "Mode aperçu local initialisé (0 donnée de télémétrie)." },
          { time: "21:14:05", text: "2 appareils démo affichés (stockage DPAPI CurrentUser)." }
        ];
  }

  var portalState = {
    authLoaded: false,
    serverError: false,
    serverErrorStatus: 0,
    buildProfile: "public-local",
    liveMode: false,
    csrfToken: null,
    signedIn: false,
    userId: "",
    userName: "",
    userRole: "user",
    userMeta: "",
    privacyLevel: "Approx",
    userCodeDirty: false,
    passkeys: [],
    devices: [],
    auditLog: [],
    adminStats: null,
    adminUsers: [],
    adminPage: 1,
    adminPageSize: 25,
    adminTotalUsers: 0,
    adminTotalPages: 1,
    adminHasPrev: false,
    adminHasNext: false,
    adminOffset: 0,
    adminSearchQuery: "",
    adminRoleFilter: "all"
  };

  var sessionLoadPromise = null;

  function formatLocalTimestamp(raw, mode) {
    if (!raw || typeof raw !== "string") return "";
    var parsed = Date.parse(raw);
    if (isNaN(parsed) || !/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
      return raw;
    }
    var locale = currentLang === "en" ? "en-GB" : "fr-FR";
    var dt = new Date(parsed);
    try {
      if (mode === "time") {
        return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(dt);
      }
      if (mode === "date") {
        return new Intl.DateTimeFormat(locale, { year: "numeric", month: "2-digit", day: "2-digit" }).format(dt);
      }
      return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(dt);
    } catch (_e) {
      return dt.toLocaleString(locale);
    }
  }

  function confirmDialog(opts) {
    var dlg = document.getElementById("portal-confirm-dialog");
    var titleEl = document.getElementById("portal-confirm-title");
    var descEl = document.getElementById("portal-confirm-desc");
    var okBtn = document.getElementById("portal-confirm-ok");
    if (!dlg || typeof dlg.showModal !== "function") {
      return Promise.resolve(false);
    }
    if (titleEl) titleEl.textContent = opts.title || tr("dialog.confirmTitle");
    if (descEl) descEl.textContent = opts.message || "";
    if (okBtn) {
      okBtn.textContent = opts.confirmLabel || tr("dialog.confirm");
      okBtn.className = opts.danger ? "v-btn v-btn--danger" : "v-btn v-btn--primary";
    }
    return new Promise(function (resolve) {
      function onClose() {
        dlg.removeEventListener("close", onClose);
        resolve(dlg.returnValue === "confirm");
      }
      dlg.returnValue = "cancel";
      dlg.addEventListener("close", onClose);
      dlg.showModal();
    });
  }

  function promptDialog(opts) {
    var dlg = document.getElementById("portal-prompt-dialog");
    var titleEl = document.getElementById("portal-prompt-title");
    var descEl = document.getElementById("portal-prompt-desc");
    var inputEl = document.getElementById("portal-prompt-input");
    var okBtn = document.getElementById("portal-prompt-ok");
    if (!dlg || !inputEl || typeof dlg.showModal !== "function") {
      return Promise.resolve(opts.defaultValue || "");
    }
    if (titleEl) titleEl.textContent = opts.title || tr("dialog.passkeyTitle");
    if (descEl) descEl.textContent = opts.message || tr("dialog.passkeyDesc");
    if (okBtn) okBtn.textContent = opts.confirmLabel || tr("dialog.save");
    inputEl.value = opts.defaultValue || "";
    return new Promise(function (resolve) {
      function onClose() {
        dlg.removeEventListener("close", onClose);
        if (dlg.returnValue !== "confirm") {
          resolve(null);
          return;
        }
        resolve((inputEl.value || "").trim());
      }
      dlg.returnValue = "cancel";
      dlg.addEventListener("close", onClose);
      dlg.showModal();
      inputEl.focus();
      inputEl.select();
    });
  }

  function readPendingUserCode() {
    try {
      var stored = (window.sessionStorage.getItem(PENDING_USER_CODE_KEY) || "").trim().toUpperCase();
      return USER_CODE_RE.test(stored) ? stored : "";
    } catch (_e) {
      return "";
    }
  }

  function savePendingUserCode(code) {
    var clean = (code || "").trim().toUpperCase();
    if (!USER_CODE_RE.test(clean)) return;
    try {
      window.sessionStorage.setItem(PENDING_USER_CODE_KEY, clean);
    } catch (_e) { /* ignore */ }
  }

  function clearPendingUserCode() {
    portalState.userCodeDirty = false;
    try {
      window.sessionStorage.removeItem(PENDING_USER_CODE_KEY);
    } catch (_e) { /* ignore */ }
    stripQueryParam("user_code");
  }

  function stripQueryParam(paramName) {
    try {
      var url = new URL(window.location.href);
      if (!url.searchParams.has(paramName)) return;
      url.searchParams.delete(paramName);
      var clean = url.pathname + (url.searchParams.toString() ? ("?" + url.searchParams.toString()) : "") + url.hash;
      window.history.replaceState(null, "", clean);
    } catch (_e) { /* ignore */ }
  }

  function translateAuthError(code) {
    var map = {
      missing_code: "auth.error.missing_code",
      invalid_state: "auth.error.invalid_state",
      token_exchange_failed: "auth.error.token_exchange_failed",
      identity_failed: "auth.error.identity_failed",
      discord_unavailable: "auth.error.discord_unavailable",
      discord_timeout: "auth.error.discord_timeout"
    };
    return tr(map[code] || "auth.error.generic");
  }

  function initials(name) {
    var clean = (name || "").trim();
    if (!clean) return "--";
    var parts = clean.split(/[\s_-]+/);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }

  function cloneInitialDevices() {
    return buildInitialDevices();
  }

  function nowTimeLabel() {
    var d = new Date();
    var hh = String(d.getHours()).padStart(2, "0");
    var mm = String(d.getMinutes()).padStart(2, "0");
    var ss = String(d.getSeconds()).padStart(2, "0");
    return hh + ":" + mm + ":" + ss;
  }

  function addLocalAuditEntry(actionText) {
    portalState.auditLog.unshift({ time: nowTimeLabel(), text: actionText });
    if (portalState.auditLog.length > 10) {
      portalState.auditLog.length = 10;
    }
    renderAuditLog();
  }

  function renderAuthProfile() {
    var avatar = document.getElementById("auth-avatar");
    var nameEl = document.getElementById("auth-user-name");
    var badgeEl = document.getElementById("auth-state-badge");
    var modeBadgeEl = document.getElementById("auth-mode-badge");
    var roleBadgeEl = document.getElementById("auth-role-badge");
    var adminSection = document.getElementById("admin-section");
    var sidebarAdminGroup = document.getElementById("sidebar-admin-group");
    var sidebarStatusDot = document.getElementById("sidebar-status-dot");
    var sidebarModeLabel = document.getElementById("sidebar-mode-label");
    var metaEl = document.getElementById("auth-user-meta");
    var errBanner = document.getElementById("portal-server-error");
    var errDesc = document.getElementById("portal-server-error-desc");
    var btnLogout = document.getElementById("btn-logout");
    var btnPair = document.getElementById("btn-pair-device");
    var btnGenCode = document.getElementById("btn-gen-code");
    var btnRgpd = document.getElementById("btn-export-rgpd");
    var btnDeleteAcct = document.getElementById("btn-delete-account");
    var btnResetDemo = document.getElementById("btn-reset-demo");
    var btnDiscord = document.getElementById("btn-discord-login");
    var btnPasskeyLogin = document.getElementById("btn-passkey-login");
    var btnAddPasskey = document.getElementById("btn-add-passkey");
    var auditHeading = document.getElementById("audit-log-heading");
    var privacySel = document.getElementById("privacy-level-select");

    if (!nameEl || !metaEl) return;

    while (metaEl.firstChild) {
      metaEl.removeChild(metaEl.firstChild);
    }

    if (privacySel) {
      if (portalState.privacyLevel) {
        privacySel.value = portalState.privacyLevel;
      }
      privacySel.disabled = !(portalState.liveMode && portalState.signedIn && portalState.buildProfile === "full-lab");
    }

    if (errBanner) {
      errBanner.hidden = !portalState.serverError;
      if (errDesc && portalState.serverError) {
        var statusSuffix = portalState.serverErrorStatus > 0 ? (" (HTTP " + portalState.serverErrorStatus + ")") : "";
        errDesc.textContent = tr("error.banner.desc") + statusSuffix;
      }
    }

    if (sidebarStatusDot) {
      sidebarStatusDot.classList.remove("portal-status-dot--error", "portal-status-dot--warn");
      if (portalState.serverError) {
        sidebarStatusDot.classList.add("portal-status-dot--error");
      } else if (!portalState.authLoaded || !portalState.liveMode) {
        sidebarStatusDot.classList.add("portal-status-dot--warn");
      }
    }

    if (sidebarModeLabel) {
      if (portalState.serverError) {
        sidebarModeLabel.textContent = tr("auth.mode.error");
      } else if (portalState.liveMode) {
        sidebarModeLabel.textContent = tr("sb.mode.live");
      } else {
        sidebarModeLabel.textContent = tr("sb.mode.local");
      }
    }

    if (modeBadgeEl) {
      if (!portalState.authLoaded || portalState.serverError) {
        modeBadgeEl.hidden = true;
      } else if (portalState.liveMode) {
        modeBadgeEl.hidden = false;
        modeBadgeEl.className = "v-badge v-badge--ok font-mono";
        modeBadgeEl.textContent = tr("auth.mode.live");
      } else {
        modeBadgeEl.hidden = false;
        modeBadgeEl.className = "v-badge v-badge--warn font-mono";
        modeBadgeEl.textContent = tr("auth.mode.demo");
      }
    }

    if (auditHeading) {
      auditHeading.textContent = (portalState.liveMode || portalState.serverError || !portalState.authLoaded)
        ? tr("audit.heading")
        : tr("audit.heading.demo");
    }

    var showDemoControls = portalState.authLoaded && !portalState.liveMode && !portalState.serverError;
    if (btnGenCode) btnGenCode.hidden = !showDemoControls;
    if (btnResetDemo) btnResetDemo.hidden = !showDemoControls;

    if (!portalState.authLoaded) {
      metaEl.hidden = false;
      if (avatar) avatar.textContent = "--";
      nameEl.textContent = tr("auth.name.loading");
      if (badgeEl) {
        badgeEl.className = "v-badge v-badge--stale";
        badgeEl.textContent = tr("auth.state.loading");
      }
      metaEl.textContent = tr("auth.meta.loading");
      if (roleBadgeEl) roleBadgeEl.hidden = true;
      if (adminSection) adminSection.hidden = true;
      if (sidebarAdminGroup) sidebarAdminGroup.hidden = true;
      if (btnDiscord) { btnDiscord.hidden = false; btnDiscord.disabled = true; }
      if (btnPasskeyLogin) { btnPasskeyLogin.hidden = false; btnPasskeyLogin.disabled = true; }
      if (btnAddPasskey) { btnAddPasskey.hidden = true; btnAddPasskey.disabled = true; }
      if (btnLogout) btnLogout.disabled = true;
      if (btnPair) btnPair.disabled = true;
      if (btnRgpd) btnRgpd.disabled = true;
      if (btnDeleteAcct) { btnDeleteAcct.hidden = true; btnDeleteAcct.disabled = true; }
      return;
    }

    if (portalState.serverError) {
      if (avatar) avatar.textContent = "--";
      nameEl.textContent = tr("auth.name.loading");
      if (badgeEl) {
        badgeEl.className = "v-badge v-badge--critical";
        badgeEl.textContent = tr("auth.state.error");
      }
      metaEl.hidden = true;
      if (roleBadgeEl) {
        roleBadgeEl.hidden = true;
        roleBadgeEl.textContent = "";
      }
      if (adminSection) adminSection.hidden = true;
      if (sidebarAdminGroup) sidebarAdminGroup.hidden = true;
      clearAdminTables();
      if (btnDiscord) { btnDiscord.hidden = false; btnDiscord.disabled = true; }
      if (btnPasskeyLogin) { btnPasskeyLogin.hidden = false; btnPasskeyLogin.disabled = true; }
      if (btnAddPasskey) { btnAddPasskey.hidden = true; btnAddPasskey.disabled = true; }
      if (btnLogout) btnLogout.disabled = true;
      if (btnPair) btnPair.disabled = true;
      if (btnRgpd) btnRgpd.disabled = true;
      if (btnDeleteAcct) { btnDeleteAcct.hidden = true; btnDeleteAcct.disabled = true; }
      return;
    }

    if (portalState.signedIn) {
      metaEl.hidden = false;
      if (avatar) avatar.textContent = initials(portalState.userName);
      nameEl.textContent = portalState.userName;
      if (badgeEl) {
        badgeEl.className = "v-badge v-badge--ok";
        badgeEl.textContent = portalState.liveMode ? tr("auth.state.live") : tr("auth.state.demo");
      }
      metaEl.textContent = portalState.liveMode ? tr("auth.meta.live") : tr("auth.meta.demo");

      if (roleBadgeEl) {
        var r = portalState.userRole || "user";
        roleBadgeEl.hidden = false;
        if (r === "admin") {
          roleBadgeEl.className = "v-badge v-badge--critical font-mono portal-user-chip__role";
          roleBadgeEl.textContent = tr("role.admin");
        } else if (r === "tester") {
          roleBadgeEl.className = "v-badge v-badge--info font-mono portal-user-chip__role";
          roleBadgeEl.textContent = tr("role.tester");
        } else {
          roleBadgeEl.className = "v-badge font-mono portal-user-chip__role";
          roleBadgeEl.textContent = tr("role.user");
        }
      }

      var isAdminUnlocked = !!(portalState.liveMode && portalState.userRole === "admin");
      if (adminSection) adminSection.hidden = !isAdminUnlocked;
      if (sidebarAdminGroup) sidebarAdminGroup.hidden = !isAdminUnlocked;

      if (btnLogout) btnLogout.disabled = false;
      if (btnPair) btnPair.disabled = false;
      if (btnRgpd) btnRgpd.disabled = false;
      if (btnDeleteAcct) {
        btnDeleteAcct.hidden = false;
        btnDeleteAcct.disabled = false;
      }
      if (btnDiscord) {
        btnDiscord.hidden = true;
        btnDiscord.disabled = true;
      }
      if (btnAddPasskey) {
        btnAddPasskey.hidden = false;
        btnAddPasskey.disabled = false;
      }
      if (btnPasskeyLogin) {
        btnPasskeyLogin.hidden = true;
        btnPasskeyLogin.disabled = true;
      }
    } else {
      metaEl.hidden = false;
      if (avatar) avatar.textContent = "--";
      nameEl.textContent = tr("auth.name.off");
      if (badgeEl) {
        badgeEl.className = "v-badge v-badge--stale";
        badgeEl.textContent = tr("auth.state.off");
      }
      metaEl.textContent = tr("auth.meta.off");
      if (roleBadgeEl) {
        roleBadgeEl.hidden = true;
        roleBadgeEl.textContent = "";
      }
      if (adminSection) adminSection.hidden = true;
      if (sidebarAdminGroup) sidebarAdminGroup.hidden = true;
      clearAdminTables();

      if (btnLogout) btnLogout.disabled = true;
      if (btnPair) btnPair.disabled = true;
      if (btnRgpd) btnRgpd.disabled = true;
      if (btnDeleteAcct) {
        btnDeleteAcct.hidden = true;
        btnDeleteAcct.disabled = true;
      }
      if (btnDiscord) {
        btnDiscord.hidden = false;
        btnDiscord.disabled = false;
      }
      if (btnAddPasskey) {
        btnAddPasskey.hidden = true;
        btnAddPasskey.disabled = true;
      }
      if (btnPasskeyLogin) {
        btnPasskeyLogin.hidden = false;
        btnPasskeyLogin.disabled = false;
      }
    }
  }

  function handleRevoke(deviceId, deviceLabel) {
    var msg = currentLang === "en"
      ? ("Immediately revoke device \"" + (deviceLabel || deviceId) + "\" and invalidate all its refresh tokens?")
      : ("Révoquer immédiatement l'appareil « " + (deviceLabel || deviceId) + " » et invalider tous ses refresh tokens ?");
    confirmDialog({
      title: currentLang === "en" ? "Revoke device" : "Révoquer l'appareil",
      message: msg,
      confirmLabel: tr("devices.btn.revoke"),
      danger: true
    }).then(function (confirmed) {
      if (!confirmed) return;
      if (portalState.liveMode) {
        apiFetch("/api/devices/" + encodeURIComponent(deviceId) + "/revoke", {
          method: "POST"
        }).then(function (resp) {
          if (!resp.ok) {
            showToast(currentLang === "en"
              ? ("Unable to revoke device (HTTP " + resp.status + ").")
              : ("Impossible de révoquer l'appareil (HTTP " + resp.status + ")."));
            return;
          }
          showToast(currentLang === "en" ? "Device revoked immediately." : "Appareil révoqué immédiatement.");
          loadLiveSession();
        }).catch(function () {
          showToast(currentLang === "en" ? "Network error while revoking device." : "Erreur réseau lors de la révocation.");
        });
        return;
      }

      for (var i = 0; i < portalState.devices.length; i += 1) {
        var dev = portalState.devices[i];
        if (dev.id === deviceId && dev.status === "active") {
          dev.status = "revoked";
          dev.lastSeen = currentLang === "en" ? "Revoked just now" : "Révoqué à l'instant";
          renderDevicesTable();
          addLocalAuditEntry(currentLang === "en"
            ? ("Immediate revocation of device \"" + dev.label + "\" (" + dev.code + ").")
            : ("Révocation immédiate de l'appareil « " + dev.label + " » (" + dev.code + ")."));
          showToast((currentLang === "en" ? "Device revoked: " : "Appareil révoqué : ") + dev.label);
          return;
        }
      }
    });
  }

  function renderDevicesTable() {
    var tbody = document.getElementById("devices-tbody");
    if (!tbody) return;
    while (tbody.firstChild) {
      tbody.removeChild(tbody.firstChild);
    }

    if (portalState.devices.length === 0) {
      var emptyTr = document.createElement("tr");
      var emptyTd = document.createElement("td");
      emptyTd.colSpan = 6;
      emptyTd.className = "text-secondary";
      emptyTd.textContent = portalState.signedIn ? tr("devices.empty.in") : tr("devices.empty.out");
      emptyTr.appendChild(emptyTd);
      tbody.appendChild(emptyTr);
      return;
    }

    for (var i = 0; i < portalState.devices.length; i += 1) {
      var dev = portalState.devices[i];
      var trRow = document.createElement("tr");

      var tdLabel = document.createElement("td");
      tdLabel.textContent = dev.label;

      var tdCode = document.createElement("td");
      tdCode.className = "font-mono tabular-nums";
      tdCode.textContent = dev.code;

      var tdStorage = document.createElement("td");
      tdStorage.className = "font-mono text-secondary";
      tdStorage.textContent = dev.storage;

      var tdSeen = document.createElement("td");
      tdSeen.className = "text-secondary tabular-nums";
      var rawSeen = dev.lastSeen || dev.last_seen || "";
      var formattedSeen = formatLocalTimestamp(rawSeen, "datetime");
      if (dev.status === "revoked" && /^\d{4}-\d{2}-\d{2}T/.test(rawSeen)) {
        tdSeen.textContent = (currentLang === "en" ? "Revoked · " : "Révoqué · ") + formattedSeen;
      } else {
        tdSeen.textContent = formattedSeen;
      }

      var tdStatus = document.createElement("td");
      var badge = document.createElement("span");
      if (dev.status === "active") {
        badge.className = "v-badge v-badge--ok";
        badge.textContent = tr("devices.status.active");
      } else {
        badge.className = "v-badge v-badge--stale";
        badge.textContent = tr("devices.status.revoked");
      }
      tdStatus.appendChild(badge);

      var tdAction = document.createElement("td");
      tdAction.className = "num";
      var btn = document.createElement("button");
      btn.type = "button";
      if (dev.status === "active") {
        btn.className = "v-btn v-btn--danger";
        btn.textContent = tr("devices.btn.revoke");
        btn.addEventListener("click", (function (id, lbl) {
          return function () { handleRevoke(id, lbl); };
        })(dev.id, dev.label));
      } else {
        btn.className = "v-btn v-btn--ghost";
        btn.textContent = tr("devices.status.revoked");
        btn.disabled = true;
      }
      tdAction.appendChild(btn);

      trRow.appendChild(tdLabel);
      trRow.appendChild(tdCode);
      trRow.appendChild(tdStorage);
      trRow.appendChild(tdSeen);
      trRow.appendChild(tdStatus);
      trRow.appendChild(tdAction);
      tbody.appendChild(trRow);
    }
  }

  function b64urlToBytes(b64url) {
    var pad = b64url.replace(/-/g, "+").replace(/_/g, "/");
    while (pad.length % 4 !== 0) {
      pad += "=";
    }
    var bin = window.atob(pad);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function bytesToB64url(buffer) {
    var bytes = new Uint8Array(buffer);
    var bin = "";
    for (var i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    return window.btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function handleDeletePasskey(passkeyId, passkeyLabel) {
    var msg = currentLang === "en"
      ? ("Delete WebAuthn Passkey \"" + (passkeyLabel || passkeyId) + "\" from your account?")
      : ("Supprimer la Passkey WebAuthn « " + (passkeyLabel || passkeyId) + " » de votre compte ?");
    confirmDialog({
      title: currentLang === "en" ? "Delete Passkey" : "Supprimer la Passkey",
      message: msg,
      confirmLabel: tr("passkeys.btn.delete"),
      danger: true
    }).then(function (confirmed) {
      if (!confirmed) return;
      if (!portalState.liveMode) {
        portalState.passkeys = portalState.passkeys.filter(function (p) { return p.id !== passkeyId; });
        renderPasskeysTable();
        showToast(currentLang === "en" ? "Passkey deleted (simulation)." : "Passkey supprimée (simulation).");
        return;
      }
      apiFetch("/api/auth/passkey/" + encodeURIComponent(passkeyId) + "/delete", {
        method: "POST"
      }).then(function (resp) {
        if (!resp.ok) {
          showToast(currentLang === "en"
            ? ("Unable to delete Passkey (HTTP " + resp.status + ").")
            : ("Impossible de supprimer la Passkey (HTTP " + resp.status + ")."));
          return;
        }
        showToast(currentLang === "en" ? "WebAuthn Passkey deleted." : "Passkey WebAuthn supprimée.");
        loadLiveSession();
      }).catch(function () {
        showToast(currentLang === "en" ? "Network error while deleting Passkey." : "Erreur réseau lors de la suppression.");
      });
    });
  }

  function renderPasskeysTable() {
    var tbody = document.getElementById("passkeys-tbody");
    if (!tbody) return;
    while (tbody.firstChild) {
      tbody.removeChild(tbody.firstChild);
    }

    if (!Array.isArray(portalState.passkeys) || portalState.passkeys.length === 0) {
      var emptyTr = document.createElement("tr");
      var emptyTd = document.createElement("td");
      emptyTd.colSpan = 5;
      emptyTd.className = "text-secondary";
      emptyTd.textContent = portalState.signedIn ? tr("passkeys.empty.in") : tr("passkeys.empty.out");
      emptyTr.appendChild(emptyTd);
      tbody.appendChild(emptyTr);
      return;
    }

    for (var i = 0; i < portalState.passkeys.length; i += 1) {
      var pk = portalState.passkeys[i];
      var trRow = document.createElement("tr");

      var tdLabel = document.createElement("td");
      tdLabel.textContent = pk.label;

      var tdType = document.createElement("td");
      var badge = document.createElement("span");
      badge.className = "v-badge v-badge--info font-mono";
      badge.textContent = pk.cred_type || "public-key";
      tdType.appendChild(badge);

      var tdCreated = document.createElement("td");
      tdCreated.className = "text-secondary tabular-nums";
      tdCreated.textContent = formatLocalTimestamp(pk.created_at || "", "date");

      var tdLast = document.createElement("td");
      tdLast.className = "text-secondary tabular-nums";
      tdLast.textContent = formatLocalTimestamp(pk.last_used || "", "datetime");

      var tdAction = document.createElement("td");
      tdAction.className = "num";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "v-btn v-btn--danger";
      btn.textContent = tr("passkeys.btn.delete");
      btn.addEventListener("click", (function (id, lbl) {
        return function () { handleDeletePasskey(id, lbl); };
      })(pk.id, pk.label));
      tdAction.appendChild(btn);

      trRow.appendChild(tdLabel);
      trRow.appendChild(tdType);
      trRow.appendChild(tdCreated);
      trRow.appendChild(tdLast);
      trRow.appendChild(tdAction);
      tbody.appendChild(trRow);
    }
  }

  function renderAuditLog() {
    var ul = document.getElementById("account-audit-log");
    if (!ul) return;
    while (ul.firstChild) {
      ul.removeChild(ul.firstChild);
    }
    if (portalState.auditLog.length === 0) {
      var emptyLi = document.createElement("li");
      var emptySpan = document.createElement("span");
      emptySpan.className = "text-muted";
      emptySpan.textContent = tr("audit.empty");
      emptyLi.appendChild(emptySpan);
      ul.appendChild(emptyLi);
      return;
    }
    for (var i = 0; i < portalState.auditLog.length; i += 1) {
      var entry = portalState.auditLog[i];
      var li = document.createElement("li");
      var spanMsg = document.createElement("span");
      spanMsg.textContent = entry.text;
      var spanTime = document.createElement("span");
      spanTime.className = "text-muted tabular-nums";
      spanTime.textContent = formatLocalTimestamp(entry.time || "", "datetime");
      li.appendChild(spanMsg);
      li.appendChild(spanTime);
      ul.appendChild(li);
    }
  }

  function generateRfcCode() {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    var part1 = "";
    var part2 = "";
    for (var i = 0; i < 4; i += 1) {
      part1 += chars.charAt(Math.floor(Math.random() * chars.length));
      part2 += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return part1 + "-" + part2;
  }

  function apiFetch(path, options) {
    var opts = options || {};
    opts.credentials = "same-origin";
    var headers = opts.headers || {};
    if (opts.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    if (portalState.csrfToken && opts.method && opts.method !== "GET") {
      headers["X-Apsil-Csrf"] = portalState.csrfToken;
    }
    opts.headers = headers;
    return window.fetch(path, opts);
  }

  function setKpi(valId, subId, valText, subText) {
    var vEl = document.getElementById(valId);
    var sEl = document.getElementById(subId);
    if (vEl) vEl.textContent = valText;
    if (sEl && typeof subText === "string") sEl.textContent = subText;
  }

  function clearAdminTables() {
    portalState.adminStats = null;
    portalState.adminUsers = [];
    portalState.adminPage = 1;
    portalState.adminTotalUsers = 0;
    portalState.adminTotalPages = 1;
    portalState.adminHasPrev = false;
    portalState.adminHasNext = false;
    portalState.adminOffset = 0;
    var stBody = document.getElementById("admin-stats-tbody");
    var usBody = document.getElementById("admin-users-tbody");
    var countEl = document.getElementById("admin-users-count");
    var pagBar = document.getElementById("admin-users-pagination");
    if (stBody) {
      while (stBody.firstChild) stBody.removeChild(stBody.firstChild);
    }
    if (usBody) {
      while (usBody.firstChild) usBody.removeChild(usBody.firstChild);
    }
    if (countEl) countEl.textContent = "0";
    if (pagBar) pagBar.hidden = true;
    setKpi("admin-kpi-users", "admin-kpi-users-sub", "—", tr("admin.kpi.waiting"));
    setKpi("admin-kpi-devices", "admin-kpi-devices-sub", "—", "—");
    setKpi("admin-kpi-passkeys", "admin-kpi-passkeys-sub", "—", "Fido2NetLib · WebAuthn");
    setKpi("admin-kpi-sessions", "admin-kpi-sessions-sub", "—", "Cookies BFF HttpOnly");
    updateAdminFilterLabels();
  }

  function formatUptime(sec) {
    var s = Math.max(0, Math.floor(sec || 0));
    var d = Math.floor(s / 86400);
    var h = Math.floor((s % 86400) / 3600);
    var m = Math.floor((s % 3600) / 60);
    if (d > 0) return d + (currentLang === "en" ? " d " : " j ") + h + " h " + m + " min";
    if (h > 0) return h + " h " + m + " min";
    return m + " min";
  }

  function roleBadgeClass(role) {
    if (role === "admin") return "v-badge v-badge--critical font-mono";
    if (role === "tester") return "v-badge v-badge--info font-mono";
    return "v-badge font-mono";
  }

  function roleDisplayLabel(role) {
    if (role === "admin") return "admin";
    if (role === "tester") return "tester";
    return "user";
  }

  function renderAdminStats(stats) {
    var tbody = document.getElementById("admin-stats-tbody");
    if (!tbody || !stats) return;
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);

    var r = stats.users_by_role || { user: 0, tester: 0, admin: 0 };
    var dlTotal = 0;
    var dlDetail = currentLang === "en"
      ? "No tracked downloads yet"
      : "Aucun téléchargement suivi pour l'instant";
    if (Array.isArray(stats.downloads) && stats.downloads.length > 0) {
      var parts = [];
      for (var d = 0; d < stats.downloads.length; d += 1) {
        var dlItem = stats.downloads[d];
        var cnt = Number(dlItem.count || 0);
        if (cnt > 0) {
          dlTotal += cnt;
          parts.push(dlItem.package_key + ": " + cnt + (dlItem.updated_at ? (" (" + formatLocalTimestamp(dlItem.updated_at, "date") + ")") : ""));
        }
      }
      if (parts.length > 0) {
        dlDetail = parts.join(" · ");
      }
    }

    var active7 = stats.active_users_7d || 0;
    var active30 = stats.active_users_30d || 0;
    var activeDev = stats.active_devices || 0;
    var revokedDev = stats.revoked_devices || 0;

    setKpi(
      "admin-kpi-users",
      "admin-kpi-users-sub",
      String(stats.total_users || 0),
      active7 + " (7d) · " + active30 + " (30d)"
    );
    setKpi(
      "admin-kpi-devices",
      "admin-kpi-devices-sub",
      String(activeDev),
      activeDev + (currentLang === "en" ? " active · " : " actifs · ") + revokedDev + (currentLang === "en" ? " revoked" : " révoqués")
    );
    setKpi(
      "admin-kpi-passkeys",
      "admin-kpi-passkeys-sub",
      String(stats.total_passkeys || 0),
      "Fido2NetLib · WebAuthn"
    );
    setKpi(
      "admin-kpi-sessions",
      "admin-kpi-sessions-sub",
      String(stats.active_web_sessions || 0),
      (stats.api_profile || "public-local") + " · " + formatUptime(stats.server_uptime_sec)
    );

    var rows = currentLang === "en"
      ? [
          { label: "Registered accounts", val: String(stats.total_users || 0), detail: "user: " + r.user + " · tester: " + r.tester + " · admin: " + r.admin },
          { label: "Active accounts", val: active7 + " / " + active30, detail: "Active 7 d / 30 d (internal timestamp only)" },
          { label: "Paired devices", val: activeDev + " active", detail: revokedDev + " revoked" },
          { label: "WebAuthn Passkeys", val: String(stats.total_passkeys || 0), detail: "Registered FIDO2 keys (Fido2NetLib)" },
          { label: "Active web sessions", val: String(stats.active_web_sessions || 0), detail: "Non-expired HttpOnly BFF cookies" },
          { label: "Backend API", val: formatUptime(stats.server_uptime_sec), detail: "Compiled profile: " + (stats.api_profile || "public-local") }
        ]
      : [
          { label: "Comptes inscrits", val: String(stats.total_users || 0), detail: "user: " + r.user + " · tester: " + r.tester + " · admin: " + r.admin },
          { label: "Comptes actifs", val: active7 + " / " + active30, detail: "Actifs 7 j / 30 j (horodatage interne uniquement)" },
          { label: "Appareils appairés", val: activeDev + " actifs", detail: revokedDev + " révoqués" },
          { label: "Passkeys WebAuthn", val: String(stats.total_passkeys || 0), detail: "FIDO2 enregistrées (Fido2NetLib)" },
          { label: "Sessions web actives", val: String(stats.active_web_sessions || 0), detail: "Cookies BFF HttpOnly non expirés" },
          { label: "API Backend", val: formatUptime(stats.server_uptime_sec), detail: "Profil compilé : " + (stats.api_profile || "public-local") }
        ];
    if (dlTotal > 0) {
      rows.splice(5, 0, currentLang === "en"
        ? { label: "Aggregated downloads", val: String(dlTotal), detail: dlDetail }
        : { label: "Téléchargements agrégés", val: String(dlTotal), detail: dlDetail });
    }

    for (var i = 0; i < rows.length; i += 1) {
      var trRow = document.createElement("tr");
      var td1 = document.createElement("td");
      td1.textContent = rows[i].label;
      var td2 = document.createElement("td");
      td2.className = "num font-mono tabular-nums";
      td2.textContent = rows[i].val;
      var td3 = document.createElement("td");
      td3.className = "text-secondary";
      td3.textContent = rows[i].detail;
      trRow.appendChild(td1);
      trRow.appendChild(td2);
      trRow.appendChild(td3);
      tbody.appendChild(trRow);
    }
  }

  function updateAdminFilterLabels() {
    var users = portalState.adminUsers || [];
    var counts = { all: users.length, admin: 0, tester: 0, user: 0 };
    for (var i = 0; i < users.length; i += 1) {
      var role = users[i].role || "user";
      if (role === "admin") counts.admin += 1;
      else if (role === "tester") counts.tester += 1;
      else counts.user += 1;
    }

    var pills = document.querySelectorAll("#admin-role-filters .admin-role-pill");
    for (var j = 0; j < pills.length; j += 1) {
      var key = pills[j].getAttribute("data-role-filter") || "all";
      var labelKey = "admin.filter." + key;
      pills[j].textContent = users.length > 0 ? (tr(labelKey) + " (" + counts[key] + ")") : tr(labelKey);
      var isAct = key === portalState.adminRoleFilter;
      pills[j].classList.toggle("is-active", isAct);
      pills[j].setAttribute("aria-pressed", isAct ? "true" : "false");
    }
  }

  function handleAdminRoleUpdate(userId, displayName, newRole) {
    var msg = currentLang === "en"
      ? ("Change role of \"" + displayName + "\" to \"" + newRole + "\"?")
      : ("Modifier le rôle de « " + displayName + " » vers « " + newRole + " » ?");
    confirmDialog({
      title: currentLang === "en" ? "Update role" : "Modifier le rôle",
      message: msg,
      confirmLabel: tr("admin.users.apply"),
      danger: newRole === "admin"
    }).then(function (confirmed) {
      if (!confirmed) return;
      apiFetch("/api/admin/users/" + encodeURIComponent(userId) + "/role", {
        method: "PATCH",
        body: JSON.stringify({ role: newRole })
      }).then(function (resp) {
        return resp.json().catch(function () { return {}; }).then(function (payload) {
          if (!resp.ok) {
            showToast((currentLang === "en" ? "Role update failed: " : "Échec modification rôle : ") + (payload.error || ("HTTP " + resp.status)));
            return;
          }
          showToast((currentLang === "en" ? "Role updated: " : "Rôle mis à jour : ") + displayName + " → " + newRole);
          if (portalState.userId && portalState.userId === userId) {
            loadLiveSession();
          } else {
            loadAdminOverview();
          }
        });
      }).catch(function () {
        showToast(currentLang === "en" ? "Network error while updating role." : "Erreur réseau lors de la mise à jour du rôle.");
      });
    });
  }

  function renderAdminUsers(users) {
    var tbody = document.getElementById("admin-users-tbody");
    var countEl = document.getElementById("admin-users-count");
    if (!tbody) return;
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);

    var source = Array.isArray(users) ? users : [];
    var query = (portalState.adminSearchQuery || "").trim().toLowerCase();
    var roleFilter = portalState.adminRoleFilter || "all";

    var filtered = [];
    for (var f = 0; f < source.length; f += 1) {
      var candidate = source[f];
      var cRole = candidate.role || "user";
      if (roleFilter !== "all" && cRole !== roleFilter) continue;
      if (query) {
        var cName = (candidate.display_name || "").toLowerCase();
        if (cName.indexOf(query) === -1) continue;
      }
      filtered.push(candidate);
    }

    if (countEl) {
      var globalTotal = portalState.adminTotalUsers > 0 ? portalState.adminTotalUsers : source.length;
      countEl.textContent = source.length > 0 ? (filtered.length + " / " + globalTotal) : "0";
    }
    renderAdminPagination();

    if (source.length === 0) {
      var emptyTr = document.createElement("tr");
      var emptyTd = document.createElement("td");
      emptyTd.colSpan = 7;
      emptyTd.className = "text-secondary";
      emptyTd.textContent = tr("admin.users.empty");
      emptyTr.appendChild(emptyTd);
      tbody.appendChild(emptyTr);
      return;
    }

    if (filtered.length === 0) {
      var noMatchTr = document.createElement("tr");
      var noMatchTd = document.createElement("td");
      noMatchTd.colSpan = 7;
      noMatchTd.className = "text-secondary";
      noMatchTd.textContent = tr("admin.users.emptyFilter");
      noMatchTr.appendChild(noMatchTd);
      tbody.appendChild(noMatchTr);
      return;
    }

    for (var i = 0; i < filtered.length; i += 1) {
      var u = filtered[i];
      var trRow = document.createElement("tr");

      var tdName = document.createElement("td");
      tdName.textContent = u.display_name + (u.is_bootstrap_admin ? " (bootstrap)" : "");

      var tdRole = document.createElement("td");
      var badge = document.createElement("span");
      badge.className = roleBadgeClass(u.role);
      badge.textContent = roleDisplayLabel(u.role);
      tdRole.appendChild(badge);

      var tdDev = document.createElement("td");
      tdDev.className = "num font-mono tabular-nums";
      tdDev.textContent = String(u.device_count || 0);

      var tdPk = document.createElement("td");
      tdPk.className = "num font-mono tabular-nums";
      tdPk.textContent = String(u.passkey_count || 0);

      var tdCreated = document.createElement("td");
      tdCreated.className = "text-secondary tabular-nums";
      tdCreated.textContent = formatLocalTimestamp(u.created_at || "", "date");

      var tdLast = document.createElement("td");
      tdLast.className = "text-secondary tabular-nums";
      tdLast.textContent = formatLocalTimestamp(u.last_active_at || "", "datetime");

      var tdAction = document.createElement("td");
      tdAction.className = "num";
      var wrap = document.createElement("div");
      wrap.className = "portal-role-edit";

      var sel = document.createElement("select");
      sel.className = "portal-select";
      sel.setAttribute("aria-label", tr("admin.users.roleAria") + u.display_name);
      var roles = ["user", "tester", "admin"];
      for (var ri = 0; ri < roles.length; ri += 1) {
        var opt = document.createElement("option");
        opt.value = roles[ri];
        opt.textContent = roles[ri];
        if (roles[ri] === u.role) opt.selected = true;
        sel.appendChild(opt);
      }

      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "v-btn v-btn--secondary";
      btn.textContent = tr("admin.users.apply");
      if (u.is_bootstrap_admin) {
        sel.disabled = true;
        btn.disabled = true;
        btn.title = tr("admin.users.bootstrapTip");
      } else {
        btn.addEventListener("click", (function (uid, dname, selectEl) {
          return function () { handleAdminRoleUpdate(uid, dname, selectEl.value); };
        })(u.id, u.display_name, sel));
      }

      wrap.appendChild(sel);
      wrap.appendChild(btn);
      tdAction.appendChild(wrap);

      trRow.appendChild(tdName);
      trRow.appendChild(tdRole);
      trRow.appendChild(tdDev);
      trRow.appendChild(tdPk);
      trRow.appendChild(tdCreated);
      trRow.appendChild(tdLast);
      trRow.appendChild(tdAction);
      tbody.appendChild(trRow);
    }
  }

  function renderAdminPagination() {
    var pagBar = document.getElementById("admin-users-pagination");
    var summaryEl = document.getElementById("admin-page-summary");
    var prevBtn = document.getElementById("btn-admin-prev");
    var nextBtn = document.getElementById("btn-admin-next");
    var sizeSel = document.getElementById("admin-page-size");
    if (!pagBar) return;
    var showBar = portalState.liveMode && portalState.signedIn && portalState.userRole === "admin";
    pagBar.hidden = !showBar;
    if (!showBar) return;
    var total = portalState.adminTotalUsers || 0;
    var pages = Math.max(1, portalState.adminTotalPages || 1);
    var page = Math.max(1, portalState.adminPage || 1);
    var shown = Array.isArray(portalState.adminUsers) ? portalState.adminUsers.length : 0;
    if (summaryEl) {
      if (total <= 0 || shown <= 0) {
        summaryEl.textContent = tr("admin.page.empty");
      } else {
        var start = (portalState.adminOffset || 0) + 1;
        var end = start + shown - 1;
        summaryEl.textContent = tr("admin.page.summary")
          .replace("{start}", String(start))
          .replace("{end}", String(end))
          .replace("{total}", String(total))
          .replace("{page}", String(page))
          .replace("{pages}", String(pages));
      }
    }
    if (prevBtn) prevBtn.disabled = !portalState.adminHasPrev;
    if (nextBtn) nextBtn.disabled = !portalState.adminHasNext;
    if (sizeSel) sizeSel.value = String(portalState.adminPageSize || 25);
  }

  function loadAdminOverview() {
    if (!(portalState.liveMode && portalState.signedIn && portalState.userRole === "admin")) {
      clearAdminTables();
      return Promise.resolve(false);
    }
    var url = "/api/admin/overview?page=" + encodeURIComponent(String(portalState.adminPage || 1)) +
      "&pageSize=" + encodeURIComponent(String(portalState.adminPageSize || 25));
    return apiFetch(url, { method: "GET" })
      .then(function (resp) {
        if (!resp.ok) {
          clearAdminTables();
          return false;
        }
        return resp.json().then(function (data) {
          if (!data) return false;
          portalState.adminStats = data.stats || null;
          portalState.adminUsers = Array.isArray(data.users) ? data.users : [];
          var pag = data.pagination || {};
          portalState.adminPage = typeof pag.page === "number" ? pag.page : portalState.adminPage;
          portalState.adminPageSize = typeof pag.page_size === "number" ? pag.page_size : portalState.adminPageSize;
          portalState.adminOffset = typeof pag.offset === "number" ? pag.offset : 0;
          portalState.adminTotalUsers = typeof pag.total_users === "number"
            ? pag.total_users
            : ((data.stats && typeof data.stats.total_users === "number") ? data.stats.total_users : portalState.adminUsers.length);
          portalState.adminTotalPages = typeof pag.total_pages === "number" ? pag.total_pages : 1;
          portalState.adminHasPrev = !!pag.has_prev;
          portalState.adminHasNext = !!pag.has_next;
          renderAdminStats(portalState.adminStats);
          updateAdminFilterLabels();
          renderAdminUsers(portalState.adminUsers);
          return true;
        });
      })
      .catch(function () {
        clearAdminTables();
        return false;
      });
  }

  function enterOfflineDemo() {
    if (window.location.protocol !== "file:") {
      return;
    }
    portalState.authLoaded = true;
    portalState.serverError = false;
    portalState.serverErrorStatus = 0;
    portalState.buildProfile = "public-local";
    portalState.liveMode = false;
    portalState.csrfToken = null;
    portalState.signedIn = true;
    portalState.userId = "demo-user";
    portalState.userName = "Cmdr_Valen";
    portalState.userRole = "user";
    portalState.privacyLevel = "Approx";
    portalState.passkeys = [
      { id: "pk-demo-1", label: currentLang === "en" ? "Windows Hello (demo)" : "Windows Hello (démo)", cred_type: "public-key", created_at: "23/12/2026", last_used: currentLang === "en" ? "Just now" : "À l'instant" }
    ];
    portalState.devices = buildInitialDevices();
    portalState.auditLog = buildDemoAuditLog();
    var codeInput = document.getElementById("rfc-code-input");
    var preview = document.getElementById("rfc-preview-code");
    if (codeInput && !codeInput.value) {
      codeInput.value = "ABCD-1234";
      if (preview) preview.textContent = "ABCD-1234";
    }
    renderAuthProfile();
    renderDevicesTable();
    renderPasskeysTable();
    renderAuditLog();
  }

  function showServerError(statusCode) {
    portalState.authLoaded = true;
    portalState.serverError = true;
    portalState.serverErrorStatus = statusCode || 0;
    portalState.liveMode = false;
    portalState.signedIn = false;
    portalState.csrfToken = null;
    portalState.userId = "";
    portalState.userName = "";
    portalState.userRole = "user";
    portalState.devices = [];
    portalState.passkeys = [];
    portalState.auditLog = [];
    renderAuthProfile();
    renderDevicesTable();
    renderPasskeysTable();
    renderAuditLog();
  }

  function loadLiveSession() {
    if (sessionLoadPromise) {
      return sessionLoadPromise;
    }
    sessionLoadPromise = apiFetch("/api/me", { method: "GET" })
      .then(function (resp) {
        if (!resp.ok) {
          showServerError(resp.status);
          return false;
        }
        return resp.json().then(function (data) {
          portalState.authLoaded = true;
          portalState.serverError = false;
          portalState.serverErrorStatus = 0;
          portalState.liveMode = true;
          portalState.buildProfile = (data && typeof data.build_profile === "string" && data.build_profile) ? data.build_profile : "public-local";
          if (data && data.signed_in && data.user) {
            portalState.signedIn = true;
            portalState.csrfToken = data.csrf_token || null;
            portalState.userId = data.user.id || "";
            portalState.userName = data.user.display_name || "Pilot";
            portalState.userRole = data.user.role || "user";
            portalState.privacyLevel = data.user.privacy_level || "Approx";
            portalState.devices = Array.isArray(data.devices) ? data.devices : [];
            portalState.passkeys = Array.isArray(data.passkeys) ? data.passkeys : [];
            portalState.auditLog = Array.isArray(data.audit_log) ? data.audit_log : [];
          } else {
            portalState.signedIn = false;
            portalState.csrfToken = null;
            portalState.userId = "";
            portalState.userName = "";
            portalState.userRole = "user";
            portalState.devices = [];
            portalState.passkeys = [];
            portalState.auditLog = [];
          }
          renderAuthProfile();
          renderDevicesTable();
          renderPasskeysTable();
          renderAuditLog();
          if (portalState.signedIn && portalState.userRole === "admin") {
            return loadAdminOverview().then(function () { return true; });
          }
          clearAdminTables();
          return true;
        });
      })
      .catch(function () {
        showServerError(0);
        return false;
      })
      .then(function (ok) {
        sessionLoadPromise = null;
        return ok;
      });
    return sessionLoadPromise;
  }

  function applyQueryParams() {
    try {
      var params = new URLSearchParams(window.location.search || "");
      var code = (params.get("user_code") || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
      if (USER_CODE_RE.test(code)) {
        savePendingUserCode(code);
        portalState.userCodeDirty = true;
      } else {
        code = readPendingUserCode();
      }
      if (code) {
        var codeInput = document.getElementById("rfc-code-input");
        var preview = document.getElementById("rfc-preview-code");
        if (codeInput) codeInput.value = code;
        if (preview) preview.textContent = code;
      }
      var authErr = params.get("auth_error");
      if (authErr) {
        stripQueryParam("auth_error");
        showToast(translateAuthError(authErr));
      }
    } catch (_e) { /* ignore */ }
  }

  function bindUiEvents() {
    var codeInput = document.getElementById("rfc-code-input");
    var labelInput = document.getElementById("rfc-device-label");
    var preview = document.getElementById("rfc-preview-code");

    if (codeInput && preview) {
      codeInput.addEventListener("input", function () {
        var clean = this.value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
        this.value = clean;
        preview.textContent = clean || "----";
        portalState.userCodeDirty = true;
        if (USER_CODE_RE.test(clean)) {
          savePendingUserCode(clean);
        }
      });
    }

    var btnRetry = document.getElementById("btn-retry-session");
    if (btnRetry) {
      btnRetry.addEventListener("click", function () {
        btnRetry.disabled = true;
        loadLiveSession().then(function (ok) {
          btnRetry.disabled = false;
          if (ok) {
            showToast(currentLang === "en" ? "Connection restored." : "Connexion rétablie.");
          }
        });
      });
    }

    var btnGen = document.getElementById("btn-gen-code");
    if (btnGen && codeInput && preview) {
      btnGen.addEventListener("click", function () {
        var code = generateRfcCode();
        codeInput.value = code;
        preview.textContent = code;
        portalState.userCodeDirty = true;
        showToast((currentLang === "en" ? "Sample code generated: " : "Code d'exemple généré : ") + code);
      });
    }

    var btnPair = document.getElementById("btn-pair-device");
    if (btnPair && codeInput && labelInput) {
      btnPair.addEventListener("click", function () {
        if (!portalState.signedIn) {
          showToast(currentLang === "en" ? "Please sign in with Discord first." : "Veuillez d'abord vous connecter via Discord.");
          return;
        }
        var code = (codeInput.value || "").trim().toUpperCase();
        if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) {
          showToast(currentLang === "en" ? "Invalid format: use XXXX-XXXX (e.g. ABCD-1234)." : "Format invalide : utilisez XXXX-XXXX (ex. ABCD-1234).");
          codeInput.focus();
          return;
        }
        var label = (labelInput.value || "").trim() || "Apsil Agent — Windows";

        if (portalState.liveMode) {
          apiFetch("/api/oauth/device/approve", {
            method: "POST",
            body: JSON.stringify({ user_code: code, device_label: label })
          }).then(function (resp) {
            return resp.json().catch(function () { return {}; }).then(function (payload) {
              if (!resp.ok) {
                showToast((currentLang === "en" ? "Pairing denied: " : "Appairage refusé : ") + (payload.error || ("HTTP " + resp.status)));
                return;
              }
              clearPendingUserCode();
              showToast((currentLang === "en" ? "Device paired: " : "Appareil appairé : ") + label);
              loadLiveSession();
            });
          }).catch(function () {
            showToast(currentLang === "en" ? "Network error during pairing." : "Erreur réseau lors de l'appairage.");
          });
          return;
        }

        clearPendingUserCode();
        portalState.devices.unshift({
          id: "dev-" + String(Date.now()).slice(-4),
          label: label,
          code: code,
          storage: "DPAPI (CurrentUser)",
          lastSeen: currentLang === "en" ? "Paired just now" : "Appairé à l'instant",
          status: "active"
        });
        renderDevicesTable();
        addLocalAuditEntry(currentLang === "en"
          ? ("Simulated RFC 8628 pairing for \"" + label + "\" (" + code + ").")
          : ("Appairage RFC 8628 simulé pour « " + label + " » (" + code + ")."));
        showToast((currentLang === "en" ? "Device paired (simulation): " : "Appareil appairé (simulation) : ") + label);
      });
    }

    var btnDiscord = document.getElementById("btn-discord-login");
    if (btnDiscord) {
      btnDiscord.addEventListener("click", function () {
        if (portalState.liveMode) {
          var codeVal = codeInput ? (codeInput.value || "").trim().toUpperCase() : "";
          var pending = (portalState.userCodeDirty && USER_CODE_RE.test(codeVal)) ? codeVal : readPendingUserCode();
          var loginUrl = "/api/auth/discord/login";
          if (pending) {
            savePendingUserCode(pending);
            loginUrl += "?user_code=" + encodeURIComponent(pending);
          }
          window.location.assign(loginUrl);
          return;
        }
        if (window.location.protocol !== "file:") return;
        portalState.signedIn = true;
        renderAuthProfile();
        addLocalAuditEntry(currentLang === "en"
          ? "Simulated Discord sign-in (offline mode)."
          : "Connexion Discord simulée (mode hors-ligne).");
        showToast(currentLang === "en"
          ? "Signed in via Discord (local simulation)."
          : "Connecté via Discord (simulation locale).");
      });
    }

    var btnPasskeyLogin = document.getElementById("btn-passkey-login");
    if (btnPasskeyLogin) {
      btnPasskeyLogin.addEventListener("click", function () {
        if (!portalState.liveMode) {
          portalState.signedIn = true;
          renderAuthProfile();
          showToast(currentLang === "en"
            ? "Signed in with Passkey (local simulation)."
            : "Connecté par Passkey (simulation locale).");
          return;
        }
        if (!window.PublicKeyCredential || !navigator.credentials || typeof navigator.credentials.get !== "function") {
          showToast(currentLang === "en"
            ? "This browser does not support WebAuthn / Passkeys."
            : "Ce navigateur ne prend pas en charge WebAuthn / Passkeys.");
          return;
        }

        apiFetch("/api/auth/passkey/login/options", { method: "POST" })
          .then(function (resp) {
            if (!resp.ok) {
              throw new Error("HTTP " + resp.status);
            }
            return resp.json();
          })
          .then(function (opts) {
            var publicKey = {
              challenge: b64urlToBytes(opts.challenge),
              rpId: opts.rpId,
              timeout: opts.timeout || 60000,
              userVerification: opts.userVerification || "preferred"
            };
            if (Array.isArray(opts.allowCredentials) && opts.allowCredentials.length > 0) {
              publicKey.allowCredentials = opts.allowCredentials.map(function (c) {
                return {
                  type: c.type || "public-key",
                  id: b64urlToBytes(c.id),
                  transports: c.transports
                };
              });
            }
            return navigator.credentials.get({ publicKey: publicKey });
          })
          .then(function (cred) {
            if (!cred) {
              throw new Error("Cancelled");
            }
            var assertion = {
              id: cred.id,
              rawId: bytesToB64url(cred.rawId),
              type: cred.type,
              response: {
                authenticatorData: bytesToB64url(cred.response.authenticatorData),
                clientDataJson: bytesToB64url(cred.response.clientDataJSON),
                signature: bytesToB64url(cred.response.signature),
                userHandle: cred.response.userHandle ? bytesToB64url(cred.response.userHandle) : null
              },
              clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {}
            };
            return apiFetch("/api/auth/passkey/login/verify", {
              method: "POST",
              body: JSON.stringify({ assertion: assertion })
            });
          })
          .then(function (resp) {
            if (!resp.ok) {
              showToast((currentLang === "en" ? "Passkey sign-in refused (HTTP " : "Connexion par Passkey refusée (HTTP ") + resp.status + ").");
              return;
            }
            showToast(currentLang === "en" ? "Signed in with WebAuthn Passkey." : "Connecté par Passkey WebAuthn.");
            loadLiveSession();
          })
          .catch(function (err) {
            if (err && err.name === "NotAllowedError") {
              showToast(currentLang === "en" ? "Passkey operation cancelled." : "Opération Passkey annulée.");
              return;
            }
            showToast(currentLang === "en" ? "Passkey sign-in failed." : "Échec de la connexion par Passkey.");
          });
      });
    }

    var btnPasskey = document.getElementById("btn-add-passkey");
    if (btnPasskey) {
      btnPasskey.addEventListener("click", function () {
        if (!portalState.signedIn) {
          showToast(currentLang === "en"
            ? "Sign in with Discord first to add a Passkey."
            : "Connectez-vous d'abord via Discord pour ajouter une Passkey.");
          return;
        }
        if (!portalState.liveMode) {
          portalState.passkeys.unshift({
            id: "pk-" + String(Date.now()).slice(-4),
            label: "Windows Hello (démo)",
            cred_type: "public-key",
            created_at: currentLang === "en" ? "Today" : "Aujourd'hui",
            last_used: currentLang === "en" ? "Just now" : "À l'instant"
          });
          renderPasskeysTable();
          showToast(currentLang === "en" ? "Passkey added (local simulation)." : "Passkey ajoutée (simulation locale).");
          return;
        }
        if (!window.PublicKeyCredential || !navigator.credentials || typeof navigator.credentials.create !== "function") {
          showToast(currentLang === "en"
            ? "This browser does not support WebAuthn / Passkeys."
            : "Ce navigateur ne prend pas en charge WebAuthn / Passkeys.");
          return;
        }

        var defaultLabel = "Windows Hello / Passkey";
        promptDialog({
          title: tr("dialog.passkeyTitle"),
          message: tr("dialog.passkeyDesc"),
          defaultValue: defaultLabel
        }).then(function (entered) {
          if (entered === null) {
            return;
          }
          var label = (entered || defaultLabel).trim().slice(0, 48);

          apiFetch("/api/auth/passkey/register/options", { method: "POST" })
            .then(function (resp) {
              if (!resp.ok) {
                throw new Error("HTTP " + resp.status);
              }
              return resp.json();
            })
            .then(function (opts) {
              var publicKey = {
                challenge: b64urlToBytes(opts.challenge),
                rp: opts.rp,
                user: {
                  id: b64urlToBytes(opts.user.id),
                  name: opts.user.name,
                  displayName: opts.user.displayName
                },
                pubKeyCredParams: opts.pubKeyCredParams,
                timeout: opts.timeout || 60000,
                attestation: opts.attestation || "none",
                authenticatorSelection: opts.authenticatorSelection
              };
              if (Array.isArray(opts.excludeCredentials) && opts.excludeCredentials.length > 0) {
                publicKey.excludeCredentials = opts.excludeCredentials.map(function (c) {
                  return {
                    type: c.type || "public-key",
                    id: b64urlToBytes(c.id),
                    transports: c.transports
                  };
                });
              }
              return navigator.credentials.create({ publicKey: publicKey });
            })
            .then(function (cred) {
              if (!cred) {
                throw new Error("Cancelled");
              }
              var transports = (cred.response && typeof cred.response.getTransports === "function")
                ? cred.response.getTransports()
                : [];
              var attestation = {
                id: cred.id,
                rawId: bytesToB64url(cred.rawId),
                type: cred.type,
                response: {
                  attestationObject: bytesToB64url(cred.response.attestationObject),
                  clientDataJson: bytesToB64url(cred.response.clientDataJSON),
                  transports: transports
                },
                clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {}
              };
              return apiFetch("/api/auth/passkey/register/verify", {
                method: "POST",
                body: JSON.stringify({ label: label, attestation: attestation })
              });
            })
            .then(function (resp) {
              return resp.json().catch(function () { return {}; }).then(function (payload) {
                if (!resp.ok) {
                  showToast((currentLang === "en" ? "Passkey registration refused: " : "Enregistrement Passkey refusé : ") + (payload.error || ("HTTP " + resp.status)));
                  return;
                }
                showToast((currentLang === "en" ? "Passkey registered: " : "Passkey enregistrée : ") + label);
                loadLiveSession();
              });
            })
            .catch(function (err) {
              if (err && err.name === "NotAllowedError") {
                showToast(currentLang === "en" ? "Passkey creation cancelled." : "Création de Passkey annulée.");
                return;
              }
              showToast(currentLang === "en" ? "Passkey registration failed." : "Échec de l'enregistrement de la Passkey.");
            });
        });
      });
    }

    var btnLogout = document.getElementById("btn-logout");
    if (btnLogout) {
      btnLogout.addEventListener("click", function () {
        if (portalState.liveMode) {
          btnLogout.disabled = true;
          apiFetch("/api/auth/logout", { method: "POST" }).then(function (resp) {
            if (!resp.ok) {
              btnLogout.disabled = false;
              showToast(currentLang === "en"
                ? ("Sign out failed (HTTP " + resp.status + ").")
                : ("Échec de la déconnexion (HTTP " + resp.status + ")."));
              return;
            }
            portalState.signedIn = false;
            portalState.csrfToken = null;
            portalState.userId = "";
            portalState.userName = "";
            portalState.userRole = "user";
            portalState.devices = [];
            portalState.passkeys = [];
            portalState.auditLog = [];
            renderAuthProfile();
            renderDevicesTable();
            renderPasskeysTable();
            renderAuditLog();
            clearAdminTables();
            showToast(currentLang === "en" ? "Signed out." : "Session déconnectée.");
          }).catch(function () {
            btnLogout.disabled = false;
            showToast(currentLang === "en" ? "Network error during sign out." : "Erreur réseau lors de la déconnexion.");
          });
          return;
        }
        portalState.signedIn = false;
        renderAuthProfile();
        addLocalAuditEntry(currentLang === "en"
          ? "Signed out of local simulation."
          : "Déconnexion de la simulation locale.");
        showToast(currentLang === "en" ? "Signed out." : "Session déconnectée.");
      });
    }

    var privacySel = document.getElementById("privacy-level-select");
    if (privacySel) {
      privacySel.addEventListener("change", function () {
        var prevLevel = portalState.privacyLevel || "Approx";
        var nextLevel = this.value;
        if (portalState.liveMode && portalState.signedIn) {
          if (portalState.buildProfile !== "full-lab") {
            privacySel.value = prevLevel;
            return;
          }
          apiFetch("/api/me/privacy", {
            method: "PATCH",
            body: JSON.stringify({ privacy_level: nextLevel })
          }).then(function (resp) {
            if (!resp.ok) {
              privacySel.value = prevLevel;
              portalState.privacyLevel = prevLevel;
              showToast(currentLang === "en" ? "Failed to save privacy level." : "Échec de sauvegarde confidentialité.");
              return;
            }
            portalState.privacyLevel = nextLevel;
            showToast((currentLang === "en" ? "Privacy level saved: " : "Confidentialité enregistrée : ") + nextLevel);
          }).catch(function () {
            privacySel.value = prevLevel;
            portalState.privacyLevel = prevLevel;
            showToast(currentLang === "en" ? "Network error." : "Erreur réseau.");
          });
          return;
        }
        portalState.privacyLevel = nextLevel;
        addLocalAuditEntry(currentLang === "en"
          ? ("Privacy level set to \"" + nextLevel + "\".")
          : ("Niveau de confidentialité réglé sur « " + nextLevel + " »."));
        showToast((currentLang === "en" ? "Privacy level saved: " : "Confidentialité enregistrée : ") + nextLevel);
      });
    }

    var btnRgpd = document.getElementById("btn-export-rgpd");
    if (btnRgpd) {
      btnRgpd.addEventListener("click", function () {
        if (portalState.liveMode && portalState.signedIn) {
          btnRgpd.disabled = true;
          apiFetch("/api/me/export", { method: "POST" })
            .then(function (resp) {
              if (!resp.ok) {
                throw new Error("HTTP " + resp.status);
              }
              return resp.blob();
            })
            .then(function (blob) {
              var objUrl = URL.createObjectURL(blob);
              var anchor = document.createElement("a");
              anchor.href = objUrl;
              anchor.download = "apsil-rgpd-export.json";
              anchor.className = "v-sr-only";
              document.body.appendChild(anchor);
              anchor.click();
              document.body.removeChild(anchor);
              window.setTimeout(function () { URL.revokeObjectURL(objUrl); }, 1000);
              showToast(currentLang === "en"
                ? "GDPR export downloaded (0 telemetry data)."
                : "Export RGPD téléchargé (0 donnée de télémétrie).");
            })
            .catch(function () {
              showToast(currentLang === "en"
                ? "Unable to export GDPR data."
                : "Impossible de générer l'export RGPD.");
            })
            .then(function () {
              btnRgpd.disabled = !portalState.signedIn;
            });
          return;
        }
        addLocalAuditEntry(currentLang === "en"
          ? "Simulated GDPR export (0 telemetry data)."
          : "Export RGPD simulé (0 donnée de télémétrie).");
        showToast(currentLang === "en"
          ? "GDPR export ready (simulation, 0 telemetry data)."
          : "Export RGPD prêt (simulation, 0 donnée de télémétrie).");
      });
    }

    var btnDeleteAcct = document.getElementById("btn-delete-account");
    if (btnDeleteAcct) {
      btnDeleteAcct.addEventListener("click", function () {
        if (!portalState.signedIn) return;
        confirmDialog({
          title: currentLang === "en" ? "Delete account permanently" : "Supprimer mon compte définitivement",
          message: currentLang === "en"
            ? "This immediately deletes your portal account, paired devices, Passkeys, and audit log (GDPR cascade deletion). Local captures on your PC are unaffected."
            : "Cette action supprime immédiatement votre compte portail, vos appareils appairés, vos Passkeys et votre journal d'audit (suppression en cascade RGPD). Vos captures locales sur votre PC ne sont pas affectées.",
          confirmLabel: tr("privacy.btnDelete"),
          danger: true
        }).then(function (confirmed) {
          if (!confirmed) return;
          if (!portalState.liveMode) {
            clearPendingUserCode();
            portalState.signedIn = false;
            portalState.devices = [];
            portalState.passkeys = [];
            portalState.auditLog = [];
            renderAuthProfile();
            renderDevicesTable();
            renderPasskeysTable();
            renderAuditLog();
            showToast(currentLang === "en" ? "Account deleted (local simulation)." : "Compte supprimé (simulation locale).");
            return;
          }
          btnDeleteAcct.disabled = true;
          apiFetch("/api/me", { method: "DELETE" })
            .then(function (resp) {
              if (!resp.ok) {
                btnDeleteAcct.disabled = false;
                showToast(currentLang === "en"
                  ? ("Account deletion failed (HTTP " + resp.status + ").")
                  : ("Échec de la suppression du compte (HTTP " + resp.status + ")."));
                return;
              }
              clearPendingUserCode();
              portalState.signedIn = false;
              portalState.csrfToken = null;
              portalState.userId = "";
              portalState.userName = "";
              portalState.userRole = "user";
              portalState.devices = [];
              portalState.passkeys = [];
              portalState.auditLog = [];
              renderAuthProfile();
              renderDevicesTable();
              renderPasskeysTable();
              renderAuditLog();
              clearAdminTables();
              showToast(currentLang === "en"
                ? "Your portal account and related server records have been deleted."
                : "Votre compte portail et ses données serveur associées ont été supprimés.");
            })
            .catch(function () {
              btnDeleteAcct.disabled = false;
              showToast(currentLang === "en" ? "Network error while deleting account." : "Erreur réseau lors de la suppression du compte.");
            });
        });
      });
    }

    var btnAdminRefresh = document.getElementById("btn-admin-refresh");
    if (btnAdminRefresh) {
      btnAdminRefresh.addEventListener("click", function () {
        btnAdminRefresh.disabled = true;
        loadAdminOverview().then(function (ok) {
          btnAdminRefresh.disabled = false;
          showToast(ok
            ? (currentLang === "en" ? "Statistics and accounts refreshed." : "Statistiques et comptes actualisés.")
            : (currentLang === "en" ? "Failed to refresh admin overview." : "Échec de l'actualisation admin."));
        });
      });
    }

    var adminSearch = document.getElementById("admin-user-search");
    if (adminSearch) {
      adminSearch.addEventListener("input", function () {
        portalState.adminSearchQuery = this.value || "";
        renderAdminUsers(portalState.adminUsers);
      });
    }

    var rolePills = document.querySelectorAll("#admin-role-filters .admin-role-pill");
    for (var rp = 0; rp < rolePills.length; rp += 1) {
      rolePills[rp].addEventListener("click", function () {
        portalState.adminRoleFilter = this.getAttribute("data-role-filter") || "all";
        updateAdminFilterLabels();
        renderAdminUsers(portalState.adminUsers);
      });
    }

    var btnAdminPrev = document.getElementById("btn-admin-prev");
    if (btnAdminPrev) {
      btnAdminPrev.addEventListener("click", function () {
        if (!portalState.adminHasPrev || portalState.adminPage <= 1) return;
        portalState.adminPage -= 1;
        loadAdminOverview();
      });
    }

    var btnAdminNext = document.getElementById("btn-admin-next");
    if (btnAdminNext) {
      btnAdminNext.addEventListener("click", function () {
        if (!portalState.adminHasNext) return;
        portalState.adminPage += 1;
        loadAdminOverview();
      });
    }

    var adminPageSizeSel = document.getElementById("admin-page-size");
    if (adminPageSizeSel) {
      adminPageSizeSel.addEventListener("change", function () {
        var nextSize = parseInt(this.value, 10);
        if (!isFinite(nextSize) || nextSize < 1) nextSize = 25;
        portalState.adminPageSize = Math.min(100, nextSize);
        portalState.adminPage = 1;
        loadAdminOverview();
      });
    }

    var btnReset = document.getElementById("btn-reset-demo");
    if (btnReset) {
      btnReset.addEventListener("click", function () {
        if (window.location.protocol !== "file:") {
          loadLiveSession();
          showToast(currentLang === "en" ? "Session reloaded from server." : "Session rechargée depuis le serveur.");
          return;
        }
        enterOfflineDemo();
        showToast(currentLang === "en"
          ? "Account & Devices simulation reset."
          : "Simulation Compte & Appareils réinitialisée.");
      });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (typeof window.__APSIL_APPLY_RELEASE__ === "function") {
      window.__APSIL_APPLY_RELEASE__(document);
    }
    hydrateIcons();
    initLanguageToggle();
    initColorblindToggle();
    initSidebar();
    applyLanguage(currentLang);
    applyQueryParams();
    bindUiEvents();

    if (window.location.protocol === "file:") {
      enterOfflineDemo();
    } else {
      loadLiveSession();
    }
  });
})();
