/* ==========================================================================
   APSIL — apps/site (site.js)
   Zero-build / Zero-CDN / Zero-network (CSP connect-src 'none', zero .style.)
   ========================================================================== */

(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var LANG_KEY = "apsil-lang";
  var THEME_KEY = "apsil-theme";
  var currentLang = "en";
  var currentMode = "dogfight";
  var REL = window.__APSIL_RELEASE__ || {};
  var WEB_TAG = REL.webTag || window.__APSIL_VERSION__ || "";
  var AGENT_TAG = REL.agentTag || "";
  var AGENT_ZIP = REL.agent_zip_name || "ApsilAgent.zip";
  var SDK_TAG = REL.sdkTag || (REL.sdk && REL.sdk.tag) || "5.0+";

  var ICON_DEFS = {
    "icon-shard-ok": [
      { tag: "polygon", attrs: { points: "12 3 19.5 7.5 19.5 16.5 12 21 4.5 16.5 4.5 7.5" } },
      { tag: "path", attrs: { d: "M8.5 12.2 L11 14.8 L16 9.5" } }
    ],
    "icon-lock": [
      { tag: "rect", attrs: { x: "5", y: "11", width: "14", height: "9", rx: "2" } },
      { tag: "path", attrs: { d: "M8 11 V7.5 A4 4 0 0 1 16 7.5 V11" } },
      { tag: "circle", attrs: { cx: "12", cy: "15.5", r: "1", fill: "currentColor", stroke: "none" } }
    ],
    "icon-eye": [
      { tag: "path", attrs: { d: "M2 12 C4.8 7.4 8.2 5.2 12 5.2 C15.8 5.2 19.2 7.4 22 12 C19.2 16.6 15.8 18.8 12 18.8 C8.2 18.8 4.8 16.6 2 12 Z" } },
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } }
    ],
    "icon-download": [
      { tag: "path", attrs: { d: "M12 4 V15" } },
      { tag: "path", attrs: { d: "M7.5 10.5 L12 15 L16.5 10.5" } },
      { tag: "path", attrs: { d: "M5 19 H19" } }
    ],
    "icon-play": [
      { tag: "polygon", attrs: { points: "7 5 19 12 7 19" } }
    ],
    "icon-chevron-right": [
      { tag: "path", attrs: { d: "M9 6 L15 12 L9 18" } }
    ],
    "icon-menu": [
      { tag: "path", attrs: { d: "M4 7 H20" } },
      { tag: "path", attrs: { d: "M4 12 H20" } },
      { tag: "path", attrs: { d: "M4 17 H20" } }
    ],
    "icon-copy": [
      { tag: "rect", attrs: { x: "9", y: "9", width: "11", height: "11", rx: "2" } },
      { tag: "path", attrs: { d: "M6 15 H5 A2 2 0 0 1 3 13 V5 A2 2 0 0 1 5 3 H13 A2 2 0 0 1 15 5 V6" } }
    ],
    "icon-pulse": [
      { tag: "path", attrs: { d: "M3 13 H7 L10 6 L14 18 L17 11 H21" } }
    ],
    "icon-shield": [
      { tag: "path", attrs: { d: "M12 3 L19 6 V11.5 C19 16 15.8 19.6 12 21 C8.2 19.6 5 16 5 11.5 V6 Z" } }
    ],
    "icon-globe": [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
      { tag: "ellipse", attrs: { cx: "12", cy: "12", rx: "4", ry: "9" } },
      { tag: "path", attrs: { d: "M3.5 12 H20.5" } }
    ],
    "icon-terminal": [
      { tag: "path", attrs: { d: "M5 7 L10 12 L5 17" } },
      { tag: "path", attrs: { d: "M12 17 H19" } }
    ]
  };

  var I18N = {
    fr: {
      "doc.title.landing": "Apsil " + WEB_TAG + " — Replays 3D Dogfight & Racing",
      "doc.title.security": "Apsil " + WEB_TAG + " — Sécurité, Transparence & Conformité",
      "doc.title.packs": "Apsil " + WEB_TAG + " — Data Packs & Format Communautaire",
      "nav.aria": "Navigation principale",
      "nav.menuAria": "Ouvrir le menu",
      "nav.replay": "Replay",
      "nav.downloads": "Téléchargements",
      "nav.packs": "Packs",
      "nav.security": "Sécurité",
      "nav.securityFull": "Sécurité & Transparence",
      "nav.portal": "Portail",
      "footer.portalOptional": "Portail (optionnel)",
      "nav.testers": "Testeurs",
      "nav.portalTitle": "Portail testeur optionnel — aucun compte requis pour l'Agent ni Replay",
      "nav.colorblind": "Daltonien",
      "nav.colorblindAria": "Activer le mode daltonien Okabe-Ito",
      "nav.colorblindTitle": "Palette daltonienne Okabe-Ito",
      "nav.openReplay": "Ouvrir Replay",
      "hero.pill": "STAR CITIZEN 5.0+ · GRATUIT · 100 % LOCAL · SANS COMPTE",
      "hero.pillarsAria": "Fonctionnalités clés",
      "hero.title1": "Replays 3D Dogfight",
      "hero.titleHighlight1": "& Racing.",
      "hero.title2": "Débriefez chaque vol,",
      "hero.titleHighlight2": "progressez.",
      "hero.lead": "Replays 3D façon Tacview et télémétrie Racing façon MoTeC pour Star Citizen 5.0+. Combinez vos vols 30 Hz avec OBS Auto-Sync en split vidéo, annotations à la craie (Télestrateur) et SoloHud avionique passif en option — gratuit, 100 % local et sans compte.",
      "hero.ctaAgent": "Télécharger Apsil Agent",
      "hero.ctaViewer": "Lancer le Viewer",
      "hero.footnotePrefix": "Gratuit & 100 % local",
      "hero.trustLink": "Sécurité & Centre de confiance →",
      "hero.sdkLink": "SDK CIG ↗",
      "pillar.1.title": "Replays 3D 30 Hz",
      "pillar.1.sub": "Combat façon Tacview & tours MoTeC",
      "pillar.2.title": "OBS Auto-Sync & Craie",
      "pillar.2.sub": "Vidéo POV synchro & Télestrateur",
      "pillar.3.title": "SoloHud V3 optionnel",
      "pillar.3.sub": "Avionique passive & Diagnostic Perf",
      "pillar.4.title": "100 % Local · Sans compte",
      "pillar.4.sub": "Gratuit, hors-ligne et auditable",
      "modes.aria": "Modes du viewer Apsil Replay",
      "mode.tab.dogfight": "[ Dogfight 6DOF ]",
      "mode.tab.fps": "[ Star Marine 2.5D ]",
      "mode.tab.race": "[ Racing 3D ]",
      "mode.tab.interior": "[ Corvette 3 Ponts ]",
      "chip.dogfight": "DOGFIGHT 6DOF",
      "chip.fps": "STAR MARINE 2.5D",
      "chip.race": "RACING 3D",
      "chip.interior": "CORVETTE 3 PONTS",
      "mode.dogfight.svgAria": "Schéma tactique Dogfight",
      "mode.dogfight.hud1": "OFF-BORE",
      "mode.dogfight.k1": "Vitesse rel.",
      "mode.dogfight.k2": "Facteur G",
      "mode.dogfight.k3": "Distance CPA",
      "mode.dogfight.caption": "Merge 6DOF découplé (TVI ≠ Nez), reversal 8.6 G, double hélice 3D et fenêtre [A–B].",
      "mode.fps.caption": "Breach multi-niveaux 2.5D (solid/window/railing), Toggle Solo ↔ Escouade 3 POV et annotations V2.",
      "mode.race.caption": "Circuit 3D incliné tracks_3d, Ghost Best Lap translucide, détection CUT×1 et delta Δt MoTeC.",
      "mode.interior.caption": "Coque corvette MIT v3 translucide, 3 ponts empilés, Deck Slicer interactif et pression baie.",
      "sc.compliance": "SYNTHÉTIQUE · 0 DONNÉE DE JEU",
      "sc.aria.exp": "Niveau d'analyse",
      "sc.aria.deck": "Sélecteur de ponts",
      "sc.aria.cam": "Contrôles caméra 3D",
      "sc.aria.zoomIn": "Zoom avant",
      "sc.aria.zoomOut": "Zoom arrière",
      "sc.aria.camReset": "Réinitialiser la caméra",
      "sc.aria.playPause": "Lecture / Pause",
      "sc.aria.scrub": "Position sur la timeline",
      "sc.aria.hudCtx": "Contexte SoloHud",
      "sc.aria.armor": "Profil armure G-TOL",
      "sc.exp.watch": "Lecture",
      "sc.exp.debrief": "Débrief",
      "sc.exp.lab": "Labo",
      "sc.deck.all": "Tous",
      "sc.fps.solo": "Solo",
      "sc.tool.video": "Split Vidéo",
      "sc.tool.chalk": "Craie",
      "sc.tool.clear": "Effacer",
      "sc.hint": "Glisser : orbite 3D · Craie V1",
      "sc.lab.title": "Banc télémétrique synchronisé",
      "sc.env.eyebrow": "EN VOL · SURCOUCHE PASSIVE · OPT-IN",
      "sc.env.heading": "Cockpit avionique passif & Diagnostic Perf lisible",
      "sc.env.lead": "SoloHud V3 affiche vos repères critiques et alertes audio locales en mode passif (désactivé par défaut, zéro injection). Le Diagnostic Perf local synthétise r_DisplayInfo en temps réel : FPS, goulet GPU/CPU, VRAM, santé serveur et alertes 30K.",
      "sc.env.lblCtx": "Contexte",
      "sc.env.lblDiag": "Diagnostic",
      "sc.env.lblArmor": "Armure G-TOL",
      "sc.env.diagGroupAria": "Mode diagnostic local",
      "sc.env.diagRaw": "r_DisplayInfo=3 (brut)",
      "sc.env.diagCompact": "Bandeau Compact",
      "sc.env.diagFull": "Diagnostic Perf",
      "sc.env.ctxCombat": "Combat 6DOF",
      "sc.env.ctxFps": "FPS / PU",
      "sc.env.ctxRacing": "Racing",
      "sc.env.unlock": "Déverrouiller HUD",
      "sc.flow.eyebrow": "PRÊT EN 2 MINUTES · ZÉRO FRICTION",
      "sc.flow.heading": "De l'Agent au Débrief en un seul glisser-déposer",
      "sc.flow.cfgBtn": "Activer USER.cfg (1-clic)",
      "sc.flow.cfgHint": "Sauvegarde automatique de USER.cfg avant activation de r_DisplayInfo=3 (réversible en 1 clic).",
      "sc.flow.s1Title": "Dogfight 6DOF · 30 Hz",
      "sc.flow.s1Badge": "Vidéo sync",
      "sc.flow.s2Title": "Star Marine 2.5D · 30 Hz",
      "sc.flow.s2Badge": "OCR seul",
      "sc.flow.openBtn": "Ouvrir →",
      "sc.flow.dropTitle": "Glissez une session ici",
      "sc.flow.dropHint": "Décodage 100 % navigateur (glisser-déposer ou clic sur « Ouvrir → »).",
      "sc.flow.jumpBtn": "Voir la scène dans le Hero",
      "trust.eyebrow": "ARCHITECTURE LECTURE SEULE · CODE AUDITABLE",
      "trust.heading": "Conçu pour ne jamais toucher au jeu (EAC & CIG Developer Terms)",
      "trust.moreLink": "Centre de confiance →",
      "trust.c1.title": "SDK gRPC officiel CIG",
      "trust.c1.desc": "Allowlist stricte en lecture seule (TelemetryStream & ListTriggerableActions). Zéro appel TriggerGameAction.",
      "trust.c2.title": "HUD & surcouche passive",
      "trust.c2.desc": "Capture Borderless uniquement pour les coordonnées 3D. Zéro lecture mémoire, zéro hook DLL, zéro entrée simulée. SoloHud off par défaut.",
      "trust.c3.title": "Fusion escouade (.share.apreplay)",
      "trust.c3.desc": "Traces OCR seules (0 octet gRPC, 0 identifiant) pour débriefs d'escouade fusionnés localement dans le navigateur.",
      "trust.c4.title": "Packs vaisseaux & cartes 3D",
      "trust.c4.desc": "Livré avec 5 archétypes MIT génériques. Pack fan-made optionnel et format ouvert documentés à part (zéro .p4k).",
      "trust.c4.link": "Voir les Data Packs →",
      "dl.heading": "Téléchargements locaux",
      "dl.subtitle": "Outils autonomes, légers et vérifiables.",
      "dl.noticeAria": "Information vie privée et vérification",
      "dl.noticeTitle": "100 % local par conception",
      "dl.noticeBody1": "Tous vos enregistrements",
      "dl.noticeBody2": "restent sur votre disque. Aucun compte, zéro injection DLL, zéro archive du jeu",
      "dl.agent.platform": "Windows x64 · .NET 10 LTS",
      "dl.agent.copyAria": "Copier l'empreinte SHA-256 Apsil Agent",
      "badge.zeroAdmin": "0 Admin",
      "dl.agent.desc": "Tourne en tâche de fond sans droits admin. Enregistre vos vols 30 Hz via le SDK gRPC officiel CIG (lecture seule) et l'OCR Mini-CRNN passif, avec SoloHud optionnel, alertes audio locales et exports d'escouade OCR seuls.",
      "dl.agent.btn": "Télécharger l'Agent (.zip)",
      "dl.agent.prereq1": "Requiert",
      "dl.agent.prereq2": "Archive bêta non signée : SmartScreen peut afficher un avertissement (Informations complémentaires → Exécuter quand même).",
      "dl.githubRelease": "Release GitHub",
      "dl.githubReleases": "Releases GitHub",
      "dl.replay.platform": "Web Viewer · file://",
      "dl.replay.desc": "Visualiseur 3D/2D autonome exécuté entièrement dans votre navigateur sans téléversement. 5 silhouettes génériques intégrées, lecture vidéo synchronisée, palette daltonien et support .apreplay v1..v6.",
      "dl.replay.nodep": "0 Dépendance",
      "dl.replay.btn": "Ouvrir replay.apsil.eu",
      "dl.replay.note": "Compatible Chrome, Edge & Firefox — fonctionne aussi hors-ligne depuis index.html (file://).",
      "action.copy": "Copier",
      "support.heading": "Modèle autofinancé & transparence",
      "support.badge": "100 % Autofinancé",
      "support.card1.title": "Fait par des pilotes, zéro monétisation",
      "support.card1.badge": "Autofinancé",
      "support.card1.p1": "Zéro publicité, zéro sponsor, zéro abonnement, zéro paywall et aucune collecte de dons. Apsil est financé sur fonds propres, gratuit et open-source (AGPL-3.0 pour l'Agent et le Web ; MIT pour les contrats et les 5 archétypes génériques).",
      "support.card1.p2": "Tout le code public est auditable sur GitHub. Rejoignez le Discord pour remonter un bug, partager un pack ou suivre la bêta.",
      "support.card1.link": "Consulter le Centre de confiance",
      "support.card2.title": "Identité éditoriale & contacts",
      "support.id.domain": "Domaine canonique :",
      "support.id.maintainer": "Mainteneur :",
      "support.id.maintainerVal": "skollatine — projet communautaire indépendant (AGPL-3.0 / MIT, France)",
      "support.id.contact": "Support, RGPD & incident 24 h :",
      "support.id.hosting": "Hébergement UE :",
      "support.id.hostingVal": "Hetzner Cloud (DE) · OVHcloud DNS & mail (FR)",
      "modal.title": "Vérification & Prérequis — Apsil Agent",
      "modal.close": "Fermer",
      "modal.desc": "Vérification rapide avant ouverture de la release GitHub.",
      "modal.li1.label": "100 % local par défaut (RGPD) :",
      "modal.li1.text": "vos journaux 30 Hz (.apreplay / .jsonl) restent sur votre PC. Contact : contact@apsil.eu (UE).",
      "modal.li2.label": "SDK gRPC CIG lecture seule & HUD passif :",
      "modal.li2.text": "zéro lecture mémoire, zéro injection DLL, zéro extraction d'archive .p4k.",
      "modal.li3.label": ".NET 10 Desktop Runtime & SmartScreen :",
      "modal.li3.text": "installez d'abord .NET 10 Desktop Runtime (x64). Sur bêta non signée : Informations complémentaires → Exécuter quand même.",
      "modal.shaLabel": "Empreinte SHA-256 :",
      "modal.vtLink": "VirusTotal ↗",
      "modal.vtAria": "Vérifier l'empreinte SHA-256 sur VirusTotal (nouvel onglet)",
      "modal.confirm": "Télécharger depuis GitHub",
      "modal.cancel": "Annuler",
      "footer.legal1": "Apsil est un outil communautaire indépendant, gratuit et open-source (AGPL-3.0 ; contrats et 5 archétypes MIT), ni affilié, ni approuvé, ni supporté par Roberts Space Industries (RSI) ou Cloud Imperium Games (CIG). Compatible Star Citizen 5.0+ (SDK ",
      "footer.legal2": "). Zéro archive .p4k extraite.",
      "footer.source": "Code source (AGPL-3.0 §13)",
      "footer.rightTitle": "AGPL-3.0 · Notice de conformité",
      "footer.legalSecondary": "100 % autofinancé, aucune collecte de dons active ni prévue, zéro pub, zéro paywall, zéro télémétrie envoyée par défaut. Contact : contact@apsil.eu.",
      "copy.fanmadeSha": "SHA-256 pack fan-made",
      "copy.psCmd": "Commande PowerShell",
      "copy.jsonSample": "Exemple JSON",
      "copy.psSha": "Commande PowerShell SHA-256",
      "copy.legalFr": "Mentions FR",
      "copy.legalEn": "Mentions EN",
      "toast.copied": " copié dans le presse-papiers.",
      "toast.copyManual": " prêt (sélection manuelle requise).",
      "toast.dlReady": "Ouverture de la release GitHub : ",
      "toast.dlPending": "Packaging signé en attente — ouverture de la page release GitHub : ",
      "toast.dlVerify": " (vérifiez le SHA-256 publié avec la release).",
      "cb.on": "Daltonien : ON",
      "cb.off": "Daltonien",
      "cb.onLegacy": "Daltonien : ON",
      "cb.offLegacy": "Daltonien",
      "pkg.agent.note": "Exécutable Windows .NET 10 LTS (x64, framework-dependent) sans droits administrateur. Aucune donnée ne quitte le PC par défaut.",
      "sec.hero.pill": "CSP connect-src 'none' · 0 Admin · 0 Hook · AGPL-3.0 / MIT",
      "sec.hero.title": "Sécurité, transparence & conformité vérifiable",
      "sec.hero.lead1": "Compatible avec Star Citizen 5.0+ (Telemetry SDK ",
      "sec.hero.lead2": ") par lecture passive locale. Aucun droit administrateur, aucune injection mémoire et isolation réseau stricte vérifiable dans le navigateur.",
      "sec.guarantees.aria": "Garanties architecturales",
      "sec.g1.title": "Lecture seule gRPC",
      "sec.g1.desc": "Écoute passive du flux local autorisé, zéro écriture et zéro injection mémoire.",
      "sec.g1.pill": "Capture passive · Non-intrusif",
      "sec.g2.title": "Chiffrement DPAPI local",
      "sec.g2.desc": "Secrets de session protégés par l'OS (CurrentUser), zéro transmission cloud.",
      "sec.g2.pill": "Zéro transmission · 100 % Local",
      "sec.g3.title": "Zéro asset .p4k",
      "sec.g3.desc": "Aucune extraction ni redistribution d'archives, modèles 3D ou logos RSI/CIG.",
      "sec.g3.pill": "CIG Terms · Sans extraction",
      "sec.g4.title": "Serveurs UE DE/FR",
      "sec.g4.desc": "Infrastructure conforme RGPD, hébergée exclusivement en Europe (DE/FR).",
      "sec.g4.pill": "RGPD · Souveraineté UE",
      "sec.matrix.title": "Modèle d'isolation et architecture de confiance",
      "sec.matrix.sub": "Distinction rigoureuse entre le profil public-local open-source et les modules temps réel soumis à accord RSI.",
      "sec.mLeft.title": "Profil public-local (Actif — AGPL-3.0 / MIT)",
      "sec.mLeft.badge": "Source ouverte · AGPL-3.0",
      "sec.mLeft.i1.t": "Capture locale sans privilèges",
      "sec.mLeft.i1.d": "droits utilisateur standard (.NET 10 LTS), écoute passive gRPC locale (allowlist lecture seule) et OCR local.",
      "sec.mLeft.i2.t": "Viewer autonome file://",
      "sec.mLeft.i2.d": "5 archétypes MIT intégrés, zéro script externe, zéro cookie, CSP connect-src 'none'. Pack fan-made hébergé séparément (/packs/, All Rights Reserved), opt-in de session uniquement.",
      "sec.mLeft.i3.t": "SoloHud, DisplayInfo Cloak, ObsSessionBridge & OcrShareExporter",
      "sec.mLeft.i3.d": "modules 100 % locaux et passifs : SoloHud, DisplayInfo Cloak (masquage passif de r_DisplayInfo brut) et alertes Audio sont désactivés par défaut (Enabled = false), zéro entrée jeu simulée ; ObsSessionBridge indexe localement les en-têtes vidéo OBS hors-ligne ; OcrShareExporter n'exporte que des positions OCR (0 octet gRPC, 0 identifiant).",
      "sec.mLeft.i4.t": "Licences transparentes",
      "sec.mLeft.i4.d": "apsil-agent (code et poids OCR Mini-CRNN) et apsil-web en AGPL-3.0 (DCO / inbound=outbound), apsil-contracts et 5 archétypes en MIT ; zéro police Microsoft redistribuée (Gate G7, fallback Windows.Media.Ocr).",
      "sec.mLeft.note": "Inclut l'horloge GET /time (cristian-v1, sans état, désactivée par défaut côté Agent) et le format ouvert .apreplay v1..v6.",
      "sec.mRight.title": "Modules temps réel (Soumis à accord RSI)",
      "sec.mRight.badge": "Accord RSI requis",
      "sec.mRight.i1.t": "Relais d'escouade temps réel",
      "sec.mRight.i1.d": "exclu des builds publics tant qu'aucune autorisation écrite RSI n'est publiée.",
      "sec.mRight.i2.t": "Envoi serveur de replays complets",
      "sec.mRight.i2.d": "inactif en profil public ; toutes les captures restent stockées sur votre PC.",
      "sec.mRight.i3.t": "Vue commandement multi-escouades",
      "sec.mRight.i3.d": "absente des builds publics, réservée à un éventuel déploiement encadré par accord éditeur.",
      "sec.mRight.i4.t": "Partage de debrief signé (DebriefShare)",
      "sec.mRight.i4.d": "exportateur et endpoint d'émission de certificats exclus de public-local ; vérificateur et schémas publics verrouillés (PINNED_ROOT_KEYS = []) jusqu'à accord écrit RSI.",
      "sec.mRight.note": "Zéro activation cachée : aucune transmission de télémétrie de jeu dans le profil public-local.",
      "sec.terms.title": "Conformité CIG Developer Terms (§1–§8)",
      "sec.terms.sub": "Auto-audit de conformité et transparence technique",
      "sec.terms.badge": "Audit intégré",
      "sec.terms.thArt": "Article",
      "sec.terms.thStatus": "Statut",
      "sec.terms.thImpl": "Exigence & implémentation vérifiable",
      "sec.status.ok": "Conforme",
      "sec.status.pending": "En attente",
      "sec.terms.r1": "AGPL-3.0 / MIT, 100 % gratuit et autofinancé, aucune collecte de dons active ni prévue, zéro pub, zéro sponsor, zéro paywall.",
      "sec.terms.r2": "Marque neutre Apsil (apsil.eu). Zéro extraction .p4k, zéro modèle 3D du jeu, zéro logo RSI/CIG.",
      "sec.terms.r3": "Lecture passive uniquement. Aucune injection DLL, aucun marqueur 3D style ESP, RPC d'écriture bloquées par liste blanche.",
      "sec.terms.art5t": "§5 (Transfert)",
      "sec.terms.r4": "Builds publics strictement locaux. Seul l'endpoint sans état GET /time (zéro donnée personnelle, opt-in) est actif.",
      "sec.terms.art5g": "§5 (RGPD 24 h)",
      "sec.terms.r5": "Notice RGPD pré-téléchargement, hébergement UE (DE/FR), DPAPI local, contact contact@apsil.eu et notification < 24 h.",
      "sec.terms.r6": "Usage légitime et non nuisible : zéro triche, zéro automatisation d'entrées, zéro TriggerGameAction, aucun contournement anti-cheat.",
      "sec.terms.r7": "Mention explicite de non-affiliation RSI/CIG, notices tierces et licences documentées (AGPL-3.0 §13, MIT, SIL OFL 1.1, ISC libsodium).",
      "sec.terms.r8": "Dépôts publics auditables sur github.com/apsil-eu, retrait rapide sur demande motivée de CIG/RSI et verrouillage strict des modules en attente d'accord écrit.",
      "sec.verify.title": "Vérification locale SHA-256 (PowerShell)",
      "sec.verify.sub": "Contrôlez l'empreinte publiée avant toute exécution de l'archive.",
      "sec.verify.meta": "Empreinte SHA-256",
      "sec.ps.c1": "# Vérifier l'intégrité d'Apsil Agent (Windows x64, .NET 10 LTS)",
      "sec.ps.c2": "# Vérifier l'intégrité du Data Pack fan-made optionnel (hors GitHub)",
      "sec.verify.foot": "Empreintes SHA-256 publiées avec chaque release · Zéro droit admin requis",
      "sec.infra.title": "Infrastructure souveraine UE (DE/FR)",
      "sec.infra.badge": "Hébergement UE",
      "sec.infra.thComp": "Brique",
      "sec.infra.thHost": "Fournisseur UE",
      "sec.infra.thRole": "Rôle",
      "sec.infra.r1c": "Caddy + API .NET 10 + PostgreSQL 17",
      "sec.infra.r1r": "Sites statiques (CSP stricte), TLS ACME, /time, auth Portail optionnel OAuth2/RFC 8628, DB isolée.",
      "sec.infra.r2c": "Domaine & DNS",
      "sec.infra.r2r": "Domaine apsil.eu, DNS UE (CAA, SPF, DKIM).",
      "sec.infra.r3c": "Support, RGPD & alertes",
      "sec.infra.r3r": "Boîte contact@apsil.eu hébergée en France (incidents < 24 h).",
      "sec.priv.title": "Minimisation & procédure d'incident (< 24 h)",
      "sec.priv.badge": "RGPD & §5",
      "sec.priv.l1t": "Jamais transmis :",
      "sec.priv.l1d": "passphrase gRPC locale, client_id, solde UEC, crime_stat, lignes OCR brutes.",
      "sec.priv.l2t": "En-têtes API :",
      "sec.priv.l3t": "Statistiques & journaux RGPD :",
      "sec.priv.l3d": "compteurs agrégés anonymes uniquement — zéro access log IP, zéro IP stockée en base ou en RAM (HMAC-SHA256 éphémère sur /64 IPv6 pour le rate-limiting, en-tête proxy transitoire uniquement ; logs applicatifs à Warning et IP/query filtrés côté Caddy).",
      "sec.gdpr.title": "Mentions RGPD Art. 13 — Portail optionnel",
      "sec.gdpr.badge": "Art. 13 RGPD",
      "sec.gdpr.c1t": "Responsable du traitement :",
      "sec.gdpr.c1d": "skollatine (projet communautaire indépendant, France) — contact@apsil.eu. Aucun compte requis pour Apsil Agent ou Apsil Replay.",
      "sec.gdpr.c2t": "Base légale & finalité :",
      "sec.gdpr.c2d": "exécution du service demandé (Art. 6.1.b : authentification et appairage RFC 8628) et intérêt légitime de sécurité (Art. 6.1.f : prévention des abus et audit sans IP).",
      "sec.gdpr.c3t": "Données & durées :",
      "sec.gdpr.c3d": "discord_id, nom affiché, appareils appairés et clés publiques WebAuthn conservés jusqu'à suppression (DELETE /me). Sessions web : 7 j ; refresh tokens : 30 j ; journal d'audit sans IP purgé automatiquement à 180 j ; sauvegardes PG chiffrées : 14 j VPS (30 j hors-site).",
      "sec.gdpr.c4t": "Transferts hors UE :",
      "sec.gdpr.c4d": "transfert ponctuel vers Discord Inc. (États-Unis) uniquement si vous choisissez la connexion OAuth2 du portail optionnel hébergé en UE (scope identify seul). Zéro transfert hors UE pour le site statique, le viewer local ou l'Agent public-local.",
      "sec.gdpr.c5t": "Droits & recours :",
      "sec.gdpr.c5d": "export JSON (POST /me/export) et suppression en cascade immédiate (DELETE /me) dans le portail ou via contact@apsil.eu. Droit de réclamation auprès de la CNIL (cnil.fr) ou de votre autorité de contrôle UE.",
      "sec.inc.s1t": "Signalement :",
      "sec.inc.s2t": "Confinement (< 2 h) :",
      "sec.inc.s2d": "révocation des jetons/appareils et rotation des clés.",
      "sec.inc.s3t": "Notification (< 24 h) :",
      "sec.inc.s3d": "rapport à RSI/CIG et information des utilisateurs (RGPD Art. 33/34).",
      "sec.legal.title": "Mentions légales canoniques (FR & EN)",
      "sec.legal.copyFr": "Copier FR",
      "sec.legal.copyEn": "Copy EN",
      "packs.listAria": "Packs disponibles",
      "packs.hero.pill": "MIT PUBLIC · OPT-IN ALL RIGHTS RESERVED · FORMAT OUVERT",
      "packs.hero.title": "Data Packs 3D/2.5D & format communautaire",
      "packs.hero.lead": "Apsil Replay démarre toujours avec 5 archétypes procéduraux MIT (zéro requête réseau, zéro cookie). Vous pouvez charger volontairement le pack fan-made séparé ou importer votre propre pack apsil_unified_pack/1.",
      "packs.pub.title": "Pack Public (MIT — Intégré)",
      "packs.pub.meta": "5 archétypes APSIL · 0 donnée CIG · Hors-ligne",
      "packs.pub.badge": "Intégré",
      "packs.pub.desc": "Livré directement dans Apsil Replay (default-pack.public.js) : 5 silhouettes procédurales originales (APS-11 Vector, APS-32 Parallax, APS-54 Meridian, APS-G6 Azimuth, APS-V1 Strider) au rendu Boîte Noire & Ambre, 9 zones matériaux GPU sans UV et enveloppes de classe synthétiques figées. Zéro nom de vaisseau ou constructeur CIG.",
      "packs.pub.li1": "Zéro requête réseau au démarrage (CSP connect-src 'none').",
      "packs.pub.li2": "Zéro cookie, zéro traceur, licence MIT pure.",
      "packs.pub.li3": "Sert aussi de repli immédiat après un clic sur « Purge ».",
      "packs.pub.btn": "Lancer avec le Pack MIT",
      "packs.fan.title": "Pack Apsil Fan-Made (Optionnel)",
      "packs.fan.meta": "All Rights Reserved · Hors AGPL-3.0 / hors MIT · Jamais auto-chargé",
      "packs.fan.badge": "Opt-in",
      "packs.wip.badge": "WIP · En cours",
      "packs.wip.aria": "Avancement du pack fan-made",
      "packs.wip.heading": "En cours (WIP) · Enrichissement continu",
      "packs.wip.shipsLabel": "Modèles 3D de vaisseaux",
      "packs.wip.familiesUnit": "familles",
      "packs.wip.crafted": "dédiés",
      "packs.wip.preview": "aperçus",
      "packs.wip.inherited": "variantes",
      "packs.wip.interiors": "Intérieurs 2.5D",
      "packs.wip.maps": "Cartes tactiques 2.5D",
      "packs.wip.tracks": "Circuits & Scènes 3D",
      "packs.wip.note": "Les vaisseaux non encore modélisés basculent automatiquement sur les archétypes procéduraux Tier 1 intégrés. De nouveaux modèles, intérieurs, cartes tactiques et circuits 3D sont ajoutés en continu.",
      "packs.fan.desc": "Modèles procéduraux fan-made originaux, intérieurs 2.5D, plans tactiques et circuits 3D relevés en solo avec fiches de base observées manuellement. Intégrité vérifiée hors-ligne par signature ES256 (WebCrypto) : badge « Officiel Apsil ✓ » ou « Pack communautaire ».",
      "packs.fan.legalNote": "Zéro archive .p4k, zéro scraping automatisé. Non affilié RSI/CIG : Star Citizen®, Squadron 42® et marques/noms associés appartiennent à Cloud Imperium Rights LLC / Ltd. (exclus du copyright). All Rights Reserved (hors AGPL-3.0 / hors MIT) sur les maillages, schémas et la compilation uniquement ; usage personnel gratuit limité à Apsil Replay ; retrait sur demande CIG.",
      "packs.fan.copyAria": "Copier l'empreinte SHA-256 fan-made",
      "packs.fan.licenseLink": "Lire LICENSE_FANMADE_PACK.txt (All Rights Reserved)",
      "packs.fan.btnGz": "Télécharger .json.gz (Load Pack / Glisser-déposer)",
      "packs.fan.btnJs": "Télécharger wrapper custom-pack/pack.js",
      "packs.install.title": "Auto-chargement local sans friction (custom-pack/pack.js)",
      "packs.install.sub": "Viewer hors-ligne file:// & instances auto-hébergées",
      "packs.install.h1": "3 étapes pour le viewer local",
      "packs.install.s1": "Téléchargez apsil-base-pack.js (servi avec Content-Disposition: attachment — renommez-le en pack.js si votre navigateur conserve le nom d'origine).",
      "packs.install.s2": "Placez-le dans packages/replay-core/custom-pack/pack.js (à côté de index.html). Pour .json.gz (Content-Type: application/gzip), conservez l'archive compressée sans la dézipper avant « Load Pack » ou le glisser-déposer.",
      "packs.install.s3": "Ouvrez index.html : le pack est chargé automatiquement, sans popup ni cookie.",
      "packs.install.h2": "Vérification SHA-256 (PowerShell)",
      "packs.format.title": "Format communautaire ouvert (apsil_unified_pack/1)",
      "packs.format.lead": "Tout groupe communautaire peut construire son propre pack JSON (compressé .json.gz ou non) — vaisseaux, intérieurs 2.5D, cartes tactiques 2.5D ou circuits Racing 3D — et l'importer en mode cumulatif par glisser-déposer, via « Load Pack », ou en le plaçant dans custom-pack/pack.js.",
      "packs.format.toggle": "Afficher le schéma développeur, les 9 zones matériaux GPU & l'exemple JSON",
      "packs.format.topTitle": "Clés racine du fichier JSON",
      "packs.format.kMeta": "schema: \"apsil_unified_pack/1\", pack_format: \"2.1\", profile, generated_utc.",
      "packs.format.kFps": "vitesses locomotion_mps (marche, sprint, accroupi) optionnelles.",
      "packs.format.kShips": "id, class_name, class_aliases[], name, size, flight, model { key, scale_x, scale_z }, interior { key }. Optionnel pour un pack add-on maps/tracks seul.",
      "packs.format.kModels": "verts[], tris[], mats[], zones[] (0..8). Zéro UV nécessaire (triplanaire GPU).",
      "packs.format.kInt": "decks[] : z_norm/z_m, wall_h, floors[], walls[] (solid/window/railing), obstacles[] (low_cover/high_cover/pillar/crate), portals[] (incl. stairs/ladder/ramp), stations[], callouts[].",
      "packs.format.kMaps": "cartes tactiques multi-étages (Star Marine / avant-postes / stations) en repère monde natif + règles match{} et objectives[].",
      "packs.format.kTracks": "circuits Racing 3D : centerline[], checkpoints[] (start/sector/gate/finish + radius_m), obstacles[] et mesh_3d optionnel sans UV.",
      "packs.format.zonesTitle": "9 zones de matériaux GPU (zones[])",
      "packs.format.thRole": "Rôle",
      "packs.format.thUse": "Rendu triplanaire",
      "packs.format.z0": "Coque principale + stencils",
      "packs.format.z1": "Verrière sombre Fresnel",
      "packs.format.z2": "Tuyère émissive (boost)",
      "packs.format.z3": "Plaques secondaires mates",
      "packs.format.z4": "Marquages IFF / livrée",
      "packs.format.z5": "Châssis & structures internes",
      "packs.format.z6": "Tourelles & montures",
      "packs.format.z7": "Soutes, rampes & hangars",
      "packs.format.z8": "Arêtes & renforts titane",
      "packs.format.sampleTitle": "Exemple minimal JSON & wrapper custom-pack/pack.js"
    },
    en: {
      "doc.title.landing": "Apsil " + WEB_TAG + " — 3D Dogfight & Racing Replays",
      "doc.title.security": "Apsil " + WEB_TAG + " — Security, Transparency & Compliance",
      "doc.title.packs": "Apsil " + WEB_TAG + " — Data Packs & Community Format",
      "nav.aria": "Main navigation",
      "nav.menuAria": "Open menu",
      "nav.replay": "Replay",
      "nav.downloads": "Downloads",
      "nav.packs": "Packs",
      "nav.security": "Security",
      "nav.securityFull": "Security & Transparency",
      "nav.portal": "Portal",
      "footer.portalOptional": "Portal (optional)",
      "nav.testers": "Testers",
      "nav.portalTitle": "Optional tester portal — no account needed for Agent or Replay",
      "nav.colorblind": "Colorblind",
      "nav.colorblindAria": "Enable Okabe-Ito colorblind mode",
      "nav.colorblindTitle": "Okabe-Ito colorblind palette",
      "nav.openReplay": "Open Replay",
      "hero.pill": "STAR CITIZEN 5.0+ · FREE · 100% LOCAL · NO ACCOUNT",
      "hero.pillarsAria": "Key features",
      "hero.title1": "3D Dogfight & Racing",
      "hero.titleHighlight1": "Replays.",
      "hero.title2": "Debrief every flight,",
      "hero.titleHighlight2": "fly sharper.",
      "hero.lead": "Tacview-style 3D dogfight and MoTeC-inspired racing replays for Star Citizen 5.0+. Pair 30 Hz telemetry with OBS Auto-Sync video split, Telestrator chalk annotations, and an optional passive SoloHud avionics overlay — free, 100% local, and no account required.",
      "hero.ctaAgent": "Download Apsil Agent",
      "hero.ctaViewer": "Launch Viewer",
      "hero.footnotePrefix": "Free & 100% local",
      "hero.trustLink": "Security & Trust Center →",
      "hero.sdkLink": "CIG SDK ↗",
      "pillar.1.title": "30 Hz 3D Replays",
      "pillar.1.sub": "Tacview-style combat & MoTeC laps",
      "pillar.2.title": "OBS Auto-Sync & Chalk",
      "pillar.2.sub": "Synced POV video & Telestrator",
      "pillar.3.title": "Optional SoloHud V3",
      "pillar.3.sub": "Passive avionics & Perf Diagnostic",
      "pillar.4.title": "100% Local · No Account",
      "pillar.4.sub": "Free, offline-ready, auditable",
      "modes.aria": "Apsil Replay viewer modes",
      "mode.tab.dogfight": "[ Dogfight 6DOF ]",
      "mode.tab.fps": "[ Star Marine 2.5D ]",
      "mode.tab.race": "[ Racing 3D ]",
      "mode.tab.interior": "[ Corvette 3 Decks ]",
      "chip.dogfight": "DOGFIGHT 6DOF",
      "chip.fps": "STAR MARINE 2.5D",
      "chip.race": "RACING 3D",
      "chip.interior": "CORVETTE 3 DECKS",
      "mode.dogfight.svgAria": "Dogfight tactical diagram",
      "mode.dogfight.hud1": "OFF-BORE",
      "mode.dogfight.k1": "Rel. speed",
      "mode.dogfight.k2": "G-Load",
      "mode.dogfight.k3": "CPA distance",
      "mode.dogfight.caption": "Decoupled 6DOF merge (TVI ≠ Nose), 8.6 G reversal, 3D corkscrew helix and [A–B] window.",
      "mode.fps.caption": "Multi-level 2.5D breach (solid/window/railing), Solo ↔ 3-POV Squad toggle and V2 annotations.",
      "mode.race.caption": "Inclined 3D racing track, translucent Ghost Best Lap, CUT×1 detection and MoTeC Δt delta.",
      "mode.interior.caption": "Translucent MIT v3 corvette hull, 3 stacked decks, interactive Deck Slicer and bay pressure.",
      "sc.compliance": "SYNTHETIC DEMO · 0 GAME BYTES",
      "sc.aria.exp": "Analysis level",
      "sc.aria.deck": "Deck Slicer",
      "sc.aria.cam": "3D camera controls",
      "sc.aria.zoomIn": "Zoom in",
      "sc.aria.zoomOut": "Zoom out",
      "sc.aria.camReset": "Reset camera",
      "sc.aria.playPause": "Play / Pause",
      "sc.aria.scrub": "Timeline position",
      "sc.aria.hudCtx": "SoloHud context",
      "sc.aria.armor": "G-TOL armor profile",
      "sc.exp.watch": "Watch",
      "sc.exp.debrief": "Debrief",
      "sc.exp.lab": "Lab",
      "sc.deck.all": "All",
      "sc.fps.solo": "Solo",
      "sc.tool.video": "Video Split",
      "sc.tool.chalk": "Chalk",
      "sc.tool.clear": "Clear",
      "sc.hint": "Drag: 3D orbit · Chalk V1",
      "sc.lab.title": "Synchronized telemetry bench",
      "sc.env.eyebrow": "IN-FLIGHT · PASSIVE OVERLAY · OPT-IN",
      "sc.env.heading": "Passive avionics cockpit & readable Perf Diagnostics",
      "sc.env.lead": "SoloHud V3 displays critical cues and optional local audio alerts passively (off by default, zero injection). Local Perf Diagnostic condenses r_DisplayInfo into live FPS, GPU/CPU bottleneck, VRAM, server health and 30K alerts.",
      "sc.env.lblCtx": "Context",
      "sc.env.lblDiag": "Diagnostic",
      "sc.env.lblArmor": "G-TOL Armor",
      "sc.env.diagGroupAria": "Local diagnostic mode",
      "sc.env.diagRaw": "r_DisplayInfo=3 (raw)",
      "sc.env.diagCompact": "Compact Strip",
      "sc.env.diagFull": "Perf Diagnostic",
      "sc.env.ctxCombat": "6DOF Combat",
      "sc.env.ctxFps": "FPS / PU",
      "sc.env.ctxRacing": "Racing",
      "sc.env.unlock": "Unlock HUD",
      "sc.flow.eyebrow": "READY IN 2 MINUTES · ZERO FRICTION",
      "sc.flow.heading": "From Agent to Debrief in a single drop",
      "sc.flow.cfgBtn": "Enable USER.cfg (1-click)",
      "sc.flow.cfgHint": "Automatic USER.cfg backup before enabling r_DisplayInfo=3 (fully reversible in 1 click).",
      "sc.flow.s1Title": "Dogfight 6DOF · 30 Hz",
      "sc.flow.s1Badge": "Synced video",
      "sc.flow.s2Title": "Star Marine 2.5D · 30 Hz",
      "sc.flow.s2Badge": "OCR only",
      "sc.flow.openBtn": "Open →",
      "sc.flow.dropTitle": "Drop a session here",
      "sc.flow.dropHint": "100% browser-side decoding (drag & drop or click Open →).",
      "sc.flow.jumpBtn": "View scene in Hero",
      "trust.eyebrow": "READ-ONLY ARCHITECTURE · AUDITABLE SOURCE",
      "trust.heading": "Built to never touch the game (EAC & CIG Developer Terms)",
      "trust.moreLink": "Trust Center →",
      "trust.c1.title": "Official CIG gRPC SDK",
      "trust.c1.desc": "Strict read-only allowlist (TelemetryStream & ListTriggerableActions). Zero TriggerGameAction calls.",
      "trust.c2.title": "Passive HUD & Overlay",
      "trust.c2.desc": "Borderless capture solely for 3D coordinates. Zero memory reading, zero DLL hook, zero simulated input. SoloHud off by default.",
      "trust.c3.title": "Squad Merge (.share.apreplay)",
      "trust.c3.desc": "OCR-only tracks (0 gRPC bytes, 0 identifiers) for manual squad debriefs merged locally in your browser.",
      "trust.c4.title": "3D Ships & Maps Packs",
      "trust.c4.desc": "Ships with 5 generic MIT archetypes. Optional fan-made pack and custom format documented separately (zero .p4k).",
      "trust.c4.link": "Explore Data Packs →",
      "dl.heading": "Local downloads",
      "dl.subtitle": "Standalone, lightweight and verifiable tools.",
      "dl.noticeAria": "Privacy & verification notice",
      "dl.noticeTitle": "Local-first by design",
      "dl.noticeBody1": "All recordings",
      "dl.noticeBody2": "stay on your disk. No account, no DLL injection, no game archive",
      "dl.agent.platform": "Windows x64 · .NET 10 LTS",
      "dl.agent.copyAria": "Copy Apsil Agent SHA-256 checksum",
      "badge.zeroAdmin": "0 Admin",
      "dl.agent.desc": "Runs in the background without admin rights. Records 30 Hz flight logs via the read-only CIG gRPC SDK and passive OCR Mini-CRNN, with optional SoloHud, local audio alerts and OCR-only squad exports.",
      "dl.agent.btn": "Download Agent (.zip)",
      "dl.agent.prereq1": "Requires",
      "dl.agent.prereq2": "Unsigned beta zip: SmartScreen may show a warning (More info → Run anyway).",
      "dl.githubRelease": "GitHub Release",
      "dl.githubReleases": "GitHub Releases",
      "dl.replay.platform": "Web Viewer · file://",
      "dl.replay.desc": "Standalone 3D/2D viewer running entirely inside your browser with zero uploads. Includes 5 generic ship silhouettes, synced video playback, colorblind palette and .apreplay v1..v6 support.",
      "dl.replay.nodep": "0 Dependencies",
      "dl.replay.btn": "Open replay.apsil.eu",
      "dl.replay.note": "Works on Chrome, Edge & Firefox — also runs offline directly from index.html (file://).",
      "action.copy": "Copy",
      "support.heading": "Self-funded model & transparency",
      "support.badge": "100% Self-funded",
      "support.card1.title": "Built by pilots, zero monetization",
      "support.card1.badge": "Self-funded",
      "support.card1.p1": "No ads, no sponsors, no subscriptions, no paywalls and no donations collected. Apsil is independently funded, free and open-source (AGPL-3.0 for Agent and Web; MIT for contracts and the 5 generic archetypes).",
      "support.card1.p2": "Everything is auditable in public on GitHub. Join the Discord to report bugs, share custom packs or follow beta releases.",
      "support.card1.link": "Open Trust Center",
      "support.card2.title": "Editorial identity & contact",
      "support.id.domain": "Canonical domain:",
      "support.id.maintainer": "Maintainer:",
      "support.id.maintainerVal": "skollatine — independent community project (AGPL-3.0 / MIT, France)",
      "support.id.contact": "Support, GDPR & 24h incident:",
      "support.id.hosting": "EU hosting:",
      "support.id.hostingVal": "Hetzner Cloud (DE) · OVHcloud DNS & mail (FR)",
      "modal.title": "Verification & Prerequisites — Apsil Agent",
      "modal.close": "Close",
      "modal.desc": "Quick check before opening the GitHub release package.",
      "modal.li1.label": "100% local by default (GDPR):",
      "modal.li1.text": "your 30 Hz logs (.apreplay / .jsonl) stay on your PC. Contact: contact@apsil.eu (EU).",
      "modal.li2.label": "Read-only CIG gRPC SDK & passive HUD:",
      "modal.li2.text": "zero memory reading, zero DLL injection, zero .p4k game archive extraction.",
      "modal.li3.label": ".NET 10 Desktop Runtime & SmartScreen:",
      "modal.li3.text": "install .NET 10 Desktop Runtime (x64) first. On unsigned beta zips, click More info → Run anyway.",
      "modal.shaLabel": "SHA-256 checksum:",
      "modal.vtLink": "VirusTotal ↗",
      "modal.vtAria": "Check SHA-256 hash on VirusTotal (new tab)",
      "modal.confirm": "Download from GitHub",
      "modal.cancel": "Cancel",
      "footer.legal1": "Apsil is an independent, free and open-source (AGPL-3.0; contracts and 5 archetypes MIT) community tool, neither affiliated with, endorsed by, nor supported by Roberts Space Industries (RSI) or Cloud Imperium Games (CIG). Compatible with Star Citizen 5.0+ (SDK ",
      "footer.legal2": "). Zero .p4k assets extracted.",
      "footer.source": "Source code (AGPL-3.0 §13)",
      "footer.rightTitle": "AGPL-3.0 · Compliance Notice",
      "footer.legalSecondary": "100% self-funded, no active or planned donation collection, zero ads, zero paywalls, zero telemetry sent by default. Contact: contact@apsil.eu.",
      "copy.fanmadeSha": "Fan-made SHA-256",
      "copy.psCmd": "PowerShell command",
      "copy.jsonSample": "JSON example",
      "copy.psSha": "PowerShell SHA-256",
      "copy.legalFr": "French notice",
      "copy.legalEn": "English notice",
      "toast.copied": " copied to clipboard.",
      "toast.copyManual": " ready (manual selection required).",
      "toast.dlReady": "Opening GitHub release: ",
      "toast.dlPending": "Signed packaging pending — opening GitHub release page: ",
      "toast.dlVerify": " (verify the SHA-256 published with the release).",
      "cb.on": "Colorblind: ON",
      "cb.off": "Colorblind",
      "cb.onLegacy": "Colorblind: ON",
      "cb.offLegacy": "Colorblind",
      "pkg.agent.note": "Windows .NET 10 LTS (x64, framework-dependent) executable requiring no admin rights. No data leaves your PC by default.",
      "sec.hero.pill": "CSP connect-src 'none' · 0 Admin · 0 Hook · AGPL-3.0 / MIT",
      "sec.hero.title": "Security, transparency & verifiable compliance",
      "sec.hero.lead1": "Compatible with Star Citizen 5.0+ (Telemetry SDK ",
      "sec.hero.lead2": ") through passive local reading. Zero admin rights, zero memory injection, and strict network isolation verifiable in your browser.",
      "sec.guarantees.aria": "Architectural guarantees",
      "sec.g1.title": "Read-only gRPC",
      "sec.g1.desc": "Passive reading of the permitted local stream, zero writes, zero memory injection.",
      "sec.g1.pill": "Passive capture · Non-intrusive",
      "sec.g2.title": "Local DPAPI encryption",
      "sec.g2.desc": "Session secrets protected at OS level (CurrentUser), zero cloud transmission.",
      "sec.g2.pill": "Zero transmission · 100% Local",
      "sec.g3.title": "Zero .p4k assets",
      "sec.g3.desc": "No extraction or redistribution of RSI/CIG game archives, 3D models or logos.",
      "sec.g3.pill": "CIG Terms · No extraction",
      "sec.g4.title": "EU servers DE/FR",
      "sec.g4.desc": "GDPR-compliant infrastructure hosted exclusively in Europe (DE/FR).",
      "sec.g4.pill": "GDPR · EU sovereignty",
      "sec.matrix.title": "Isolation model and trust architecture",
      "sec.matrix.sub": "Clear boundary between the open-source public-local profile and real-time modules pending RSI approval.",
      "sec.mLeft.title": "Public-local profile (Active — AGPL-3.0 / MIT)",
      "sec.mLeft.badge": "Open source · AGPL-3.0",
      "sec.mLeft.i1.t": "Unprivileged local capture",
      "sec.mLeft.i1.d": "standard user rights (.NET 10 LTS), passive local gRPC reading (read-only allowlist) and local OCR.",
      "sec.mLeft.i2.t": "Standalone file:// viewer",
      "sec.mLeft.i2.d": "5 built-in MIT archetypes, zero external scripts, zero cookies, strict CSP connect-src 'none'. Separate opt-in fan-made pack (/packs/, All Rights Reserved), session-only.",
      "sec.mLeft.i3.t": "SoloHud, DisplayInfo Cloak, ObsSessionBridge & OcrShareExporter",
      "sec.mLeft.i3.d": "100% local passive modules: SoloHud, DisplayInfo Cloak (passive overlay masking raw r_DisplayInfo) and Audio alerts are disabled by default (Enabled = false) with zero simulated input; ObsSessionBridge indexes local OBS video headers offline; OcrShareExporter writes OCR positions only (0 gRPC bytes, 0 identifiers).",
      "sec.mLeft.i4.t": "Transparent licensing",
      "sec.mLeft.i4.d": "apsil-agent (code and Mini-CRNN OCR weights) and apsil-web under AGPL-3.0 (DCO / inbound=outbound), apsil-contracts and 5 archetypes under MIT; zero Microsoft fonts redistributed (Gate G7, Windows.Media.Ocr fallback).",
      "sec.mLeft.note": "Includes stateless GET /time clock (cristian-v1, disabled by default on Agent) and open .apreplay v1..v6 format.",
      "sec.mRight.title": "Real-time modules (Pending RSI approval)",
      "sec.mRight.badge": "RSI approval required",
      "sec.mRight.i1.t": "Real-time squad relay",
      "sec.mRight.i1.d": "excluded from public builds until written RSI authorization is published.",
      "sec.mRight.i2.t": "Server upload of full replays",
      "sec.mRight.i2.d": "inactive in public profile; all captures stay stored locally on your PC.",
      "sec.mRight.i3.t": "Multi-squad command view",
      "sec.mRight.i3.d": "absent from public builds, reserved for a future publisher-approved deployment.",
      "sec.mRight.i4.t": "Signed debrief sharing (DebriefShare)",
      "sec.mRight.i4.d": "exporter and the certificate-issuance endpoint excluded from public-local; public verifier and schemas locked (PINNED_ROOT_KEYS = []) until written RSI approval.",
      "sec.mRight.note": "Zero hidden activation: no game telemetry leaves your PC under the public-local profile.",
      "sec.terms.title": "CIG Developer Terms compliance (§1–§8)",
      "sec.terms.sub": "Self-audit of compliance and technical transparency",
      "sec.terms.badge": "Built-in audit",
      "sec.terms.thArt": "Section",
      "sec.terms.thStatus": "Status",
      "sec.terms.thImpl": "Requirement & verifiable implementation",
      "sec.status.ok": "Compliant",
      "sec.status.pending": "Pending",
      "sec.terms.r1": "AGPL-3.0 / MIT, 100% free and self-funded, no active or planned donation collection, zero ads, zero sponsors, zero paywalls.",
      "sec.terms.r2": "Neutral brand Apsil (apsil.eu). Zero .p4k extraction, zero game 3D models, zero RSI/CIG logos.",
      "sec.terms.r3": "Passive read-only. No DLL injection, no ESP-style 3D markers, write RPCs blocked by strict allowlist.",
      "sec.terms.art5t": "§5 (Transfer)",
      "sec.terms.r4": "Public builds are strictly local. Only the stateless GET /time endpoint (zero personal data, opt-in) is active.",
      "sec.terms.art5g": "§5 (GDPR 24h)",
      "sec.terms.r5": "Pre-download GDPR notice, EU hosting (DE/FR), local DPAPI, contact@apsil.eu and < 24h incident notification.",
      "sec.terms.r6": "Legitimate non-harmful use: zero cheating, zero input automation, zero TriggerGameAction, no anti-cheat bypass.",
      "sec.terms.r7": "Explicit non-affiliation notice, documented third-party licenses and notices (AGPL-3.0 §13, MIT, SIL OFL 1.1, ISC libsodium).",
      "sec.terms.r8": "Auditable public repositories on github.com/apsil-eu, prompt removal upon reasoned CIG/RSI request, and hard lock on modules pending written approval.",
      "sec.verify.title": "Local SHA-256 verification (PowerShell)",
      "sec.verify.sub": "Check the published checksum before running any downloaded archive.",
      "sec.verify.meta": "SHA-256 Checksum",
      "sec.ps.c1": "# Verify integrity of Apsil Agent (Windows x64, .NET 10 LTS)",
      "sec.ps.c2": "# Verify integrity of the optional fan-made Data Pack (off GitHub)",
      "sec.verify.foot": "SHA-256 checksums published with each release · Zero admin rights required",
      "sec.infra.title": "Sovereign EU infrastructure (DE/FR)",
      "sec.infra.badge": "EU Hosting",
      "sec.infra.thComp": "Component",
      "sec.infra.thHost": "EU Provider",
      "sec.infra.thRole": "Role",
      "sec.infra.r1c": "Caddy + .NET 10 API + PostgreSQL 17",
      "sec.infra.r1r": "Static sites (strict CSP), ACME TLS, /time, optional Portal OAuth2/RFC 8628 auth, isolated DB.",
      "sec.infra.r2c": "Domain & DNS",
      "sec.infra.r2r": "Domain apsil.eu, EU DNS zone (CAA, SPF, DKIM).",
      "sec.infra.r3c": "Support, GDPR & alerts",
      "sec.infra.r3r": "Mailbox contact@apsil.eu hosted in France (< 24h incidents).",
      "sec.priv.title": "Minimization & incident procedure (< 24h)",
      "sec.priv.badge": "GDPR & §5",
      "sec.priv.l1t": "Never transmitted:",
      "sec.priv.l1d": "local gRPC passphrase, client_id, UEC balance, crime_stat, raw OCR lines.",
      "sec.priv.l2t": "API headers:",
      "sec.priv.l3t": "GDPR metrics & logs:",
      "sec.priv.l3d": "anonymous aggregate counters only — zero IP access logs, zero IPs stored in database or RAM (ephemeral HMAC-SHA256 over /64 IPv6 for rate limiting, transient proxy routing header only; app logs capped at Warning and IPs/queries filtered in Caddy).",
      "sec.gdpr.title": "GDPR Art. 13 Notice — Optional Portal",
      "sec.gdpr.badge": "GDPR Art. 13",
      "sec.gdpr.c1t": "Data controller:",
      "sec.gdpr.c1d": "skollatine (independent community project, France) — contact@apsil.eu. No account required for Apsil Agent or Apsil Replay.",
      "sec.gdpr.c2t": "Legal basis & purpose:",
      "sec.gdpr.c2d": "performance of the requested service (Art. 6(1)(b): authentication and RFC 8628 pairing) and legitimate security interest (Art. 6(1)(f): abuse prevention and IP-free audit logging).",
      "sec.gdpr.c3t": "Data & retention:",
      "sec.gdpr.c3d": "discord_id, display name, paired devices and WebAuthn public keys retained until deletion (DELETE /me). Web sessions: 7d; refresh tokens: 30d; IP-free audit log automatically purged at 180d; encrypted PG backups: 14d VPS (30d off-site).",
      "sec.gdpr.c4t": "Non-EU transfers:",
      "sec.gdpr.c4d": "one-time transfer to Discord Inc. (United States) only if you choose optional EU-hosted Portal OAuth2 sign-in (identify scope only). Zero non-EU transfer for the static site, local viewer or public-local Agent.",
      "sec.gdpr.c5t": "Rights & complaints:",
      "sec.gdpr.c5d": "JSON export (POST /me/export) and immediate cascading deletion (DELETE /me) in the portal or via contact@apsil.eu. Right to lodge a complaint with the CNIL (cnil.fr) or your EU supervisory authority.",
      "sec.inc.s1t": "Report:",
      "sec.inc.s2t": "Containment (< 2h):",
      "sec.inc.s2d": "revoke affected tokens/devices and rotate keys.",
      "sec.inc.s3t": "Notification (< 24h):",
      "sec.inc.s3d": "factual report to RSI/CIG and notice to users (GDPR Art. 33/34).",
      "sec.legal.title": "Canonical legal notices (FR & EN)",
      "sec.legal.copyFr": "Copy FR",
      "sec.legal.copyEn": "Copy EN",
      "packs.listAria": "Available packs",
      "packs.hero.pill": "PUBLIC MIT · OPT-IN ALL RIGHTS RESERVED · OPEN FORMAT",
      "packs.hero.title": "3D/2.5D Data Packs & community format",
      "packs.hero.lead": "Apsil Replay always boots with 5 MIT procedural archetypes (zero network requests, zero cookies). Optionally load the separate fan-made pack for your session, or import your own apsil_unified_pack/1 file.",
      "packs.pub.title": "Public Pack (MIT — Built-in)",
      "packs.pub.meta": "5 APSIL archetypes · 0 CIG data · Offline",
      "packs.pub.badge": "Built-in",
      "packs.pub.desc": "Embedded directly in Apsil Replay (default-pack.public.js): 5 original procedural silhouettes (APS-11 Vector, APS-32 Parallax, APS-54 Meridian, APS-G6 Azimuth, APS-V1 Strider) rendered in Black Box & Amber, 9 GPU material zones with zero UV bytes and frozen synthetic class envelopes. Zero CIG ship names or manufacturer codes.",
      "packs.pub.li1": "Zero network requests at startup (CSP connect-src 'none').",
      "packs.pub.li2": "Zero cookies, zero trackers, pure MIT license.",
      "packs.pub.li3": "Also acts as instant fallback after clicking Purge.",
      "packs.pub.btn": "Launch with MIT Pack",
      "packs.fan.title": "Apsil Fan-Made Pack (Optional)",
      "packs.fan.meta": "All Rights Reserved · Outside AGPL-3.0 / MIT · Never auto-loaded",
      "packs.fan.badge": "Opt-in",
      "packs.wip.badge": "WIP · Ongoing",
      "packs.wip.aria": "Fan-made pack progress",
      "packs.wip.heading": "Work in Progress · Continuously Growing",
      "packs.wip.shipsLabel": "3D Ship Models",
      "packs.wip.familiesUnit": "families",
      "packs.wip.crafted": "crafted",
      "packs.wip.preview": "preview",
      "packs.wip.inherited": "variants",
      "packs.wip.interiors": "2.5D Interiors",
      "packs.wip.maps": "2.5D Tactical Maps",
      "packs.wip.tracks": "3D Racing Tracks & Scenes",
      "packs.wip.note": "Unmodeled ships automatically fall back to the built-in Tier 1 procedural archetypes. New ship models, interiors, tactical maps and 3D racing tracks are added continuously.",
      "packs.fan.desc": "Original fan-made procedural ship models, 2.5D interiors, solo-surveyed tactical maps and 3D racing tracks with manually observed baseline specs. Offline ES256 integrity verification via WebCrypto shows the Official Apsil ✓ or Community Pack badge.",
      "packs.fan.legalNote": "Zero .p4k archives, zero automated scraping. Not affiliated with RSI/CIG: Star Citizen®, Squadron 42® and related marks/names belong to Cloud Imperium Rights LLC / Ltd. (excluded from copyright). All Rights Reserved (outside AGPL-3.0 / MIT) applies to original meshes, schematics and compilation only; free personal use limited to Apsil Replay; prompt removal on CIG request.",
      "packs.fan.copyAria": "Copy fan-made pack SHA-256 checksum",
      "packs.fan.licenseLink": "Read LICENSE_FANMADE_PACK.txt (All Rights Reserved)",
      "packs.fan.btnGz": "Download .json.gz (Load Pack / Drag & Drop)",
      "packs.fan.btnJs": "Download custom-pack/pack.js wrapper",
      "packs.install.title": "Frictionless local auto-load (custom-pack/pack.js)",
      "packs.install.sub": "Offline file:// viewer & self-hosted instances",
      "packs.install.h1": "3 steps for the local viewer",
      "packs.install.s1": "Download apsil-base-pack.js (served with Content-Disposition: attachment — rename it to pack.js if your browser keeps the original filename).",
      "packs.install.s2": "Place it at packages/replay-core/custom-pack/pack.js (next to index.html). For .json.gz (Content-Type: application/gzip), keep the compressed archive intact without extracting before Load Pack or drag-and-drop.",
      "packs.install.s3": "Open index.html: the pack auto-loads with zero popup and zero cookies.",
      "packs.install.h2": "SHA-256 verification (PowerShell)",
      "packs.format.title": "Open community format (apsil_unified_pack/1)",
      "packs.format.lead": "Any community group can build its own JSON pack (plain or .json.gz) — ships, 2.5D interiors, 2.5D tactical maps, or 3D racing tracks — and import it cumulatively via drag-and-drop, Load Pack, or by placing a wrapper in custom-pack/pack.js.",
      "packs.format.toggle": "Show developer schema, 9 GPU material zones & minimal JSON example",
      "packs.format.topTitle": "Root JSON keys",
      "packs.format.kMeta": "schema: \"apsil_unified_pack/1\", pack_format: \"2.1\", profile, generated_utc.",
      "packs.format.kFps": "optional locomotion_mps speeds (walk, sprint, crouch).",
      "packs.format.kShips": "id, class_name, class_aliases[], name, size, flight, model { key, scale_x, scale_z }, interior { key }. Optional for map/track-only add-on packs.",
      "packs.format.kModels": "verts[], tris[], mats[], zones[] (0..8). Zero UV bytes required (GPU triplanar).",
      "packs.format.kInt": "decks[]: z_norm/z_m, wall_h, floors[], walls[] (solid/window/railing), obstacles[] (low_cover/high_cover/pillar/crate), portals[] (incl. stairs/ladder/ramp), stations[], callouts[].",
      "packs.format.kMaps": "multi-level 2.5D tactical maps (Star Marine / outposts / stations) in native world coordinates + match{} rules and objectives[].",
      "packs.format.kTracks": "3D racing tracks: centerline[], checkpoints[] (start/sector/gate/finish + radius_m), obstacles[] and optional 0-UV mesh_3d.",
      "packs.format.zonesTitle": "9 GPU material zones (zones[])",
      "packs.format.thRole": "Role",
      "packs.format.thUse": "Triplanar shading",
      "packs.format.z0": "Primary hull + stencils",
      "packs.format.z1": "Dark Fresnel canopy",
      "packs.format.z2": "Emissive engine nozzle (boost)",
      "packs.format.z3": "Matte secondary panels",
      "packs.format.z4": "IFF / livery accent strips",
      "packs.format.z5": "Gunmetal frame & structure",
      "packs.format.z6": "Turrets & weapon mounts",
      "packs.format.z7": "Bays, ramps & hangars",
      "packs.format.z8": "Titanium edges & trims",
      "packs.format.sampleTitle": "Minimal JSON & custom-pack/pack.js wrapper example"
    }
  };

  function tr(key) {
    var dict = I18N[currentLang] || I18N.fr;
    return dict[key] || I18N.fr[key] || key;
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
    var labelEl = btn.querySelector(".site-cb-btn__label");
    if (labelEl) {
      labelEl.textContent = isCb ? tr("cb.on") : tr("cb.off");
    } else {
      btn.textContent = isCb ? tr("cb.onLegacy") : tr("cb.offLegacy");
    }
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
      try {
        window.dispatchEvent(new CustomEvent("apsil:themechange", { detail: { theme: isCb ? "colorblind" : "default" } }));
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

  function applyLanguage(lang) {
    currentLang = (lang === "en") ? "en" : "fr";
    document.documentElement.lang = currentLang;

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

    if (document.getElementById("preview-mode-caption")) {
      document.title = tr("doc.title.landing");
      document.getElementById("preview-mode-caption").textContent = tr("mode." + currentMode + ".caption");
      var chipEl = document.getElementById("preview-mode-chip");
      if (chipEl) chipEl.textContent = tr("chip." + currentMode);
    } else if (document.body.getAttribute("data-page") === "security") {
      document.title = tr("doc.title.security");
    } else if (document.body.getAttribute("data-page") === "packs") {
      document.title = tr("doc.title.packs");
    }

    updateColorblindLabel();

    try {
      window.localStorage.setItem(LANG_KEY, currentLang);
    } catch (_e) { /* ignore */ }
    try {
      window.dispatchEvent(new CustomEvent("apsil:langchange", { detail: { lang: currentLang } }));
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
    applyLanguage(detectInitialLanguage());
    if (btn) {
      btn.addEventListener("click", function () {
        applyLanguage(currentLang === "fr" ? "en" : "fr");
      });
    }
  }

  function initMobileMenu() {
    var btn = document.getElementById("btn-nav-toggle");
    var panel = document.getElementById("site-nav-panel");
    if (!btn || !panel) return;

    function close() {
      panel.classList.remove("is-open");
      btn.setAttribute("aria-expanded", "false");
    }

    btn.addEventListener("click", function () {
      var open = panel.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });

    var links = panel.querySelectorAll("a");
    for (var i = 0; i < links.length; i += 1) {
      links[i].addEventListener("click", close);
    }

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") close();
    });
  }

  var VALID_MODES = { dogfight: 1, fps: 1, race: 1, interior: 1 };

  function initModeTabs() {
    var tabs = document.querySelectorAll(".mode-tab[data-mode]");
    var chip = document.getElementById("preview-mode-chip");
    var caption = document.getElementById("preview-mode-caption");
    if (!tabs.length) return;

    function selectMode(mode, focusTab) {
      currentMode = VALID_MODES[mode] ? mode : "dogfight";
      for (var i = 0; i < tabs.length; i += 1) {
        var t = tabs[i];
        var m = t.getAttribute("data-mode");
        var active = m === currentMode;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", active ? "true" : "false");
        t.setAttribute("tabindex", active ? "0" : "-1");
        var panel = document.getElementById("panel-mode-" + m);
        if (panel) panel.hidden = !active;
        if (active && focusTab) t.focus();
      }
      if (chip) chip.textContent = tr("chip." + currentMode);
      if (caption) caption.textContent = tr("mode." + currentMode + ".caption");
      try {
        window.dispatchEvent(new CustomEvent("apsil:modechange", { detail: { mode: currentMode } }));
      } catch (_e) { /* ignore */ }
    }

    for (var i = 0; i < tabs.length; i += 1) {
      tabs[i].addEventListener("click", function () {
        selectMode(this.getAttribute("data-mode"), false);
      });
      tabs[i].addEventListener("keydown", function (e) {
        var idx = -1;
        for (var j = 0; j < tabs.length; j += 1) {
          if (tabs[j] === this) { idx = j; break; }
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          selectMode(tabs[(idx + 1) % tabs.length].getAttribute("data-mode"), true);
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          selectMode(tabs[(idx - 1 + tabs.length) % tabs.length].getAttribute("data-mode"), true);
        } else if (e.key === "Home") {
          e.preventDefault();
          selectMode(tabs[0].getAttribute("data-mode"), true);
        } else if (e.key === "End") {
          e.preventDefault();
          selectMode(tabs[tabs.length - 1].getAttribute("data-mode"), true);
        }
      });
    }

    selectMode("dogfight", false);
  }

  var toastTimer = null;
  function showToast(message) {
    var toast = document.getElementById("site-toast");
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(function () {
      toast.hidden = true;
    }, 4200);
  }

  function copyTextSafely(text, label) {
    var fallbackCopy = function () {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.className = "v-sr-only";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (_err) {
        ok = false;
      }
      document.body.removeChild(ta);
      showToast(ok ? label + tr("toast.copied") : label + tr("toast.copyManual"));
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(
        function () { showToast(label + tr("toast.copied")); },
        fallbackCopy
      );
    } else {
      fallbackCopy();
    }
  }

  function initCopyButtons() {
    var btns = document.querySelectorAll("[data-copy-target]");
    for (var i = 0; i < btns.length; i += 1) {
      btns[i].addEventListener("click", function () {
        var el = document.getElementById(this.getAttribute("data-copy-target"));
        if (!el) return;
        var labelKey = this.getAttribute("data-i18n-copy-label");
        var label = labelKey ? tr(labelKey) : (this.getAttribute("data-copy-label") || "Text");
        copyTextSafely((el.textContent || "").trim(), label);
      });
    }
  }

  function syncPackProgress() {
    var prog = document.getElementById("fanmade-pack-progress");
    var stats = REL && REL.fanmade_pack_stats;
    if (!prog || !stats) return;
    var tot = Number(stats.ships_total_families);
    var cov = Number(stats.ships_covered_families);
    if (isFinite(tot) && tot > 0) prog.max = tot;
    if (isFinite(cov) && cov >= 0) prog.value = cov;
  }

  var DOWNLOAD_PACKAGES = {
    agent: {
      name: "Apsil Agent " + AGENT_TAG + " (" + AGENT_ZIP + ")",
      shaEl: "sha-agent",
      noteKey: "pkg.agent.note",
      downloadUrl: REL.agent_download_url || "https://github.com/apsil-eu/apsil-agent/releases",
      releaseUrl: REL.agent_release_url || "https://github.com/apsil-eu/apsil-agent/releases",
      shaValue: REL.agent_zip_sha256 || "PENDING_PHASE3_PACKAGING",
      vtUrl: REL.agent_virustotal_url || ""
    }
  };

  function applyVirusTotalLink(linkEl, vtUrl, shaText) {
    if (!linkEl) return;
    var vtRe = /^https:\/\/www\.virustotal\.com\/gui\/file\/([0-9a-f]{64})$/i;
    var vtMatch = vtUrl ? vtRe.exec(vtUrl) : null;
    var hasVt = !!(vtMatch && /^[0-9a-f]{64}$/i.test(shaText) && vtMatch[1].toLowerCase() === shaText.toLowerCase());
    if (hasVt) {
      linkEl.setAttribute("href", vtUrl);
      linkEl.hidden = false;
    } else {
      linkEl.removeAttribute("href");
      linkEl.hidden = true;
    }
  }

  function initDownloadModal() {
    var backdrop = document.getElementById("dl-modal-backdrop");
    var descEl = document.getElementById("dl-modal-desc");
    var shaEl = document.getElementById("dl-modal-sha");
    var vtLink = document.getElementById("dl-modal-vt-link");
    var cardVtLink = document.getElementById("card-agent-vt-link");
    var confirmBtn = document.getElementById("btn-confirm-dl");
    var closeBtn = document.getElementById("btn-close-dl-modal");
    var cancelBtn = document.getElementById("btn-cancel-dl");
    var activePkg = null;

    if (cardVtLink) {
      var agentPkg = DOWNLOAD_PACKAGES.agent;
      var cardShaNode = document.getElementById(agentPkg.shaEl);
      var cardSha = (cardShaNode && cardShaNode.textContent.trim()) ? cardShaNode.textContent.trim() : agentPkg.shaValue;
      applyVirusTotalLink(cardVtLink, agentPkg.vtUrl, cardSha);
    }

    if (!backdrop) return;

    function closeModal() {
      backdrop.hidden = true;
      activePkg = null;
    }

    var triggers = document.querySelectorAll("[data-open-dl-modal]");
    for (var i = 0; i < triggers.length; i += 1) {
      triggers[i].addEventListener("click", function () {
        var pkg = DOWNLOAD_PACKAGES[this.getAttribute("data-open-dl-modal")];
        if (!pkg) return;
        activePkg = pkg;
        var hashNode = document.getElementById(pkg.shaEl);
        var shaText = (hashNode && hashNode.textContent.trim()) ? hashNode.textContent.trim() : pkg.shaValue;
        descEl.textContent = pkg.name + " — " + tr(pkg.noteKey);
        shaEl.textContent = shaText;
        applyVirusTotalLink(vtLink, pkg.vtUrl, shaText);
        if (confirmBtn) confirmBtn.disabled = false;
        backdrop.hidden = false;
        if (confirmBtn) confirmBtn.focus();
      });
    }

    confirmBtn.addEventListener("click", function () {
      if (!activePkg) return;
      var pkg = activePkg;
      var isPending = !pkg.shaValue || pkg.shaValue === "PENDING_PHASE3_PACKAGING";
      var targetUrl = isPending ? pkg.releaseUrl : pkg.downloadUrl;
      if (typeof targetUrl !== "string" || !/^https:\/\//i.test(targetUrl)) {
        closeModal();
        return;
      }
      closeModal();
      var anchor = document.createElement("a");
      anchor.href = targetUrl;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.className = "v-sr-only";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      showToast((isPending ? tr("toast.dlPending") : tr("toast.dlReady")) + pkg.name + tr("toast.dlVerify"));
    });

    closeBtn.addEventListener("click", closeModal);
    cancelBtn.addEventListener("click", closeModal);
    backdrop.addEventListener("click", function (e) {
      if (e.target === backdrop) closeModal();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !backdrop.hidden) closeModal();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (typeof window.__APSIL_APPLY_RELEASE__ === "function") {
      window.__APSIL_APPLY_RELEASE__(document);
    }
    syncPackProgress();
    hydrateIcons();
    initColorblindToggle();
    initLanguageToggle();
    initMobileMenu();
    initModeTabs();
    initCopyButtons();
    initDownloadModal();
  });
})();
