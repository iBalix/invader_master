/**
 * Duplication d'écran pour les jeux web joués sur le master (Bar-Man).
 *
 * La dalle du slave est câblée aux DEUX PC : DisplayPort = le slave, HDMI = le
 * master, dont la sortie est en clone (DisplaySwitch /clone). « Dupliquer »
 * l'écran du master, c'est donc faire basculer l'entrée de cette dalle sur le
 * HDMI, exactement comme pour un émulateur. Le mécanisme est matériel : l'image
 * est la même, au pixel et à la milliseconde près, et le slave n'a plus rien
 * à l'écran qu'on puisse toucher pour lancer autre chose.
 *
 * Côté Windows, c'est le lanceur `invader:` (agent/tables/WebCall.ps1) qui
 * bascule : `cmd=webmirror` donne la dalle au master et la tient,
 * `cmd=webunmirror` la rend au slave. Les deux liens viennent du backend
 * (ack de l'ordre de lancement) : le client ne fabrique aucune commande.
 *
 * Le lien de libération est MÉMORISÉ en localStorage dès la bascule. Il
 * survit donc à un rechargement, à un plantage d'Edge, à la sortie par START :
 * tant qu'il est là et qu'aucun ordre vivant ne le justifie, le master le tire
 * (cf. reconcileMirror). Une dalle ne peut pas rester en miroir parce qu'une
 * page s'est fermée au mauvais moment.
 */

import { launchOnLocalMachine } from './gameLaunch';

const STORAGE_KEY = 'invaderMirror';

/** routes des jeux joués en duplication (miroir de MIRROR_WEB_GAMES côté backend) */
export const MIRROR_GAME_PATHS: readonly string[] = ['/table/games/barman'];

interface StoredMirror {
  orderId: string;
  release: string;
}

export function isMirrorGamePath(path: string | null | undefined): boolean {
  if (!path) return false;
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, '');
  return MIRROR_GAME_PATHS.includes(clean);
}

export function rememberMirror(orderId: string, release: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ orderId, release } satisfies StoredMirror));
  } catch {
    /* stockage indisponible : le filet du lanceur Windows prendra le relais */
  }
}

export function storedMirror(): StoredMirror | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredMirror>;
    if (typeof parsed.orderId !== 'string' || typeof parsed.release !== 'string') return null;
    // seul le lanceur du bar est accepté : rien d'autre ne doit sortir d'ici
    if (!parsed.release.startsWith('invader:')) return null;
    return { orderId: parsed.orderId, release: parsed.release };
  } catch {
    return null;
  }
}

/**
 * Rend la dalle partagée au slave. `keep` laisse la mémoire en place : la sortie
 * par START tire le lien puis recharge la page, et le rechargement peut avorter
 * l'appel au lanceur ; la page neuve le retirera alors une seconde fois
 * (sans effet si la dalle est déjà rendue).
 */
export function releaseMirror(opts: { keep?: boolean } = {}): boolean {
  const stored = storedMirror();
  if (!stored) return false;
  launchOnLocalMachine(stored.release);
  if (!opts.keep) {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
  return true;
}

/**
 * Appelé à chaque relecture de l'ordre sur le master : une bascule mémorisée
 * que plus aucun ordre vivant ne justifie est libérée.
 */
export function reconcileMirror(liveOrderId: string | null): void {
  const stored = storedMirror();
  if (!stored) return;
  if (liveOrderId && liveOrderId === stored.orderId) return;
  releaseMirror();
}
