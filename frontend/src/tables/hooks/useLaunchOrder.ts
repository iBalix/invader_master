/**
 * Etat de lancement de jeu de la table, partage par tous les ecrans.
 *
 * L'ordre persiste cote serveur est la SEULE verite. Cette page ne fait que
 * le relire :
 *   - un evenement Supabase Realtime declenche une relecture immediate ;
 *   - un sondage regulier garantit le deblocage meme si tous les evenements
 *     se perdent (c'est ce qui remplace l'ancien "fire and forget").
 *
 * Un store au niveau module, pas un state par composant : la modale de
 * lancement, le layout et la page in-game regardent le meme ordre, avec un
 * seul sondage pour toute l'application.
 *
 * Le master porte en plus l'EXECUTION : quand un ordre est en attente, il le
 * reclame au serveur puis tire le deeplink. Le serveur n'accorde la
 * reclamation qu'une seule fois, donc deux onglets ouverts sur le master ne
 * peuvent pas lancer le jeu deux fois.
 */

import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import {
  ackOrder,
  fetchCurrentOrder,
  launchOnLocalMachine,
  type LaunchOrderView,
} from '../lib/gameLaunch';
import { subscribeTopic } from '../lib/realtime';
import { getHostname, parseHostname } from '../lib/hostname';
import { isMirrorGamePath, reconcileMirror, rememberMirror, releaseMirror } from '../lib/mirror';

/** sondage serre tant qu'un ordre est vivant : le client doit suivre en direct */
const POLL_ACTIVE_MS = 1_500;
/**
 * Au repos, le master doit quand meme apprendre vite qu'un ordre l'attend :
 * c'est ce delai, pas l'evenement temps reel, qui decide si le navigateur ou
 * le master reagit. Mesure en local temps reel coupe : a 12 s, un ordre
 * pouvait trainer douze secondes avant d'etre execute. A 5 s, c'est
 * imperceptible, et le temps reel ramene ca a ~200 ms quand il fonctionne.
 * Cout : 20 ecrans / 5 s = 4 requetes par seconde sur une requete indexee.
 */
const POLL_IDLE_MS = 5_000;

let order: LaunchOrderView | null = null;
let ready = false;
const listeners = new Set<() => void>();

let pollTimer: ReturnType<typeof setTimeout> | null = null;
let inFlight = false;
let started = false;
let boundTopic: string | null = null;
let unsubscribe: (() => void) | null = null;

/** ordres deja reclames par CET onglet : evite de re-tirer le meme deeplink */
const handled = new Set<string>();

function emit() {
  for (const l of listeners) l();
}

function setOrder(next: LaunchOrderView | null) {
  const changed =
    (order?.id ?? null) !== (next?.id ?? null) || (order?.status ?? null) !== (next?.status ?? null);
  order = next;
  if (changed || !ready) {
    ready = true;
    emit();
  }
}

function isLive(o: LaunchOrderView | null): boolean {
  return !!o && !o.endedAt && o.status !== 'failed' && o.status !== 'cancelled';
}

/**
 * Execution cote master. Volontairement sequentielle : on reclame d'abord,
 * on lance ensuite. Si le navigateur meurt entre les deux, le serveur ne voit
 * jamais de confirmation et l'agent reprend la main.
 */
async function maybeExecute(current: LaunchOrderView): Promise<void> {
  const identity = parseHostname(getHostname());
  if (!identity || identity.role !== 'master') return;
  if (current.status !== 'pending') return;
  if (handled.has(current.id)) return;

  handled.add(current.id);
  try {
    const { ok, deeplink, releaseDeeplink } = await ackOrder(current.id);
    // ok=false : l'agent (ou un autre onglet) execute deja. Ne rien faire est
    // la bonne reponse, pas une erreur.
    if (ok && deeplink) {
      // Jeu web duplique (Bar-Man) : le lien de liberation est memorise AVANT
      // la bascule, pour qu'aucune fermeture de page ne laisse la dalle en miroir.
      if (releaseDeeplink) rememberMirror(current.id, releaseDeeplink);
      launchOnLocalMachine(deeplink);
    }
  } catch (err) {
    // On relache la garde : le prochain sondage retentera, et si personne
    // n'y arrive l'agent prendra le relais a l'echeance.
    handled.delete(current.id);
    console.warn('[launch] reclamation impossible', err);
  }
}

export async function refreshLaunchOrder(): Promise<void> {
  if (inFlight) return;
  inFlight = true;
  try {
    const next = await fetchCurrentOrder();
    setOrder(next);
    // master : une duplication d'ecran que plus aucun ordre vivant ne justifie
    // est rendue au slave (partie finie, sweeper, page rechargee...)
    if (parseHostname(getHostname())?.role === 'master') {
      reconcileMirror(next && isLive(next) ? next.id : null);
    }
    if (next) await maybeExecute(next);
  } catch {
    // Reseau coupe : on garde le dernier etat connu plutot que d'effacer
    // l'ecran "partie en cours" au premier hoquet.
  } finally {
    inFlight = false;
    schedule();
  }
}

function schedule() {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = setTimeout(() => void refreshLaunchOrder(), isLive(order) ? POLL_ACTIVE_MS : POLL_IDLE_MS);
}

function bindTopic() {
  const identity = parseHostname(getHostname());
  const wanted = identity ? `table:${identity.tableId}` : null;
  if (wanted === boundTopic) return;

  unsubscribe?.();
  unsubscribe = null;
  boundTopic = wanted;
  if (!wanted) return;

  // Un seul topic par TABLE : les deux dalles ecoutent le meme. L'evenement ne
  // transporte aucune donnee metier, il dit juste "relis ton ordre".
  unsubscribe = subscribeTopic(wanted, (e) => {
    if (e.event === 'reload') {
      // Demande de rechargement depuis le back-office. L'ancien evenement
      // Pusher visait un channel que plus personne n'ecoutait : le bouton
      // etait sans effet depuis la refonte des tables.
      window.location.reload();
      return;
    }
    void refreshLaunchOrder();
  });
}

function start() {
  if (started) return;
  started = true;
  bindTopic();
  void refreshLaunchOrder();

  // Retour de focus : le jeu vient peut-etre de se fermer. On relit tout de
  // suite plutot que d'attendre le prochain sondage.
  window.addEventListener('focus', () => void refreshLaunchOrder());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshLaunchOrder();
  });
  window.addEventListener('invader:hostname-changed', () => {
    bindTopic();
    void refreshLaunchOrder();
  });
}

export function useLaunchOrder(): { order: LaunchOrderView | null; ready: boolean; refresh: () => void } {
  const [, force] = useState(0);

  useEffect(() => {
    const listener = () => force((n) => n + 1);
    listeners.add(listener);
    start();
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const refresh = useCallback(() => void refreshLaunchOrder(), []);
  return { order, ready, refresh };
}

/** Utilisable hors composant (apres un POST /launch, pour afficher sans delai) */
export function primeLaunchOrder(next: LaunchOrderView | null): void {
  setOrder(next);
  schedule();
  if (next) void maybeExecute(next);
}

/**
 * Delai au-dela duquel un rechargement demande mais jamais abouti est retente.
 * Avant, un verrou pose une fois pour toutes ignorait tout appel suivant : si
 * le premier rechargement n'aboutissait pas, la dalle restait sur l'ecran de
 * jeu sans ordre, c'est-a-dire un fond d'interface vide, jusqu'au redemarrage.
 */
export const LEAVE_RETRY_MS = 5_000;
let leavingAt = 0;
/** le master est sur un jeu duplique PARCE QU'un ordre l'y a envoye */
let followingWebOrder = false;

/**
 * Sortie de l'ecran de jeu vers l'accueil, sur LES DEUX dalles.
 *
 * C'est un rechargement complet de la page et non une navigation interne.
 * Edge suspend le rendu d'une page qu'il croit cachee, et une transition
 * commencee a ce moment-la restait figee a mi-course : fond d'interface vide,
 * ni texte ni bouton, table perdue jusqu'au prochain redemarrage.
 *   - le master est cache sous l'emulateur pendant toute la partie ;
 *   - le slave l'est aussi a la fin du jeu : quand l'ordre se termine, sa dalle
 *     affiche encore l'entree du master, que WebCall ne lui rend que 2 a 10 s
 *     plus tard. Le correctif du 29/10 l'avait laisse de cote en pensant qu'il
 *     relancait Edge a chaque fin de jeu : aucun script versionne ne le fait.
 * Une page neuve affiche l'accueil d'emblee, sans transition : hors mode lite,
 * AnimatePresence (initial={false}) bloque meme les animations d'entree de la
 * page d'accueil. Le pendant cote Windows, ce sont les options d'Edge qui
 * l'empechent de croire sa page cachee (agent/tables/edge-master.ps1).
 *
 * `force` : clic explicite sur le bouton de secours, qui ignore le delai.
 */
export function leaveGameScreen(navigate: NavigateFunction, opts: { force?: boolean } = {}): void {
  const identity = parseHostname(getHostname());
  if (!identity) {
    navigate('/table/home', { replace: true });
    return;
  }
  const now = Date.now();
  if (!opts.force && leavingAt && now - leavingAt < LEAVE_RETRY_MS) return;
  leavingAt = now;
  // hostname remis en clair : les navigations internes l'ont retire de l'URL,
  // et la page neuve ne doit pas dependre du seul stockage local
  window.location.replace(`/table/home?hostname=${encodeURIComponent(identity.hostname)}`);
}

/**
 * Bascule automatique vers / depuis l'ecran de jeu, montee une seule fois dans
 * le layout.
 *
 * Regle : l'ecran qui vient de cliquer garde sa modale d'attente (la pop-up
 * "Lancement en cours"), l'AUTRE dalle bascule tout de suite en plein cadre.
 * Une fois le jeu confirme, les deux sont sur l'ecran de jeu.
 *
 * Le retour a l'accueil n'est jamais decide par un evenement : il decoule de
 * la disparition de l'ordre. C'est ce qui rend impossible le blocage du slave.
 */
export function useLaunchNavigation(): void {
  const { order, ready } = useLaunchOrder();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!ready) return;
    const identity = parseHostname(getHostname());
    const isMaster = identity?.role === 'master';
    // Jeu web duplique (Bar-Man) : le master joue sur la route du jeu, le
    // slave reste sur l'ecran plein cadre, recouvert par l'image du master.
    const webPath = order?.webPath ?? null;
    const onWebGame = !!webPath && location.pathname.startsWith(webPath);
    const onGameScreen = location.pathname.startsWith('/table/in-game') || (isMaster && onWebGame);

    if (order && (isLive(order) || order.status === 'failed')) {
      if (isMaster && webPath && order.status === 'dispatched') {
        followingWebOrder = true;
        if (!onWebGame) navigate(webPath, { replace: true });
        return;
      }
      const initiatedHere = !!identity && order.requestedBy === identity.hostname;
      const settled = order.status === 'dispatched' || order.status === 'failed';
      if (!onGameScreen && (settled || !initiatedHere)) {
        navigate('/table/in-game', { replace: true });
      }
      return;
    }

    if (location.pathname.startsWith('/table/in-game')) {
      leaveGameScreen(navigate);
      return;
    }
    // Plus d'ordre alors que le master est encore sur un jeu duplique lance
    // par un ordre (partie terminee ailleurs, filet des 4 h) : on rend la
    // dalle et on rentre. Un jeu ouvert a la main, sans ordre, n'est pas
    // concerne. La liberation a pu deja partir (reconcileMirror, a la
    // relecture de l'ordre) : releaseMirror ne fait alors rien.
    if (isMaster && followingWebOrder && isMirrorGamePath(location.pathname)) {
      followingWebOrder = false;
      releaseMirror({ keep: true });
      // laisser au lanceur le temps de recevoir le lien avant le rechargement
      window.setTimeout(() => leaveGameScreen(navigate), 900);
    }
  }, [order, ready, location.pathname, navigate]);
}
