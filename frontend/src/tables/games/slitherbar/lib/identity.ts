/**
 * Identité joueur Slither Bar, persistée en localStorage PAR SESSION (même
 * modèle que Bar Invaders) : une dalle qui recharge reprend sa place via son
 * playerToken. Le dernier pseudo est partagé avec les autres jeux du bar, le
 * dernier skin est propre à Slither Bar.
 */

const KEY = 'invaderSlitherIdentity';
const LAST_PSEUDO_KEY = 'invaderChessPseudo'; // partagé volontairement avec les autres jeux du bar
const LAST_SKIN_KEY = 'invaderSlitherSkin';
const MAX_ENTRIES = 10;

export interface SlitherIdentity {
  playerToken: string;
  pseudo: string;
  savedAt: number;
}

type IdentityMap = Record<string, SlitherIdentity>;

function readAll(): IdentityMap {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as IdentityMap;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(map: IdentityMap): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* quota / navigation privée : la reprise de place sera juste impossible */
  }
}

export function getSlitherIdentity(sessionId: string): SlitherIdentity | null {
  return readAll()[sessionId] ?? null;
}

export function saveSlitherIdentity(sessionId: string, identity: Omit<SlitherIdentity, 'savedAt'>): void {
  const map = readAll();
  map[sessionId] = { ...identity, savedAt: Date.now() };
  const ids = Object.keys(map).sort((a, b) => map[b].savedAt - map[a].savedAt);
  for (const id of ids.slice(MAX_ENTRIES)) delete map[id];
  writeAll(map);
}

export function clearSlitherIdentity(sessionId: string): void {
  const map = readAll();
  if (sessionId in map) {
    delete map[sessionId];
    writeAll(map);
  }
}

export function getLastPseudo(): string {
  try {
    return localStorage.getItem(LAST_PSEUDO_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveLastPseudo(pseudo: string): void {
  try {
    localStorage.setItem(LAST_PSEUDO_KEY, pseudo);
  } catch {
    /* ignore */
  }
}

export function getLastSkin(): number {
  try {
    const n = Number(localStorage.getItem(LAST_SKIN_KEY));
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveLastSkin(skin: number): void {
  try {
    localStorage.setItem(LAST_SKIN_KEY, String(skin));
  } catch {
    /* ignore */
  }
}

export function isValidPseudo(pseudo: string): boolean {
  const trimmed = pseudo.trim();
  return trimmed.length >= 2 && trimmed.length <= 16;
}

/** « TABLE03-1 » -> « T03 » : l'étiquette de table affichée à côté des pseudos */
export function tableLabel(device: string | null | undefined): string | null {
  if (!device) return null;
  const m = /^TABLE(\d+)/i.exec(device.trim());
  return m ? `T${m[1].padStart(2, '0')}` : null;
}
