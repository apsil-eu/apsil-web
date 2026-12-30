// Stub public par defaut (profil public-local / hybrid-ocr).
// En profil full-lab, l'alias Vite "@extensions" est redirige vers le module optionnel d'extensions.

export interface WebExtensionRoute {
  id: string;
  label: string;
  requiresRsiApproval: boolean;
}

export const webExtensions: WebExtensionRoute[] = [];
