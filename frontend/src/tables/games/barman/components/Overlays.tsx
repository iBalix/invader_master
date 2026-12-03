/**
 * Calques DOM de Bar-Man (lobby, résultats, jauge de sortie) et outils
 * partagés par la page du master et par l'écran miroir du slave
 * (pages/BarManMirror.tsx) : les deux affichent exactement la même chose.
 */

import { useEffect } from 'react';
import { LogOut } from 'lucide-react';
import type { TFunction } from '../../../i18n/useT';
import { BM_COLORS, PLAYER_COLORS, PLAYER_NAMES } from '../art/palette';
import { EXIT_HOLD_MS, type Snapshot } from '../engine/game';
import type { ViewTexts } from '../engine/render';

export const FONTS = ['900 64px "Orbitron"', '20px "Silkscreen"', '20px "Press Start 2P"'];

export function viewTexts(t: TFunction): ViewTexts {
  return {
    ready: t('table.barman.ready', 'PRÊTS ?'),
    level: t('table.barman.level', 'NIVEAU'),
    clear: t('table.barman.clear', 'VERRES VIDÉS !'),
    glasses: t('table.barman.glasses', 'VERRES'),
    out: t('table.barman.out', 'ÉLIMINÉ'),
    noPad: t('table.barman.noPad', 'MANETTE ?'),
    quitHint: t('table.barman.quitHint', 'START maintenu 3 s : quitter'),
    versus: t('table.barman.mode.versus', 'VERSUS'),
    coop: t('table.barman.mode.coop', 'COOP'),
    fright: t('table.barman.fright', 'PINTE ! LES SPIRITUEUX ONT PEUR'),
  };
}


/**
 * Bloque clavier, souris et tactile pendant la session (écouteurs en capture).
 * Seuls passent : les touches que `allowKey` accepte (clavier de démo) et le
 * bouton « Quitter » du lobby (attribut data-barman-allow).
 */
export function useBlockInputs(allowKey: (e: KeyboardEvent) => boolean): void {
  useEffect(() => {
    const block = (e: Event) => {
      if (e instanceof KeyboardEvent && allowKey(e)) return;
      const target = e.target as Element | null;
      if (!(e instanceof KeyboardEvent) && target?.closest?.('[data-barman-allow]')) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const types = ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove', 'touchend'];
    for (const type of types) window.addEventListener(type, block, { capture: true, passive: false });
    return () => {
      for (const type of types) window.removeEventListener(type, block, { capture: true });
    };
    // l'autorisation est fixée pour la durée de la page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** tous les calques, selon la phase */
export default function GameOverlays({
  snap,
  t,
  demo,
  onQuit,
}: {
  snap: Snapshot;
  t: TFunction;
  demo: boolean;
  onQuit: (() => void) | null;
}) {
  return (
    <>
      {(snap.phase === 'lobby' || snap.phase === 'countdown') && <Lobby snap={snap} t={t} demo={demo} onQuit={onQuit} />}
      {snap.phase === 'results' && <Results snap={snap} t={t} />}
      {snap.phase === 'exiting' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="barman-title text-6xl">{t('table.barman.bye', 'À LA PROCHAINE !')}</div>
        </div>
      )}
      {snap.exitLeft !== null && snap.phase !== 'exiting' && <ExitGauge snap={snap} t={t} />}
    </>
  );
}

// ------------------------------------------------------------------ calques

function ExitGauge({ snap, t }: { snap: Snapshot; t: TFunction }) {
  return (
    <div className="pointer-events-none absolute left-1/2 top-4 z-30 w-[420px] -translate-x-1/2 rounded-full border border-white/20 bg-black/70 px-6 py-2">
      <div className="flex items-center justify-between font-display text-xl uppercase tracking-widest text-white/90">
        <span>{t('table.barman.exit.hold', 'Maintenir START pour quitter…')}</span>
        <span className="tabular-nums text-[#ff8ae8]">{snap.exitLeft}s</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
        <div
          key={snap.exitKey}
          className="barman-exit-fill h-full rounded-full"
          style={{ animationDuration: `${EXIT_HOLD_MS - 250}ms` }}
        />
      </div>
    </div>
  );
}

function Lobby({ snap, t, demo, onQuit }: { snap: Snapshot; t: TFunction; demo: boolean; onQuit: (() => void) | null }) {
  const blocker =
    snap.blocker === 'nobody'
      ? t('table.barman.lobby.nobody', 'Branchez jusqu’à 4 manettes sur l’écran principal')
      : snap.blocker === 'noBarman'
        ? t('table.barman.lobby.noBarman', 'Il faut au moins un Bar-Man')
        : snap.blocker === 'notReady'
          ? t('table.barman.lobby.notReady', 'Chacun appuie sur B quand il est prêt')
          : null;
  const barmen = snap.seats.filter((s) => s.joined && s.role === 'barman').length;
  const spirits = snap.seats.filter((s) => s.joined && s.role === 'spirit').length;
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center">
      {/* Sortie sans manette : lobby seulement, jamais pendant la partie,
          et seulement si l'option de la fiche du jeu est activée */}
      {onQuit && (
        <button
          type="button"
          data-barman-allow
          onClick={onQuit}
          className="absolute right-8 top-8 flex items-center gap-3 rounded-2xl border-2 border-white/25 bg-black/60 px-6 py-4 font-display text-3xl uppercase tracking-widest text-white transition active:scale-95"
        >
          <LogOut className="h-8 w-8" />
          {t('table.barman.lobby.quit', 'Quitter')}
        </button>
      )}
      <div className="barman-title text-[120px] leading-none">BAR-MAN</div>
      <div className="mt-3 font-display text-3xl uppercase tracking-[0.3em] text-[#ffd36b]">
        {t('table.barman.tagline', 'Vide les verres, fuis les Spiritueux')}
      </div>

      <div className="mt-14 grid grid-cols-4 gap-6">
        {snap.seats.map((seat, i) => (
          <SeatCard key={i} index={i} seat={seat} t={t} />
        ))}
      </div>

      <div className="mt-12 font-display text-4xl uppercase tracking-widest text-white">
        {snap.mode === 'versus'
          ? t('table.barman.lobby.versus', 'Versus : {b} Bar-Man contre {s} Fantôme')
              .replace('{b}', String(barmen))
              .replace('{s}', String(spirits))
          : t('table.barman.lobby.coop', 'Coopératif : videz le bar ensemble')}
      </div>
      <div className="mt-3 h-10 font-display text-2xl uppercase tracking-widest text-white/60">
        {snap.phase === 'countdown' ? (
          <span className="barman-count text-[#33e2ff]">
            {t('table.barman.lobby.go', 'Départ dans {n}').replace('{n}', String(snap.countdown))}
          </span>
        ) : (
          blocker
        )}
      </div>

      <div className="absolute bottom-8 left-0 right-0 text-center font-display text-xl uppercase tracking-[0.25em] text-white/40">
        {t('table.barman.lobby.help', 'B : rejoindre / prêt   ·   ◀ ▶ : Bar-Man ou Fantôme   ·   A : se retirer   ·   START maintenu 3 s : quitter')}
        {demo && <span className="ml-4 text-[#ffd36b]">DEMO</span>}
      </div>
    </div>
  );
}

function SeatCard({ index, seat, t }: { index: number; seat: Snapshot['seats'][number]; t: TFunction }) {
  const color = PLAYER_COLORS[index];
  if (!seat.joined) {
    return (
      <div
        className="flex h-[300px] w-[300px] flex-col items-center justify-center rounded-3xl border-2 border-dashed bg-white/[0.03] px-6 text-center"
        style={{ borderColor: `${color}55` }}
      >
        <div className="font-display text-5xl" style={{ color }}>
          {PLAYER_NAMES[index]}
        </div>
        <div className={['mt-6 font-display text-2xl uppercase leading-tight tracking-wider', seat.connected ? 'barman-blink text-white' : 'text-white/35'].join(' ')}>
          {seat.connected
            ? t('table.barman.seat.join', 'Appuyez sur B / START pour rejoindre')
            : t('table.barman.seat.noPad', 'Pas de manette')}
        </div>
      </div>
    );
  }
  const isBarman = seat.role === 'barman';
  return (
    <div
      className="flex h-[300px] w-[300px] flex-col items-center justify-center rounded-3xl border-2 px-6 text-center"
      style={{ borderColor: color, background: `${color}14`, boxShadow: `0 0 28px ${color}55` }}
    >
      <div className="font-display text-5xl" style={{ color }}>
        {PLAYER_NAMES[index]}
      </div>
      <div className="mt-6 flex items-center gap-3 font-display text-3xl uppercase tracking-wider text-white">
        <span className="text-white/50">◀</span>
        <span style={{ color: isBarman ? '#ffffff' : BM_COLORS.danger }}>
          {isBarman ? t('table.barman.role.barman', 'Bar-Man') : t('table.barman.role.spirit', 'Fantôme')}
        </span>
        <span className="text-white/50">▶</span>
      </div>
      <div
        className={['mt-8 rounded-full px-5 py-1.5 font-display text-2xl uppercase tracking-widest', seat.ready ? 'bg-[#3dff8a] text-black' : 'border border-white/30 text-white/70'].join(' ')}
      >
        {seat.ready ? t('table.barman.seat.ready', 'Prêt !') : t('table.barman.seat.pressA', 'B : prêt')}
      </div>
      {!seat.connected && <div className="mt-3 text-lg text-[#ff3d6e]">{t('table.barman.noPad', 'MANETTE ?')}</div>}
    </div>
  );
}

function Results({ snap, t }: { snap: Snapshot; t: TFunction }) {
  const title =
    snap.mode === 'versus'
      ? snap.winner === 'barmen'
        ? t('table.barman.win.barmen', 'Les Bar-Men gagnent !')
        : t('table.barman.win.spirits', 'Les Fantômes gagnent !')
      : t('table.barman.over', 'Fermeture du bar !');
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center">
      <div className="barman-title text-[96px] leading-none">{title}</div>
      {snap.mode === 'coop' && (
        <div className="mt-4 font-display text-3xl uppercase tracking-widest text-[#ffd36b]">
          {t('table.barman.reached', 'Niveau atteint : {n}').replace('{n}', String(snap.level))}
        </div>
      )}
      <div className="mt-12 w-[760px] space-y-3">
        {snap.results.map((r, rank) => (
          <div
            key={`${r.role}-${r.slot}`}
            className="flex items-center justify-between rounded-2xl border-2 px-8 py-4 font-display text-4xl uppercase tracking-wider"
            style={{ borderColor: PLAYER_COLORS[r.slot], background: `${PLAYER_COLORS[r.slot]}12` }}
          >
            <span className="w-12 text-white/50">{rank + 1}</span>
            <span className="flex-1" style={{ color: PLAYER_COLORS[r.slot] }}>
              {PLAYER_NAMES[r.slot]}{' '}
              <span className="text-2xl text-white/60">
                {r.role === 'barman'
                  ? t('table.barman.result.glasses', '{n} verres').replace('{n}', String(r.detail))
                  : t('table.barman.result.catches', '{n} prises').replace('{n}', String(r.detail))}
              </span>
            </span>
            <span className="tabular-nums text-white">{r.score}</span>
          </div>
        ))}
      </div>
      <div className="barman-blink mt-12 font-display text-3xl uppercase tracking-widest text-white/80">
        {t('table.barman.again', 'B : rejouer')}
      </div>
    </div>
  );
}
