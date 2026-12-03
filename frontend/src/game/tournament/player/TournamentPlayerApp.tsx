/**
 * Téléphone du joueur pendant un tournoi : /tournoi/:code (le QR des TV).
 *
 * Inscription au pseudo seul, puis tout ce qu'il faut savoir sans lever la
 * tête vers le projecteur : son adversaire, sa couleur, qui crée la partie
 * d'échecs, son score, sa place, ses matchs. On peut quitter le tournoi (plus
 * d'appariement) et y revenir depuis le même téléphone.
 *
 * ZÉRO DÉFILEMENT (règle des surfaces joueur) : chaque onglet tient dans un
 * 375x667. Le corps est pur (TournamentPlayerScreen) pour le laboratoire.
 */

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useSansZoom } from '../../../hooks/useSansZoom';
import {
  currentRoundOf,
  fmtPoints,
  fmtScore,
  formatSummary,
  forgetPhonePlayer,
  groupName,
  hasResults,
  listPhonePlayers,
  loadTournamentIdentity,
  myColor,
  myCurrentMatch,
  myMatches,
  opponentOf,
  outcomeFor,
  pointsFor,
  poolMaxFor,
  pseudoOf,
  qualifyCountFor,
  rankLabel,
  roundLabel,
  saveTournamentIdentity,
  selectPhonePlayer,
  standingOf,
  stationLabel,
  tournamentApi,
  tournamentErrorLabel,
  type IdentityEntry,
} from '../tournamentClient';
import type { ControllerKind, TClaim, TMatch, TWaveGroup, TournamentPublicState, TournamentYou } from '../tournamentTypes';
import { useServerNow, useTournamentSession } from '../useTournamentSession';
import { ArcadeStage, Chrome, Crown, GameGlyph, Invader, Pawn, Trophy, chromeSize, invaderTone, mmss, rankClass, rankText } from '../arcade/kit';
import { CHECK, CROSS, CUP, CURSOR, DOOR, HOURGLASS, LIST, PixelSprite, STAR, type Sprite } from '../arcade/pixel';
import '../../game.css';

export default function TournamentPlayerApp() {
  useSansZoom();
  const { code } = useParams<{ code?: string }>();
  const [ref, setRef] = useState<string | null>(code ?? null);
  const [resolving, setResolving] = useState(!code);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // sans code : le tournoi en cours
  useEffect(() => {
    if (code) {
      setRef(code);
      setResolving(false);
      return;
    }
    let cancelled = false;
    void tournamentApi
      .current()
      .then((c) => {
        if (!cancelled && c) setRef(c.sessionId);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setResolving(false);
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  const { state, you, youAbsent, error: loadError, apply } = useTournamentSession(ref, token);

  // reprise d'identité (rescan du QR, rechargement)
  useEffect(() => {
    if (!state || token) return;
    const id = loadTournamentIdentity(state.id);
    if (id) setToken(id.playerToken);
  }, [state, token]);

  // jeton refusé : on retire seulement cette personne, les autres du téléphone restent
  useEffect(() => {
    if (!youAbsent || !token || !state) return;
    const next = forgetPhonePlayer(state.id, token);
    setToken(next);
    if (!next) setNotice("Tu n'es plus inscrit à ce tournoi. Réinscris-toi quand tu veux !");
  }, [youAbsent, token, state]);

  const joinAs = useCallback(
    async (pseudo: string, fresh: boolean, controller?: ControllerKind) => {
      if (!ref || busy) return;
      setBusy(true);
      setError(null);
      try {
        const data = await tournamentApi.join(ref, { pseudo, controller, playerToken: fresh ? undefined : token ?? undefined });
        saveTournamentIdentity(data.sessionId, data.playerToken, data.you?.pseudo ?? pseudo);
        setNotice(null);
        setToken(data.playerToken);
        apply({ state: data.state, you: data.you });
      } catch (err) {
        setError(tournamentErrorLabel(err));
      } finally {
        setBusy(false);
      }
    },
    [ref, busy, token, apply],
  );

  const join = useCallback((pseudo: string, controller?: ControllerKind) => joinAs(pseudo, false, controller), [joinAs]);
  const addPerson = useCallback((pseudo: string, controller?: ControllerKind) => joinAs(pseudo, true, controller), [joinAs]);

  const leave = useCallback(async () => {
    if (!ref || !token || busy) return;
    setBusy(true);
    try {
      const data = await tournamentApi.leave(ref, token);
      apply({ state: data.state, you: data.you });
      if (!data.you && state) {
        // désinscription pendant les inscriptions : cette personne seulement
        const next = forgetPhonePlayer(state.id, token);
        setToken(next);
      }
    } catch (err) {
      setError(tournamentErrorLabel(err));
    } finally {
      setBusy(false);
    }
  }, [ref, token, busy, apply, state]);

  const rejoin = useCallback(async () => {
    if (!ref || !token || busy) return;
    setBusy(true);
    try {
      const data = await tournamentApi.rejoin(ref, token);
      apply({ state: data.state, you: data.you });
    } catch (err) {
      setError(tournamentErrorLabel(err));
    } finally {
      setBusy(false);
    }
  }, [ref, token, busy, apply]);

  const claim = useCallback(
    async (payload: ClaimPayload) => {
      if (!ref || !token || busy) return;
      setBusy(true);
      setError(null);
      try {
        const data = await tournamentApi.claim(ref, {
          playerToken: token,
          groupId: payload.kind === 'group' ? payload.targetId : undefined,
          matchId: payload.kind === 'match' ? payload.targetId : undefined,
          places: payload.places,
          scores: payload.scores ?? undefined,
          loserGames: payload.loserGames,
        });
        apply({ state: data.state, you: data.you });
      } catch (err) {
        setError(tournamentErrorLabel(err));
      } finally {
        setBusy(false);
      }
    },
    [ref, token, busy, apply],
  );

  if (resolving || (ref && !state && !loadError)) {
    return (
      <Shell>
        <Center>
          <Invader seed={0} scale={6} animate className="text-ia-cyan" />
          <p className="ia-pixel ia-blink mt-5 text-sm text-ia-soft">Chargement</p>
        </Center>
      </Shell>
    );
  }
  if (!ref || !state) {
    return (
      <Shell>
        <Center>
          <div className="anim-fade-up text-center">
            <Invader seed={1} scale={6} animate className="mx-auto text-ia-pink" />
            <h1 className="mb-4 mt-6 text-5xl">
              <Chrome>Invader</Chrome>
            </h1>
            <p className="text-balance text-base text-ia-soft">
              {loadError ? 'Tournoi introuvable. Rescanne le QR des écrans du bar.' : 'Aucun tournoi en cours pour le moment.'}
            </p>
          </div>
        </Center>
      </Shell>
    );
  }
  return (
    <Shell>
      <TournamentPlayerScreen
        state={state}
        you={token ? you : null}
        busy={busy}
        error={error}
        notice={notice}
        onJoin={join}
        onLeave={leave}
        onRejoin={rejoin}
        onAdd={addPerson}
        onClaim={claim}
        phones={listPhonePlayers(state.id)}
        onPickPhone={(next) => {
          selectPhonePlayer(state.id, next);
          apply({ state, you: null });
          setToken(next);
        }}
      />
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Coque
// ---------------------------------------------------------------------------

/** fond du téléphone (exporté pour le cadre téléphone du labo) */
export function PlayerStage({ children, className = 'h-dvh' }: { children: React.ReactNode; className?: string }) {
  return (
    <ArcadeStage className={`flex flex-col overflow-hidden ${className}`} floor={0.16} floorOpacity={0.3} cell={34} scan={0.06}>
      {children}
    </ArcadeStage>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <PlayerStage>{children}</PlayerStage>;
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-5 py-6">{children}</div>;
}

// ---------------------------------------------------------------------------
// Corps (pur)
// ---------------------------------------------------------------------------

export interface TournamentPlayerScreenProps {
  state: TournamentPublicState;
  you: TournamentYou | null;
  busy: boolean;
  error: string | null;
  notice: string | null;
  /** Smash : la manette choisie (filaire = console Salon seulement) */
  onJoin: (pseudo: string, controller?: ControllerKind) => void | Promise<void>;
  onLeave: () => void | Promise<void>;
  onRejoin: () => void | Promise<void>;
  /** inscrit une autre personne du même téléphone, sans réutiliser le jeton courant */
  onAdd?: (pseudo: string, controller?: ControllerKind) => void | Promise<void>;
  phones?: IdentityEntry[];
  onPickPhone?: (playerToken: string) => void;
  /** onglet de départ (laboratoire) */
  initialTab?: TournamentPlayerTab;
  /** proposition de résultat. Le laboratoire s'en passe : le formulaire reste local. */
  onClaim?: (payload: ClaimPayload) => void | Promise<void>;
}

/** proposition envoyée : places (barrage, tableau) ou points de chacun (poule) */
export interface ClaimPayload {
  kind: 'group' | 'match';
  targetId: string;
  places: string[];
  scores?: Record<string, number> | null;
  loserGames: 0 | 1 | 2 | null;
}

export type TournamentPlayerTab = 'moi' | 'classement' | 'matchs';
type Tab = TournamentPlayerTab;

export function TournamentPlayerScreen(props: TournamentPlayerScreenProps) {
  const { state, you } = props;
  const [tab, setTab] = useState<Tab>(props.initialTab ?? 'moi');
  const me = you ? state.players.find((p) => p.id === you.playerId) ?? null : null;
  if (state.ended) {
    return <EndedScreen state={state} playerId={me?.id ?? null} />;
  }
  if (!you || !me) {
    return <JoinScreen {...props} />;
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StatusBar state={state} playerId={me.id} pseudo={me.pseudo} phones={props.phones} onPickPhone={props.onPickPhone} />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 py-3">
        {tab === 'moi' && <MeTab {...props} playerId={me.id} status={me.status} />}
        {tab === 'classement' && <StandingsTab state={state} playerId={me.id} />}
        {tab === 'matchs' && <MatchesTab state={state} playerId={me.id} />}
      </div>
      <TabBar tab={tab} onTab={setTab} game={state.game} />
    </div>
  );
}

function phaseChip(state: TournamentPublicState): string {
  if (state.format === 'waves') {
    if (state.phase === 'registration') return 'Inscriptions';
    if (state.phase === 'final') return 'Terminé';
    if (state.phase === 'bracket') return 'Phase finale';
    if (state.phase === 'barrage') return 'Barrage';
    if (state.phase === 'wave_done') return 'Salve terminée';
    const wave = state.waves[state.waves.length - 1];
    return wave ? `Salve ${wave.number}` : 'En cours';
  }
  if (state.phase === 'registration') return 'Inscriptions';
  if (state.phase === 'final') return 'Terminé';
  const round = currentRoundOf(state);
  return round ? roundLabel(state, round.number) : '';
}

/** HUD de jeu : tournoi et phase, joueur, points, rang */
function StatusBar({
  state,
  playerId,
  pseudo,
  phones,
  onPickPhone,
}: {
  state: TournamentPublicState;
  playerId: string;
  pseudo: string;
  phones?: IdentityEntry[];
  onPickPhone?: (playerToken: string) => void;
}) {
  const s = standingOf(state, playerId);
  const ranked = hasResults(state);
  const others = (phones ?? []).filter((p) => p.pseudo !== pseudo);
  return (
    <div className="shrink-0 border-b-2 border-ia-line bg-ia-night/80 px-4 pb-2.5 pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2">
          <GameGlyph game={state.game} scale={2} />
          <span className="ia-pixel truncate text-xs text-ia-soft">{state.title}</span>
        </p>
        <span className="ia-pixel ia-clip ia-clip--sm shrink-0 bg-ia-line px-2 py-1 text-[11px] text-white">{phaseChip(state)}</span>
      </div>
      {others.length > 0 && onPickPhone && (
        <div className="mt-2 flex gap-1.5 overflow-x-auto">
          {phones?.map((p) => (
            <button
              key={p.playerToken}
              type="button"
              onClick={() => onPickPhone(p.playerToken)}
              className={`ia-clip ia-clip--sm min-h-[36px] shrink-0 px-3 text-sm font-bold ${
                p.pseudo === pseudo ? 'bg-ia-cyan text-ia-night' : 'bg-ia-panel text-ia-soft'
              }`}
            >
              {p.pseudo}
            </button>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2.5">
          <Invader seed={playerId} scale={3} className={invaderTone(playerId)} />
          {/* police à casse conservée : c'est le pseudo exact tapé sur les tables */}
          <span className="truncate text-2xl font-black text-white">{pseudo}</span>
        </p>
        {s && state.phase !== 'registration' && (
          <div className="flex shrink-0 items-end gap-3">
            <HudCounter label="Pts" value={fmtScore(s.points)} tone="text-ia-cyan" />
            {ranked && (
              <HudCounter
                label="Rang"
                value={
                  <>
                    {rankText(s.rank)}
                    <span className="text-lg text-ia-muted">/{state.standings.length}</span>
                  </>
                }
                tone={rankClass(s.rank)}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function HudCounter({ label, value, tone }: { label: string; value: React.ReactNode; tone: string }) {
  return (
    <span className="flex flex-col items-end leading-none">
      <span className="ia-pixel text-[10px] text-ia-muted">{label}</span>
      <span className={`ia-display mt-0.5 text-3xl tabular-nums ${tone}`}>{value}</span>
    </span>
  );
}

function TabBar({ tab, onTab, game }: { tab: Tab; onTab: (t: Tab) => void; game: string }) {
  const items: Array<{ key: Tab; label: string; icon: React.ReactNode }> = [
    { key: 'moi', label: 'Mon tournoi', icon: <GameGlyph game={game} scale={2} /> },
    { key: 'classement', label: 'Classement', icon: <PixelSprite sprite={CUP} scale={2} /> },
    { key: 'matchs', label: 'Mes matchs', icon: <PixelSprite sprite={LIST} scale={2} /> },
  ];
  return (
    <div className="grid shrink-0 grid-cols-3 border-t-2 border-ia-line bg-ia-night/90 pb-[env(safe-area-inset-bottom)]">
      {items.map((it) => {
        const on = tab === it.key;
        return (
          <button
            key={it.key}
            type="button"
            onClick={() => onTab(it.key)}
            className={`relative flex min-h-[62px] flex-col items-center justify-center gap-1.5 ${on ? 'text-white' : 'text-ia-muted'}`}
          >
            {on && <span className="absolute left-1/2 top-0 h-1 w-14 -translate-x-1/2 bg-ia-pink" />}
            <span className={on ? 'text-ia-pink' : ''}>{it.icon}</span>
            <span className="ia-pixel text-[10px]">{it.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inscription
// ---------------------------------------------------------------------------

function MiniCountdown({ state }: { state: TournamentPublicState }) {
  const now = useServerNow(500);
  if (state.phase !== 'registration') return null;
  if (state.waitingForPlayers || !state.phaseEndsAt) {
    return <p className="ia-pixel ia-blink mt-4 text-xs text-ia-gold">En attente d'autres joueurs...</p>;
  }
  const reste = Math.max(0, state.phaseEndsAt - now);
  if (reste <= 0 && state.format !== 'waves') return <p className="ia-pixel ia-blink mt-4 text-sm text-ia-gold">Tirage imminent !</p>;
  return (
    <div className="ia-px ia-px--cyan mt-4 inline-flex items-center gap-3 px-4 py-2">
      <span className="ia-pixel text-[11px] text-ia-cyan">Début dans</span>
      <span className="ia-pixel text-2xl tabular-nums text-white">{mmss(reste)}</span>
    </div>
  );
}

function JoinScreen({ state, busy, error, notice, onJoin }: TournamentPlayerScreenProps) {
  const [pseudo, setPseudo] = useState('');
  const smash = state.game === 'smash';
  const [controller, setController] = useState<ControllerKind | null>(null);
  const closed = state.phase === 'final' || state.phase === 'bracket' || (state.phase !== 'registration' && !state.config.lateJoin);
  const started = state.phase !== 'registration';
  const ready = pseudo.trim() !== '' && (!smash || controller !== null);
  const submit = () => {
    if (!ready || busy || closed) return;
    void onJoin(pseudo.trim(), smash ? controller ?? undefined : undefined);
  };
  return (
    <Center>
      <div className="anim-fade-up flex w-full max-w-sm flex-col items-center text-center">
        <p className="flex items-center gap-2">
          <GameGlyph game={state.game} scale={2} />
          <span className="ia-pixel text-[11px] text-ia-cyan">
            Tournoi · {state.formatLabel}
          </span>
        </p>
        <h1 className={`mt-3 text-balance leading-[1.12] ${chromeSize(state.title, ['text-4xl', 'text-3xl', 'text-2xl', 'text-xl'])}`}>
          <Chrome>{state.title}</Chrome>
        </h1>
        <p className="ia-pixel mt-3 text-[11px] text-ia-soft">
          {state.playerCount} inscrit{state.playerCount > 1 ? 's' : ''} · {state.gameLabel}
        </p>
        <MiniCountdown state={state} />
        {notice && <p className="anim-pop ia-px ia-px--amber mt-4 w-full px-4 py-3 text-sm font-semibold text-ia-gold">{notice}</p>}
        {closed ? (
          <p className="ia-px ia-px--plain mt-6 w-full px-4 py-4 text-ia-soft">
            {state.phase === 'final' ? 'Le tournoi est terminé.' : 'Les inscriptions sont fermées.'}
          </p>
        ) : (
          <div className="mt-6 w-full text-left">
            <label htmlFor="pseudo-tournoi" className="ia-pixel mb-2 block text-xs text-ia-pink">
              Ton pseudo
            </label>
            <input
              id="pseudo-tournoi"
              value={pseudo}
              onChange={(e) => setPseudo(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              maxLength={16}
              autoComplete="off"
              autoCapitalize="words"
              className="ia-input ia-clip mb-2 min-h-[60px] text-center text-2xl font-black"
              placeholder="PSEUDO"
            />
            {smash && <ControllerPicker value={controller} onChange={setController} />}
            <p className="mb-4 text-xs leading-snug text-ia-soft">
              {state.format === 'waves'
                ? 'Plusieurs personnes peuvent s’inscrire depuis ce téléphone.'
                : 'Retiens-le bien : c’est ce pseudo que tu taperas sur la table d’échecs. Tu pourras aussi inscrire quelqu’un d’autre ensuite.'}
            </p>
            {error && <p className="anim-shake mb-3 text-center text-sm font-bold text-ia-red">{error}</p>}
            <button type="button" onClick={submit} disabled={busy || !ready} className="ia-btn ia-btn--pink ia-btn--xl ia-pixel w-full text-lg">
              {busy ? '...' : started ? 'Rejoindre le tournoi' : 'Participer'}
            </button>
            {started && <p className="mt-3 text-center text-xs text-ia-soft">Le tournoi a commencé : tu joues dès la prochaine ronde.</p>}
          </div>
        )}
      </div>
    </Center>
  );
}

// ---------------------------------------------------------------------------
// Mon tournoi
// ---------------------------------------------------------------------------

/** Smash : filaire ou sans fil. Un joueur filaire ne joue que sur la console du Salon. */
function ControllerPicker({ value, onChange }: { value: ControllerKind | null; onChange: (v: ControllerKind) => void }) {
  const options: Array<{ v: ControllerKind; label: string }> = [
    { v: 'wireless', label: 'Sans fil' },
    { v: 'wired', label: 'Filaire' },
  ];
  return (
    <div className="mb-3">
      <p className="ia-pixel mb-2 text-xs text-ia-pink">Ta manette</p>
      <div className="grid grid-cols-2 gap-2">
        {options.map((o) => (
          <button
            key={o.v}
            type="button"
            aria-pressed={value === o.v}
            onClick={() => onChange(o.v)}
            className={`ia-btn min-h-[52px] text-base font-black ${value === o.v ? 'ia-btn--cyan' : 'ia-btn--ghost'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-ia-soft">Filaire : tes matchs se jouent sur la console du Salon.</p>
    </div>
  );
}

function ColorBadge({ color }: { color: 'w' | 'b' | null }) {
  if (!color) return null;
  return (
    <span className={`ia-clip ia-clip--sm inline-flex items-center gap-2 px-2.5 py-1 ${color === 'w' ? 'bg-white text-ia-night' : 'bg-ia-night text-white ring-2 ring-inset ring-ia-soft'}`}>
      <Pawn color={color} scale={2} />
      <span className="ia-pixel text-[11px]">{color === 'w' ? 'Blancs' : 'Noirs'}</span>
    </span>
  );
}

function StatsRow({ state, playerId }: { state: TournamentPublicState; playerId: string }) {
  const s = standingOf(state, playerId);
  // en salves, le HUD du haut suffit (points, rang) : la place va à la saisie
  if (!s || state.phase === 'registration' || state.format === 'waves') return null;
  const ranked = hasResults(state);
  const cell = 'ia-px ia-px--deep flex flex-1 flex-col items-center justify-center py-2';
  return (
    <div className="mt-3 flex shrink-0 gap-2">
      <div className={cell}>
        <span className="ia-display text-3xl tabular-nums text-ia-cyan">{fmtScore(s.points)}</span>
        <span className="ia-pixel text-[10px] text-ia-muted">points</span>
      </div>
      <div className={cell}>
        <span className={`ia-display text-3xl ${rankClass(s.rank, ranked)}`}>
          {ranked ? rankText(s.rank) : '-'}
          {ranked && s.tied ? '=' : ''}
        </span>
        <span className="ia-pixel text-[10px] text-ia-muted">sur {state.standings.length}</span>
      </div>
      <div className={cell}>
        <span className="ia-display text-3xl tabular-nums text-white">
          {s.wins}
          <span className="text-ia-muted">-</span>
          {s.draws}
          <span className="text-ia-muted">-</span>
          {s.losses}
        </span>
        <span className="ia-pixel text-[10px] text-ia-muted">V-N-D</span>
      </div>
    </div>
  );
}

/** pseudo exact à taper sur la table, casse conservée */
function ExactPseudo({ children }: { children: React.ReactNode }) {
  return <b className="ia-clip ia-clip--sm mx-0.5 inline-block bg-ia-cyan px-1.5 font-mono text-ia-night">{children}</b>;
}

function MatchInstructions({ state, m, playerId }: { state: TournamentPublicState; m: TMatch; playerId: string }) {
  const opp = opponentOf(m, playerId);
  const oppPseudo = pseudoOf(state, opp);
  const me = pseudoOf(state, playerId);
  const color = myColor(m, playerId);
  const iCountForNothing = m.kind === 'floater' && m.b === playerId;
  const multi = state.config.match.games > 1;
  const myScore = m.a === playerId ? m.score.a : m.score.b;
  const oppScore = m.a === playerId ? m.score.b : m.score.a;
  return (
    <div className="anim-pop ia-px ia-px--cyan ia-glow-cyan px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <p className="ia-pixel text-[11px] text-ia-cyan">
          {roundLabel(state, m.round)} · Match {m.board}
        </p>
        <ColorBadge color={color} />
      </div>
      <p className="ia-pixel mt-3 text-[11px] text-ia-soft">{iCountForNothing ? 'Partie bonus contre' : 'Ton adversaire'}</p>
      <p className="flex min-w-0 items-center gap-3">
        <span className="ia-pixel text-lg italic text-ia-pink" style={{ textShadow: '2px 2px 0 #33e2ff' }}>
          VS
        </span>
        <span className="ia-display truncate text-5xl text-white">{oppPseudo}</span>
      </p>
      {multi && m.games.length > 0 && (
        <p className="ia-pixel mt-1 text-xs text-ia-cyan">
          Score du match : {fmtScore(myScore)} - {fmtScore(oppScore)}
        </p>
      )}
      {m.status === 'playing' ? (
        <p className="ia-pixel mt-3 flex items-center gap-2 text-xs text-ia-mint">
          <span className="ia-blink inline-block h-2 w-2 bg-ia-mint" /> Partie en cours, bonne chance !
        </p>
      ) : color === 'w' ? (
        <p className="mt-3 text-sm leading-relaxed text-white">
          Tu as les blancs : <b>crée la partie</b> sur une table d'échecs avec ton pseudo exact <ExactPseudo>{me}</ExactPseudo>. {oppPseudo} la rejoindra.
        </p>
      ) : (
        <p className="mt-3 text-sm leading-relaxed text-white">
          {oppPseudo} a les blancs et crée la partie : <b>rejoins-la</b> depuis le lobby des échecs avec ton pseudo exact <ExactPseudo>{me}</ExactPseudo>.
        </p>
      )}
      {iCountForNothing && (
        <p className="mt-2 text-xs text-ia-violet">{oppPseudo} était exempt : cette partie ne compte que pour lui, merci de jouer le jeu !</p>
      )}
      {m.kind === 'floater' && m.a === playerId && <p className="mt-2 text-xs text-ia-violet">Partie bonus : elle compte pour toi, pas pour {oppPseudo}.</p>}
    </div>
  );
}

function ResultCard({ state, m, playerId }: { state: TournamentPublicState; m: TMatch; playerId: string }) {
  const out = outcomeFor(m, playerId);
  const pts = pointsFor(m, playerId);
  const round = currentRoundOf(state);
  const done = round ? round.matches.filter((x) => x.status === 'done' || x.status === 'cancelled').length : 0;
  const total = round?.matches.length ?? 0;
  const look =
    out === 'win'
      ? { icon: <Crown scale={4} />, title: 'Victoire !', tone: 'ia-px--gold ia-glow-gold', text: 'text-ia-gold' }
      : out === 'draw'
        ? { icon: <PixelSprite sprite={STAR} scale={4} className="text-ia-amber" />, title: 'Match nul', tone: 'ia-px--amber', text: 'text-ia-amber' }
        : out === 'loss'
          ? { icon: <Invader seed={playerId} scale={4} className="text-ia-soft" />, title: 'Défaite', tone: 'ia-px--plain', text: 'text-white' }
          : out === 'bye'
            ? { icon: <PixelSprite sprite={HOURGLASS} scale={4} className="text-ia-amber" />, title: 'Exempt', tone: 'ia-px--amber', text: 'text-ia-amber' }
            : { icon: <PixelSprite sprite={CROSS} scale={4} className="text-ia-muted" />, title: 'Match annulé', tone: 'ia-px--plain', text: 'text-ia-soft' };
  const countsForMe = m.kind !== 'floater' || m.a === playerId;
  return (
    <div className={`anim-pop ia-px ${look.tone} flex flex-col items-center px-4 py-5 text-center`}>
      {look.icon}
      <p className={`ia-display mt-3 text-5xl ${look.text}`}>{look.title}</p>
      {m.b && m.kind !== 'bye' && <p className="mt-1 text-sm text-ia-soft">contre {pseudoOf(state, opponentOf(m, playerId))}</p>}
      <p className="ia-pixel mt-3 text-sm text-ia-cyan">{countsForMe ? `+${fmtPoints(pts)}` : 'partie bonus, hors classement'}</p>
      {state.phase === 'round' && (
        <p className="ia-pixel mt-3 text-[10px] leading-relaxed text-ia-muted">
          Fin de ronde en attente · {done}/{total} matchs terminés
        </p>
      )}
    </div>
  );
}

function ConfirmSheet({
  text,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  text: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/80 px-4 pb-6">
      <div className="anim-fade-up ia-px ia-px--red w-full max-w-sm px-5 py-5 text-center">
        <p className="ia-pixel text-sm text-ia-red">Attention</p>
        <p className="mt-3 text-balance text-base text-white">{text}</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" onClick={onCancel} className="ia-btn ia-btn--ghost ia-btn--lg">
            Rester
          </button>
          <button type="button" onClick={onConfirm} className="ia-btn ia-btn--red ia-btn--lg">
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function MeTab({
  state,
  playerId,
  status,
  busy,
  error,
  onLeave,
  onRejoin,
  onAdd,
  onClaim,
}: TournamentPlayerScreenProps & { playerId: string; status: string }) {
  const [confirming, setConfirming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [extra, setExtra] = useState('');
  const [extraPad, setExtraPad] = useState<ControllerKind | null>(null);
  const smash = state.game === 'smash';
  const round = currentRoundOf(state);
  const m = state.phase === 'registration' ? null : myCurrentMatch(state, playerId);
  const open = m && (m.status === 'pending' || m.status === 'playing') ? m : null;
  const waiting = state.phase === 'round' && round?.waiting === playerId;
  const s = standingOf(state, playerId);

  let body: React.ReactNode;
  if (status === 'excluded') {
    body = <Message icon={<PixelSprite sprite={CROSS} scale={5} className="text-ia-red" />} title="Tu as été retiré du tournoi" sub="L'animateur t'a retiré. Va le voir si c'est une erreur." />;
  } else if (status === 'left') {
    body = (
      <div className="text-center">
        <Message icon={<PixelSprite sprite={DOOR} scale={5} className="text-ia-soft" />} title="Tu as quitté le tournoi" sub="Tu n'es plus apparié. Tes points restent au classement." />
        <button type="button" disabled={busy} onClick={() => void onRejoin()} className="ia-btn ia-btn--pink ia-btn--xl ia-pixel mt-5 w-full text-base">
          Revenir dans le tournoi
        </button>
      </div>
    );
  } else if (state.phase === 'registration') {
    body = (
      <div className="text-center">
        <Message
          icon={<PixelSprite sprite={CHECK} scale={5} className="text-ia-mint" />}
          title="Tu es inscrit !"
          sub={
            state.format === 'waves'
              ? 'Les groupes de la première salve seront tirés à la fin du compte à rebours.'
              : 'Les matchs de la ronde 1 seront tirés au sort à la fin du compte à rebours.'
          }
        />
        <MiniCountdown state={state} />
        <p className="ia-px ia-px--deep mt-4 px-3 py-2 text-xs text-ia-soft">{formatSummary(state)}</p>
      </div>
    );
  } else if (state.phase === 'final') {
    body = (
      <div className="text-center">
        <Message
          icon={<Trophy scale={3} />}
          title={s ? `Tu termines ${rankLabel(s.rank)} sur ${state.standings.length}` : 'Tournoi terminé'}
          sub={s ? `${fmtPoints(s.points)} · merci d'avoir joué !` : "Merci d'avoir joué !"}
        />
        <Podium state={state} />
      </div>
    );
  } else if (state.format === 'waves') {
    body = <WaveMe state={state} playerId={playerId} busy={busy} onClaim={onClaim} />;
  } else if (waiting) {
    body = (
      <Message
        icon={<PixelSprite sprite={HOURGLASS} scale={5} className="text-ia-violet" />}
        title="Tu es exempt pour l'instant"
        sub="Dès qu'un match de la ronde se termine, un de ses joueurs t'est attribué. Reste dans le coin !"
      />
    );
  } else if (open) {
    body = <MatchInstructions state={state} m={open} playerId={playerId} />;
  } else if (m) {
    body = <ResultCard state={state} m={m} playerId={playerId} />;
  } else {
    body = (
      <Message
        icon={<PixelSprite sprite={HOURGLASS} scale={5} className="text-ia-cyan" />}
        title={`Tu joues dès la ${round ? `ronde ${round.number + 1}` : 'prochaine ronde'}`}
        sub="Tu es arrivé en cours de ronde : tu seras apparié au prochain tirage."
      />
    );
  }

  const leaveWarning =
    state.format === 'waves' && state.phase !== 'bracket'
      ? 'Tu seras supprimé du tournoi : ton pseudo et tes points disparaissent du classement.'
      : open && open.status === 'pending'
      ? `Tu as un match à jouer contre ${pseudoOf(state, opponentOf(open, playerId))} : si tu quittes maintenant, tu perds ce match par forfait.`
      : open && open.status === 'playing'
        ? 'Ta partie en cours comptera, puis tu ne seras plus apparié.'
        : 'Tu ne seras plus apparié aux prochaines rondes. Tes points restent au classement.';

  const canAdd = status === 'active' && state.phase !== 'final' && state.phase !== 'bracket' && onAdd && (state.phase === 'registration' || state.config.lateJoin) && !adding;
  const canLeave = status === 'active' && state.phase !== 'final';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col justify-center">{body}</div>
      <StatsRow state={state} playerId={playerId} />
      {error && <p className="mt-2 text-center text-sm font-bold text-ia-red">{error}</p>}
      {adding && onAdd && smash && (
        <div className="mt-2">
          <ControllerPicker value={extraPad} onChange={setExtraPad} />
        </div>
      )}
      {adding && onAdd && (
        <div className="mt-2 flex gap-2">
          <input
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            maxLength={16}
            placeholder="Autre pseudo"
            className="ia-input ia-clip min-h-[52px] flex-1 font-bold"
          />
          <button
            type="button"
            disabled={busy || !extra.trim() || (smash && !extraPad)}
            onClick={() => {
              const name = extra.trim();
              if (!name || (smash && !extraPad)) return;
              setExtra('');
              setExtraPad(null);
              setAdding(false);
              void onAdd(name, smash ? extraPad ?? undefined : undefined);
            }}
            className="ia-btn ia-btn--cyan min-h-[52px] px-5"
          >
            OK
          </button>
        </div>
      )}
      {(canAdd || canLeave) && (
        <div className="mt-3 flex shrink-0 gap-2">
          {canAdd && (
            <button type="button" onClick={() => setAdding(true)} className="ia-btn ia-btn--ghost min-h-[48px] flex-1 whitespace-nowrap px-2 text-[13px]">
              + Ajouter une personne
            </button>
          )}
          {canLeave && (
            <button type="button" onClick={() => setConfirming(true)} className="ia-btn ia-btn--ghost-red min-h-[48px] flex-1 whitespace-nowrap px-2 text-[13px]">
              {state.phase === 'registration' ? 'Me désinscrire' : 'Quitter le tournoi'}
            </button>
          )}
        </div>
      )}
      {confirming && (
        <ConfirmSheet
          text={state.phase === 'registration' ? 'Te désinscrire du tournoi ?' : leaveWarning}
          confirmLabel={state.phase === 'registration' ? 'Me désinscrire' : 'Quitter'}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void onLeave();
          }}
        />
      )}
    </div>
  );
}

function Message({ icon, title, sub }: { icon: React.ReactNode; title: string; sub?: string }) {
  return (
    <div className="anim-fade-up flex flex-col items-center text-center">
      <div className="mb-4">{icon}</div>
      <h2 className="ia-display text-balance text-4xl text-white">{title}</h2>
      {sub && <p className="mt-2 text-balance text-sm leading-snug text-ia-soft">{sub}</p>}
    </div>
  );
}

function Podium({ state }: { state: TournamentPublicState }) {
  const top = state.standings.filter((s) => s.status !== 'excluded').slice(0, 3);
  const metals = ['gold', 'silver', 'bronze'] as const;
  return (
    <div className="mt-5 space-y-1.5">
      {top.map((s, i) => (
        <div key={s.playerId} className={`ia-px flex items-center gap-3 px-3 py-2 ${i === 0 ? 'ia-px--gold' : i === 1 ? 'ia-px--silver' : 'ia-px--amber'}`}>
          <Trophy scale={1} metal={metals[i]} />
          <span className={`ia-pixel w-9 text-left text-sm ${rankClass(i + 1)}`}>{rankText(i + 1)}</span>
          <span className="ia-display min-w-0 flex-1 truncate text-left text-3xl text-white">{s.pseudo}</span>
          <span className="ia-display text-3xl tabular-nums text-ia-cyan">{fmtScore(s.points)}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Classement / mes matchs
// ---------------------------------------------------------------------------

function TabTitle({ icon, children }: { icon: Sprite; children: React.ReactNode }) {
  return (
    <h2 className="mb-2.5 flex shrink-0 items-center gap-2.5">
      <PixelSprite sprite={icon} scale={2} className="text-ia-gold" />
      <span className="ia-pixel text-base text-white">{children}</span>
    </h2>
  );
}

/**
 * Classement COMPLET, à jour en direct (pendant une salve aussi) : la liste
 * défile et s'ouvre centrée sur la ligne du joueur. En salves, un repère
 * marque la limite de la phase finale (top 8, ou 4) tant qu'elle n'est pas
 * lancée.
 */
function StandingsTab({ state, playerId }: { state: TournamentPublicState; playerId: string }) {
  const list = state.standings;
  const ranked = hasResults(state);
  const scroller = useRef<HTMLDivElement>(null);
  const meRow = useRef<HTMLDivElement>(null);
  // une seule fois à l'ouverture de l'onglet : ensuite le joueur défile librement
  useLayoutEffect(() => {
    const box = scroller.current;
    const me = meRow.current;
    if (!box || !me) return;
    const boxRect = box.getBoundingClientRect();
    const meRect = me.getBoundingClientRect();
    box.scrollTop += meRect.top - boxRect.top - box.clientHeight / 2 + meRect.height / 2;
  }, []);
  const actives = list.filter((s) => s.status === 'active');
  const cutSize =
    state.format === 'waves' && ['wave', 'wave_done', 'barrage'].includes(state.phase) && ranked
      ? qualifyCountFor(state.game, actives.length)
      : 0;
  // dernier qualifié : le n-ième joueur encore en lice, dans l'ordre du classement
  const cutAfter = cutSize > 0 && actives.length > cutSize ? actives[cutSize - 1].playerId : null;
  const row = (s: (typeof state.standings)[number], highlight: boolean) => (
    <div
      key={s.playerId}
      ref={highlight ? meRow : undefined}
      className={`ia-px flex items-center gap-2 px-2.5 py-1 ${highlight ? 'ia-px--pink' : s.rank <= 3 && ranked ? (s.rank === 1 ? 'ia-px--gold' : s.rank === 2 ? 'ia-px--silver' : 'ia-px--amber') : 'ia-px--deep'} ${
        s.status !== 'active' ? 'opacity-50' : ''
      }`}
    >
      <span className="w-3 shrink-0">{highlight && <PixelSprite sprite={CURSOR} scale={2} className="text-ia-pink" />}</span>
      <span className={`ia-pixel w-10 shrink-0 text-right text-sm ${rankClass(s.rank, ranked)}`}>
        {ranked ? rankText(s.rank) : '-'}
        {ranked && s.tied ? '=' : ''}
      </span>
      <span className="flex w-7 shrink-0 justify-center">
        {ranked && s.rank === 1 ? <Crown scale={2} /> : <Invader seed={s.playerId} scale={2} className={invaderTone(s.playerId)} />}
      </span>
      <span className="ia-display min-w-0 flex-1 truncate text-[1.4rem] leading-tight text-white">{s.pseudo}</span>
      {state.format !== 'waves' && (
        <span className="ia-pixel text-[10px] tabular-nums text-ia-muted">
          {s.wins}-{s.draws}-{s.losses}
        </span>
      )}
      <span className="ia-display w-9 text-right text-[1.4rem] leading-tight tabular-nums text-ia-cyan">{fmtScore(s.points)}</span>
    </div>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TabTitle icon={CUP}>Classement</TabTitle>
      {list.length === 0 || state.phase === 'registration' ? (
        <p className="text-sm text-ia-soft">Le classement s'affiche après la première ronde.</p>
      ) : (
        <div ref={scroller} className="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-1 pb-2">
          {list.map((s) => (
            <Fragment key={s.playerId}>
              {row(s, s.playerId === playerId)}
              {s.playerId === cutAfter && (
                <p className="ia-pixel flex items-center gap-2 py-1 text-[10px] text-ia-gold">
                  <span className="h-px flex-1 border-t-2 border-dashed border-ia-gold/60" />
                  Top {cutSize} : phase finale
                  <span className="h-px flex-1 border-t-2 border-dashed border-ia-gold/60" />
                </p>
              )}
            </Fragment>
          ))}
        </div>
      )}
      {/* le Buchholz ne départage que les rondes suisses */}
      {state.format !== 'waves' && (
        <p className="mt-auto shrink-0 pt-2 text-center text-[11px] text-ia-muted">Départage : Buchholz (points des adversaires), puis victoires</p>
      )}
    </div>
  );
}

function WaveMe({
  state,
  playerId,
  busy,
  onClaim,
}: {
  state: TournamentPublicState;
  playerId: string;
  busy: boolean;
  onClaim?: TournamentPlayerScreenProps['onClaim'];
}) {
  const wave = state.waves[state.waves.length - 1];
  if (state.phase === 'bracket' && state.bracket) {
    const mine = [...state.bracket.matches].reverse().find((m) => m.playerIds.includes(playerId));
    if (mine && mine.playerIds.length >= 2 && !mine.places) {
      return (
        <ClaimForm
          state={state}
          playerId={playerId}
          title={mine.label}
          ids={mine.playerIds}
          claims={mine.claims}
          mode={state.game === 'smash' ? 'score' : 'places'}
          busy={busy}
          onSubmit={(places, loserGames) => onClaim?.({ kind: 'match', targetId: mine.id, places, loserGames })}
        />
      );
    }
    if (mine?.places) {
      const place = mine.places.indexOf(playerId) + 1;
      const score = mine.loserGames !== null ? ` · 3-${mine.loserGames}` : '';
      return (
        <Message
          icon={place === 1 ? <PixelSprite sprite={CHECK} scale={5} className="text-ia-mint" /> : <PixelSprite sprite={CROSS} scale={5} className="text-ia-red" />}
          title={place === 1 ? 'Tu passes' : 'Éliminé'}
          sub={`${mine.label}${score}`}
        />
      );
    }
    return <Message icon={<PixelSprite sprite={HOURGLASS} scale={5} className="text-ia-cyan" />} title="Phase finale" sub="Ton match s’affiche dès qu’il est connu." />;
  }
  if (!wave) return <Message icon={<PixelSprite sprite={HOURGLASS} scale={5} className="text-ia-cyan" />} title="En attente de la prochaine salve" />;
  if (wave.sitOuts.includes(playerId)) {
    const given = wave.sitOutPoints?.[playerId];
    return (
      <Message
        icon={<PixelSprite sprite={HOURGLASS} scale={5} className="text-ia-muted" />}
        title="Tu ne joues pas cette salve"
        sub={
          typeof given === 'number'
            ? `Tu joues la suivante. L'animateur te donne ${given} pt${given > 1 ? 's' : ''} pour celle-ci.`
            : 'Tu joues la suivante. L’animateur peut te donner des points pour celle-ci.'
        }
      />
    );
  }

  const group = wave.groups.find((g) => g.playerIds.includes(playerId));
  if (!group) return <Message icon={<PixelSprite sprite={HOURGLASS} scale={5} className="text-ia-cyan" />} title="Tu joues à la prochaine salve" sub="Tu es arrivé après le tirage." />;
  const names = group.playerIds.map((id) => pseudoOf(state, id)).join(', ');
  const where = stationLabel(group);
  if (group.places) {
    const scores = group.scores;
    // à égalité de points, même place
    const place = scores
      ? 1 + group.playerIds.filter((id) => (scores[id] ?? 0) > (scores[playerId] ?? 0)).length
      : group.places.indexOf(playerId) + 1;
    const pts = group.counts ? `${group.points[playerId] ?? 0} pts` : 'Hors classement de poule';
    return <Message icon={place === 1 ? <Crown scale={4} /> : <PixelSprite sprite={CHECK} scale={5} className="text-ia-mint" />} title={`Tu finis ${place}${place === 1 ? 'er' : 'e'}`} sub={pts} />;
  }
  if (group.status === 'queued') {
    return (
      <Message
        icon={<PixelSprite sprite={HOURGLASS} scale={5} className="text-ia-amber" />}
        title={where ? `Match ${groupName(group)} en file` : 'Ton groupe est en file'}
        sub={where ? `${where} · ${names}` : names}
      />
    );
  }
  if (group.counts) {
    const max = poolMaxFor(state.game, state.config.poolMaxPoints);
    return (
      <WithStation group={group}>
      <ClaimForm
        state={state}
        playerId={playerId}
        title={state.game === 'smash' ? 'Points du match' : 'Points de la salve'}
        ids={group.playerIds}
        claims={group.claims}
        mode="points"
        max={max}
        busy={busy}
        onSubmit={(places, loserGames, scores) => onClaim?.({ kind: 'group', targetId: group.id, places, scores, loserGames })}
      />
      </WithStation>
    );
  }
  // barrage : toujours l'ordre d'arrivée (ou le vainqueur en Smash)
  const smashDuel = state.game === 'smash' && group.playerIds.length === 2;
  return (
    <WithStation group={group}>
    <ClaimForm
      state={state}
      playerId={playerId}
      title={smashDuel ? 'Qui a gagné ?' : 'Ordre d’arrivée'}
      ids={group.playerIds}
      claims={group.claims}
      mode={smashDuel ? 'winner' : 'places'}
      busy={busy}
      onSubmit={(places, loserGames) => onClaim?.({ kind: 'group', targetId: group.id, places, loserGames })}
    />
    </WithStation>
  );
}

/** Smash : « Match B2 · Console Salon » au-dessus du formulaire du match en cours */
function WithStation({ group, children }: { group: TWaveGroup; children: React.ReactNode }) {
  const where = stationLabel(group);
  if (!where) return <>{children}</>;
  return (
    <div className="flex min-h-0 flex-col">
      <p className="ia-px ia-px--cyan mb-2 flex shrink-0 items-center justify-between gap-2 px-3 py-1.5">
        <span className="ia-pixel text-xs text-white">Match {groupName(group)}</span>
        <span className="ia-pixel text-xs text-ia-cyan">{where}</span>
      </p>
      {children}
    </div>
  );
}

function claimSignature(claim: Pick<TClaim, 'places' | 'loserGames' | 'scores'>): string {
  const scores = claim.scores
    ? Object.keys(claim.scores)
        .sort()
        .map((id) => `${id}=${claim.scores?.[id]}`)
        .join(',')
    : '';
  return `${claim.loserGames ?? ''}:${claim.places.join(',')}:${scores}`;
}

function claimText(state: TournamentPublicState, claim: TClaim): string {
  const scores = claim.scores;
  if (scores) return claim.places.map((id) => `${pseudoOf(state, id)} ${scores[id] ?? 0}`).join(' · ');
  if (claim.loserGames !== null) return `${pseudoOf(state, claim.places[0])} gagne 3-${claim.loserGames}`;
  if (claim.places.length === 2) return `${pseudoOf(state, claim.places[0])} gagne`;
  return claim.places.map((id, i) => `${i + 1}. ${pseudoOf(state, id)}`).join(' · ');
}

function ClaimForm({
  state,
  playerId,
  title,
  ids,
  claims,
  mode,
  max = 30,
  busy,
  onSubmit,
}: {
  state: TournamentPublicState;
  playerId: string;
  title: string;
  ids: string[];
  claims: TClaim[];
  /** points : poule (chacun ses points) ; places / winner : barrage ; score : 3-x du tableau Smash */
  mode: 'places' | 'winner' | 'score' | 'points';
  /** mode points : maximum par joueur */
  max?: number;
  busy: boolean;
  onSubmit: (places: string[], loserGames: 0 | 1 | 2 | null, scores?: Record<string, number>) => void | Promise<void>;
}) {
  const mine = [...(claims ?? [])].reverse().find((c) => c.playerId === playerId) ?? null;
  const conflict = (claims ?? []).length >= 2 && (claims ?? []).some((c) => claimSignature(c) !== claimSignature(claims[0]));
  const [editing, setEditing] = useState(!mine);
  const [order, setOrder] = useState<string[]>([]);
  const [winner, setWinner] = useState<string | null>(null);
  const [sent, setSent] = useState<TClaim | null>(null);
  const shown = mine ?? sent;

  const send = (places: string[], loserGames: 0 | 1 | 2 | null, scores?: Record<string, number>) => {
    setSent({ playerId, places, scores: scores ?? null, loserGames, at: Date.now() });
    setEditing(false);
    setOrder([]);
    setWinner(null);
    void onSubmit(places, loserGames, scores);
  };

  if (shown && !editing) {
    return (
      <div className={`ia-px ${conflict ? 'ia-px--amber' : 'ia-px--violet'} flex flex-col items-center px-4 py-5 text-center`}>
        <p className="ia-pixel text-[11px] text-ia-soft">{title} · ta proposition</p>
        <p className="ia-display mt-3 text-balance text-3xl text-white">{claimText(state, shown)}</p>
        <p className="ia-pixel ia-blink mt-3 text-[11px] text-ia-cyan">En attente de l’animateur</p>
        <p className="mt-1 text-xs text-ia-soft">Lui seul valide.</p>
        {conflict && <p className="mt-2 text-sm font-bold text-ia-gold">Les saisies ne concordent pas. L’animateur tranche.</p>}
        <button type="button" onClick={() => setEditing(true)} className="ia-btn ia-btn--ghost mt-4 min-h-[48px] px-6 text-sm">
          Modifier
        </button>
      </div>
    );
  }

  if (mode === 'points') {
    return (
      <PointsForm
        state={state}
        playerId={playerId}
        title={title}
        ids={ids}
        max={max}
        busy={busy}
        initial={shown?.scores ?? null}
        onSend={(scores) => {
          // le meilleur d'abord ; à égalité, l'ordre du groupe (comme le serveur)
          const places = [...ids].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0) || ids.indexOf(a) - ids.indexOf(b));
          send(places, null, scores);
        }}
      />
    );
  }

  const left = ids.filter((id) => !order.includes(id));
  return (
    <div>
      <p className="ia-pixel text-center text-sm text-ia-cyan">{title}</p>
      <p className="mb-2 mt-1 text-center text-[11px] text-ia-soft">Tu ne saisis que pour toi. L’animateur valide.</p>
      {mode === 'places' ? (
        <>
          {/* emplacements du podium : on touche les pseudos dans l'ordre d'arrivée */}
          <ol className="mb-3 space-y-1">
            {ids.map((_, i) => {
              const id = order[i];
              return (
                <li key={i} className={`ia-px flex min-h-[34px] items-center gap-3 px-3 ${id ? (i === 0 ? 'ia-px--gold' : 'ia-px--plain') : 'ia-px--deep'}`}>
                  <span className={`ia-pixel w-9 text-sm ${rankClass(i + 1)}`}>{rankText(i + 1)}</span>
                  {id ? (
                    <span className="ia-display truncate text-2xl text-white">{pseudoOf(state, id)}</span>
                  ) : (
                    <span className={`ia-pixel text-[10px] text-ia-muted ${i === order.length ? 'ia-blink' : ''}`}>{i === order.length ? 'Touche un pseudo' : '...'}</span>
                  )}
                </li>
              );
            })}
          </ol>
          {left.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {left.map((id) => (
                <button key={id} type="button" disabled={busy} onClick={() => setOrder([...order, id])} className="ia-btn ia-btn--ghost min-h-[52px] truncate px-2 text-lg">
                  {pseudoOf(state, id)}
                </button>
              ))}
            </div>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy || order.length === 0} onClick={() => setOrder([])} className="ia-btn ia-btn--ghost min-h-[52px] text-sm">
              Recommencer
            </button>
            <button type="button" disabled={busy || order.length !== ids.length} onClick={() => send(order, null)} className="ia-btn ia-btn--pink ia-pixel min-h-[52px] text-sm">
              Envoyer
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
            {ids.slice(0, 2).map((id, i) => (
              <Fragment key={id}>
                {i === 1 && (
                  <span className="ia-pixel text-lg italic text-ia-pink" style={{ textShadow: '2px 2px 0 #33e2ff' }}>
                    VS
                  </span>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setWinner(id)}
                  className={`ia-btn min-h-[84px] flex-col gap-1 px-2 ${winner === id ? 'ia-btn--gold' : 'ia-btn--ghost'}`}
                >
                  {winner === id && <Crown scale={2} />}
                  <span className="ia-display max-w-full truncate text-3xl">{pseudoOf(state, id)}</span>
                </button>
              </Fragment>
            ))}
          </div>
          {mode === 'winner' && (
            <button
              type="button"
              disabled={busy || !winner}
              onClick={() => {
                if (!winner) return;
                const other = ids.find((id) => id !== winner) ?? winner;
                send([winner, other], null);
              }}
              className="ia-btn ia-btn--pink ia-btn--lg ia-pixel mt-3 w-full text-sm"
            >
              {winner ? `${pseudoOf(state, winner)} gagne · envoyer` : 'Touche le gagnant'}
            </button>
          )}
          {mode === 'score' && !winner && <p className="ia-pixel mt-3 text-center text-[11px] text-ia-muted">Touche le gagnant, puis le score</p>}
          {mode === 'score' && winner && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {([0, 1, 2] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const other = ids.find((id) => id !== winner) ?? winner;
                    send([winner, other], n);
                  }}
                  className="ia-btn ia-btn--pink ia-pixel min-h-[60px] text-xl"
                >
                  3-{n}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Points de la poule : une ligne par joueur du groupe, le sien en premier.
 * Jusqu'à 5 points, des boutons 0, 1, 2... (Smash) ; au-delà, un champ
 * numérique avec - et + (Mario Kart, 0 à 30).
 */
function PointsForm({
  state,
  playerId,
  title,
  ids,
  max,
  busy,
  initial,
  onSend,
}: {
  state: TournamentPublicState;
  playerId: string;
  title: string;
  ids: string[];
  max: number;
  busy: boolean;
  initial: Record<string, number> | null;
  onSend: (scores: Record<string, number>) => void;
}) {
  const rows = [...ids].sort((a, b) => Number(b === playerId) - Number(a === playerId));
  const [values, setValues] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(ids.map((id) => [id, typeof initial?.[id] === 'number' ? initial[id] : null])),
  );
  const set = (id: string, v: number | null) => setValues((cur) => ({ ...cur, [id]: v === null ? null : Math.max(0, Math.min(max, v)) }));
  const complete = ids.every((id) => typeof values[id] === 'number');
  const buttons = max <= 5;
  return (
    <div>
      <p className="ia-pixel text-center text-sm text-ia-cyan">{title}</p>
      <p className="mb-3 mt-1 text-center text-[11px] text-ia-soft">De 0 à {max} pour chacun. L’animateur valide.</p>
      <ul className="space-y-2">
        {rows.map((id) => {
          const v = values[id];
          const me = id === playerId;
          return (
            <li key={id} className={`ia-px ${me ? 'ia-px--violet' : 'ia-px--plain'} px-3 py-2`}>
              <div className={`flex items-center gap-2 ${buttons ? 'mb-2' : ''}`}>
                <span className="ia-display min-w-0 flex-1 truncate text-2xl text-white">{pseudoOf(state, id)}</span>
                {me && <span className="ia-pixel shrink-0 text-[10px] text-ia-cyan">Toi</span>}
                {!buttons && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Un point de moins pour ${pseudoOf(state, id)}`}
                      disabled={busy || !v}
                      onClick={() => set(id, (v ?? 0) - 1)}
                      className="ia-btn ia-btn--ghost ia-pixel h-12 w-12 text-xl"
                    >
                      -
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label={`Points de ${pseudoOf(state, id)}`}
                      value={v === null || v === undefined ? '' : String(v)}
                      placeholder="--"
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
                        set(id, raw === '' ? null : Number(raw));
                      }}
                      className="ia-input ia-clip ia-display h-12 w-16 text-center text-3xl"
                    />
                    <button
                      type="button"
                      aria-label={`Un point de plus pour ${pseudoOf(state, id)}`}
                      disabled={busy || v === max}
                      onClick={() => set(id, (v ?? -1) + 1)}
                      className="ia-btn ia-btn--ghost ia-pixel h-12 w-12 text-xl"
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
              {buttons && (
                <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${max + 1}, minmax(0, 1fr))` }}>
                  {Array.from({ length: max + 1 }, (_, n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={busy}
                      onClick={() => set(id, n)}
                      className={`ia-btn ia-pixel min-h-[48px] text-xl ${v === n ? 'ia-btn--gold' : 'ia-btn--ghost'}`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        disabled={busy || !complete}
        onClick={() => onSend(Object.fromEntries(ids.map((id) => [id, values[id] ?? 0])))}
        className="ia-btn ia-btn--pink ia-btn--lg ia-pixel mt-3 w-full text-sm"
      >
        {complete ? 'Envoyer' : 'Points de chacun'}
      </button>
    </div>
  );
}

function MatchesTab({ state, playerId }: { state: TournamentPublicState; playerId: string }) {
  if (state.format === 'waves') {
    const rows = state.waves.flatMap((w) =>
      w.groups
        .filter((g) => g.playerIds.includes(playerId))
        .map((g) => ({ wave: w, group: g })),
    );
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <TabTitle icon={LIST}>Mes matchs</TabTitle>
        {rows.length === 0 ? (
          <p className="text-sm text-ia-soft">Aucun match pour l’instant.</p>
        ) : (
          <div className="space-y-1.5">
            {rows.slice(-8).map(({ wave, group }) => {
              const place = group.places ? group.places.indexOf(playerId) + 1 : 0;
              const pts = group.scores?.[playerId];
              return (
                <div key={group.id} className="ia-px ia-px--deep flex items-center gap-3 px-3 py-2">
                  <span className="ia-pixel w-16 shrink-0 text-[11px] text-ia-muted">
                    {wave.kind === 'barrage' ? 'Barrage' : `Salve ${wave.number}`}
                    {group.station && <span className="block text-ia-cyan">{groupName(group)}</span>}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-ia-soft">{group.playerIds.filter((id) => id !== playerId).map((id) => pseudoOf(state, id)).join(', ')}</span>
                  {/* poule saisie en points : les points de la salve, sinon la place */}
                  <span className={`ia-pixel text-xs ${group.status === 'queued' ? 'text-ia-amber' : typeof pts === 'number' ? 'text-ia-cyan' : place ? rankClass(place) : 'text-ia-cyan'}`}>
                    {group.status === 'queued' ? 'en file' : typeof pts === 'number' ? `${pts} pts` : place ? rankText(place) : 'à jouer'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }
  const matches = myMatches(state, playerId).slice(-8);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TabTitle icon={LIST}>Mes matchs</TabTitle>
      {matches.length === 0 ? (
        <p className="text-sm text-ia-soft">Aucun match joué pour l'instant.</p>
      ) : (
        <div className="space-y-1.5">
          {matches.map((m) => {
            const out = outcomeFor(m, playerId);
            const counts = m.kind !== 'floater' || m.a === playerId;
            const label =
              m.status === 'pending'
                ? 'à jouer'
                : m.status === 'playing'
                  ? 'en cours'
                  : out === 'win'
                    ? 'victoire'
                    : out === 'draw'
                      ? 'nul'
                      : out === 'loss'
                        ? 'défaite'
                        : out === 'bye'
                          ? 'exempt'
                          : 'annulé';
            const tone =
              out === 'win'
                ? 'text-ia-mint'
                : out === 'draw' || out === 'bye'
                  ? 'text-ia-amber'
                  : out === 'loss'
                    ? 'text-ia-muted'
                    : 'text-ia-cyan';
            return (
              <div key={m.id} className={`ia-px flex items-center gap-3 px-3 py-2 ${out === 'win' ? 'ia-px--mint' : 'ia-px--deep'}`}>
                <span className="ia-pixel w-7 shrink-0 text-center text-xs text-ia-muted">R{m.round}</span>
                <span className="ia-display min-w-0 flex-1 truncate text-2xl text-white">
                  {m.kind === 'bye' ? 'Exempt' : pseudoOf(state, opponentOf(m, playerId))}
                  {m.kind === 'floater' && <span className="ia-pixel ml-2 text-[10px] text-ia-violet">bonus</span>}
                </span>
                <span className={`ia-pixel text-[11px] ${tone}`}>{label}</span>
                <span className="ia-display w-10 text-right text-2xl tabular-nums text-ia-cyan">{m.status === 'done' && counts ? `+${fmtScore(pointsFor(m, playerId))}` : ''}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EndedScreen({ state, playerId }: { state: TournamentPublicState; playerId: string | null }) {
  const s = playerId ? standingOf(state, playerId) : null;
  return (
    <Center>
      <div className="anim-pop flex w-full max-w-sm flex-col items-center text-center">
        <div className="ia-float">
          <Trophy scale={4} />
        </div>
        <h2 className={`mt-4 text-balance leading-[1.15] ${chromeSize(state.title, ['text-3xl', 'text-2xl', 'text-xl', 'text-lg'])}`}>
          <Chrome>{state.title}</Chrome>
        </h2>
        <p className="ia-pixel mt-2 text-xs text-ia-soft">Tournoi terminé</p>
        {s && (
          <div className="ia-px ia-px--pink mt-5 flex w-full items-center justify-between px-5 py-3">
            <span className="ia-pixel text-[11px] text-ia-soft">Ton résultat</span>
            <span className={`ia-display text-4xl ${rankClass(s.rank)}`}>{rankLabel(s.rank)}</span>
            <span className="ia-display text-3xl text-ia-cyan">{fmtPoints(s.points)}</span>
          </div>
        )}
        <div className="w-full">
          <Podium state={state} />
        </div>
        <p className="mt-6 text-sm text-ia-soft">Merci d'avoir joué, à très vite au Invader !</p>
      </div>
    </Center>
  );
}
