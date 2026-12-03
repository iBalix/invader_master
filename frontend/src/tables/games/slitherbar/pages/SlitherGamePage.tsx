/**
 * Page de partie Slither Bar : l'arène plein écran (1920x1080), et ses
 * calques :
 *   - haut gauche : Quitter, score / rang / éliminations ;
 *   - haut droit : Top 5 de l'arène en direct ;
 *   - bas gauche : bouton BOOST ; bas droit : radar (mini-carte) ;
 *   - centre : panneau « prêt », « mort » ou « spectateur » quand on n'a pas
 *     de serpent en vie (l'arène continue de tourner derrière).
 *
 * Réseau : le cycle de vie passe par le REST (reprise de place par jeton,
 * départ, invitation) ; la partie par le WebSocket (engine/net.ts). Le rendu
 * et les commandes vivent hors React (requestAnimationFrame) : React ne
 * redessine que le HUD, quelques fois par seconde.
 *
 * Options : ?debug=1 (images par seconde), ?perf=lite (30 i/s).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LogOut, WifiOff } from 'lucide-react';
import RetroLoader from '../../../components/ui/RetroLoader';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import { useInactivity } from '../../../hooks/useInactivity';
import { usePerfMode } from '../../../hooks/usePerfMode';
import { useRealtimeTopic } from '../../../hooks/useRealtimeTopic';
import { useT } from '../../../i18n/useT';
import { SLITHER_GOLD, SLITHER_RED } from '../art/palette';
import ArenaPanel, { type PanelMode } from '../components/ArenaPanel';
import BoostButton from '../components/BoostButton';
import EnterArenaModal from '../components/EnterArenaModal';
import LiveTop from '../components/LiveTop';
import SlitherNotice from '../components/SlitherNotice';
import { SlitherInput } from '../engine/input';
import { SlitherNet, type NetStatus, type RosterInfo } from '../engine/net';
import { Minimap, SlitherRenderer, VIEW_H, VIEW_W } from '../engine/renderer';
import {
  clearSlitherIdentity,
  getLastSkin,
  getSlitherIdentity,
  saveLastPseudo,
  saveLastSkin,
  saveSlitherIdentity,
} from '../lib/identity';
import { slitherApi, slitherErrorKey, slitherWsUrl } from '../lib/slitherApi';
import type { CreateSlitherInput, SlitherPublicState, WsDeath, WsMe, WsRecord } from '../lib/slitherTypes';
import { SL } from '../sim/slitherShared';

const LOBBY_PATH = '/table/games/slitherbar';
const MINIMAP_SIZE = 250;
const MINIMAP_EVERY_MS = 250;
const HUD_EVERY_MS = 220;
const STATE_POLL_MS = 6_000;
/** un peu plus que le délai serveur (RESPAWN_DELAY_MS) : le bouton ne ment pas */
const RESPAWN_UI_MS = 1_400;
const INVITE_COOLDOWN_MS = 45_000;
const END_REDIRECT_MS = 6_000;
const QUIT_CONFIRM_MS = 3_000;

interface Hud {
  me: WsMe | null;
  top: Array<[string, number]>;
  alive: number;
  fps: number;
}

function httpStatus(err: unknown): number | undefined {
  return (err as { response?: { status?: number } }).response?.status;
}

function QuitButton({ alive, onQuit }: { alive: boolean; onQuit: () => void }) {
  const t = useT();
  const [armed, setArmed] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );
  return (
    <button
      type="button"
      data-slither-ui
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => {
        if (!alive || armed) {
          onQuit();
          return;
        }
        setArmed(true);
        timer.current = window.setTimeout(() => setArmed(false), QUIT_CONFIRM_MS);
      }}
      className="pointer-events-auto flex h-[72px] items-center gap-3 rounded-2xl border-2 px-6 text-[22px] font-bold uppercase active:scale-95"
      style={{
        borderColor: armed ? SLITHER_RED : 'rgba(255,255,255,0.22)',
        color: armed ? SLITHER_RED : 'rgba(255,255,255,0.8)',
        background: armed ? `${SLITHER_RED}1A` : 'rgba(0,0,0,0.45)',
      }}
    >
      <LogOut className="h-6 w-6" />
      {armed ? t('table.slither.quitConfirm', 'Toucher encore pour quitter') : t('table.slither.quit', 'Quitter')}
    </button>
  );
}

export default function SlitherGamePage() {
  const { sessionId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const debug = searchParams.get('debug') === '1';
  const navigate = useNavigate();
  const t = useT();
  const perf = usePerfMode();

  const [token, setToken] = useState<string | null>(() => getSlitherIdentity(sessionId)?.playerToken ?? null);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<SlitherPublicState | null>(null);
  const [skin, setSkin] = useState<number>(() => getLastSkin());
  const [hud, setHud] = useState<Hud>({ me: null, top: [], alive: 0, fps: 0 });
  const [roster, setRoster] = useState<Map<string, RosterInfo>>(new Map());
  const [netStatus, setNetStatus] = useState<NetStatus>('connecting');
  const [death, setDeath] = useState<WsDeath | null>(null);
  const [record, setRecord] = useState<WsRecord | null>(null);
  const [canRespawn, setCanRespawn] = useState(true);
  const [spawning, setSpawning] = useState(false);
  const [boostDown, setBoostDown] = useState(false);
  const [closed, setClosed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inviteAt, setInviteAt] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const netRef = useRef<SlitherNet | null>(null);
  const inputRef = useRef<SlitherInput | null>(null);
  const aliveRef = useRef(false);
  const playRef = useRef<() => void>(() => undefined);
  const versionRef = useRef(0);
  const noticeTimer = useRef<number | null>(null);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 3_000);
  }, []);

  const applyState = useCallback((next: SlitherPublicState) => {
    if (next.v < versionRef.current) return;
    versionRef.current = next.v;
    setState(next);
    if (next.ended) setClosed(true);
  }, []);

  // --- reprise de place par jeton, ou spectateur -----------------------------
  useEffect(() => {
    let cancelled = false;
    versionRef.current = 0;
    setReady(false);
    const identity = getSlitherIdentity(sessionId);
    const resume = identity
      ? slitherApi.join(sessionId, { playerToken: identity.playerToken }).then((res) => {
          if (res.you) setSkin(res.you.skin);
          return res;
        })
      : slitherApi.state(sessionId);
    resume
      .then((res) => {
        if (cancelled) return;
        applyState(res.state);
        // jeton inconnu dans une arène qui l'a oublié : on devient spectateur
        if (identity && !res.you) {
          clearSlitherIdentity(sessionId);
          setToken(null);
        }
        setReady(true);
      })
      .catch((err) => {
        if (cancelled) return;
        const status = httpStatus(err);
        if (status === 401 && identity) {
          clearSlitherIdentity(sessionId);
          setToken(null);
          slitherApi
            .state(sessionId)
            .then((res) => {
              if (!cancelled) {
                applyState(res.state);
                setReady(true);
              }
            })
            .catch(() => !cancelled && navigate(LOBBY_PATH));
          return;
        }
        if (status === 404) navigate(LOBBY_PATH);
        else setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, applyState, navigate]);

  // --- état de la salle : signal realtime + poll de secours ------------------
  useRealtimeTopic(sessionId ? `game:${sessionId}` : null, (e) => {
    if (e.event !== 'sync') return;
    const snapshot = (e.payload as { snapshot?: SlitherPublicState }).snapshot;
    if (snapshot && typeof snapshot.v === 'number') applyState(snapshot);
  });
  useEffect(() => {
    if (!sessionId) return;
    const interval = setInterval(() => {
      slitherApi
        .state(sessionId)
        .then((res) => applyState(res.state))
        .catch((err) => {
          if (httpStatus(err) === 404) setClosed(true);
        });
    }, STATE_POLL_MS);
    return () => clearInterval(interval);
  }, [sessionId, applyState]);

  // --- réseau + rendu + commandes (hors React) -------------------------------
  useEffect(() => {
    if (!ready || closed) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: false });
    const mmCtx = minimapRef.current?.getContext('2d');
    if (!canvas || !ctx || !mmCtx) return;

    let lastHud = 0;
    let frames = 0;
    let fps = 0;
    let fpsAt = performance.now();
    const net = new SlitherNet(slitherWsUrl(sessionId, token), {
      onStatus: setNetStatus,
      onHello: (hello) => {
        setRoster(new Map(net.roster));
        aliveRef.current = hello.alive;
      },
      onSnapshot: (snap) => {
        aliveRef.current = snap.me?.alive ?? false;
        const now = performance.now();
        if (now - lastHud < HUD_EVERY_MS) return;
        lastHud = now;
        setHud({ me: snap.me, top: snap.top, alive: snap.ids.length, fps });
        setRoster((prev) => (prev.size === net.roster.size && [...net.roster.keys()].every((k) => prev.get(k)?.skin === net.roster.get(k)?.skin) ? prev : new Map(net.roster)));
      },
      onDeath: (d) => {
        aliveRef.current = false;
        setDeath(d);
        setRecord(null);
        setSpawning(false);
        setCanRespawn(false);
        window.setTimeout(() => setCanRespawn(true), RESPAWN_UI_MS);
      },
      onRecord: setRecord,
      onBye: () => setClosed(true),
    });
    netRef.current = net;
    const renderer = new SlitherRenderer(ctx, net);
    const minimap = new Minimap(mmCtx, MINIMAP_SIZE);
    const input = new SlitherInput(canvas);
    input.onAction = () => playRef.current();
    inputRef.current = input;

    let raf = 0;
    let lastMinimap = 0;
    let skip = false;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      // mode perf réduit : une image sur deux (30 i/s)
      if (perf.reduced) {
        skip = !skip;
        if (skip) return;
      }
      input.poll();
      if (aliveRef.current && input.state.angle !== null) net.sendInput(input.state.angle, input.state.boost);
      renderer.render(now);
      if (now - lastMinimap > MINIMAP_EVERY_MS) {
        lastMinimap = now;
        minimap.draw(net, renderer.cam, now);
      }
      frames += 1;
      if (now - fpsAt >= 1000) {
        fps = Math.round((frames * 1000) / (now - fpsAt));
        frames = 0;
        fpsAt = now;
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      input.dispose();
      net.close();
      netRef.current = null;
      inputRef.current = null;
    };
  }, [ready, closed, sessionId, token, perf.reduced]);

  // --- dérivés ----------------------------------------------------------------
  const me = hud.me;
  const alive = me?.alive ?? false;
  useEffect(() => {
    if (alive) {
      setSpawning(false);
      setDeath(null);
      setRecord(null);
    }
  }, [alive]);
  useEffect(() => {
    if (!spawning) return;
    // la renaissance a pu être refusée (trop tôt) : on rend la main
    const timer = window.setTimeout(() => setSpawning(false), 2_500);
    return () => window.clearTimeout(timer);
  }, [spawning]);

  const isPlayer = token !== null;
  const canPlay = isPlayer && netStatus === 'open' && canRespawn && !spawning && !alive;
  const panel: PanelMode | null = !isPlayer ? 'spectator' : alive || spawning ? null : death ? 'dead' : 'ready';

  const play = useCallback(() => {
    if (!canPlay) return;
    saveLastSkin(skin);
    setSpawning(true);
    netRef.current?.spawn(skin);
  }, [canPlay, skin]);
  playRef.current = play;

  const leave = useCallback(() => {
    if (token) {
      slitherApi.action(sessionId, { playerToken: token, action: 'leave' }).catch(() => undefined);
      clearSlitherIdentity(sessionId);
    }
    navigate(LOBBY_PATH);
  }, [navigate, sessionId, token]);

  // sur le panneau (pas de serpent), une dalle oubliée retourne au lobby
  useInactivity({ timeoutMs: 180_000, enabled: ready && !alive, onIdle: leave });

  useEffect(() => {
    if (!closed) return;
    const timer = window.setTimeout(() => {
      clearSlitherIdentity(sessionId);
      navigate(LOBBY_PATH);
    }, END_REDIRECT_MS);
    return () => window.clearTimeout(timer);
  }, [closed, navigate, sessionId]);

  async function invite() {
    if (!token) return;
    try {
      await slitherApi.action(sessionId, { playerToken: token, action: 'invite' });
      setInviteAt(Date.now());
      showNotice(t('table.invite.sent', 'Invitation envoyée !'));
    } catch (err) {
      showNotice(t(`table.slither.error.${slitherErrorKey(err).replace(/^error_/, '')}`, t('table.slither.error.generic', 'Une erreur est survenue')));
    }
  }

  async function enter(input: CreateSlitherInput) {
    setBusy(true);
    try {
      const res = await slitherApi.join(sessionId, { pseudo: input.pseudo, skin: input.skin });
      saveLastPseudo(input.pseudo);
      saveLastSkin(input.skin);
      saveSlitherIdentity(sessionId, { playerToken: res.playerToken, pseudo: input.pseudo });
      setSkin(input.skin);
      applyState(res.state);
      setJoinOpen(false);
      setToken(res.playerToken);
    } catch (err) {
      showNotice(t(`table.slither.error.${slitherErrorKey(err).replace(/^error_/, '')}`, t('table.slither.error.generic', 'Une erreur est survenue')));
    } finally {
      setBusy(false);
    }
  }

  const joinable = state !== null && !state.ended && state.players.length < state.config.maxPlayers;
  const boostEnabled = alive && (me?.score ?? 0) >= SL.BOOST_MIN_SCORE;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#070512]" style={{ touchAction: 'none' }}>
      <canvas ref={canvasRef} width={VIEW_W} height={VIEW_H} className="absolute inset-0 h-full w-full" style={{ touchAction: 'none' }} />
      {/* vignette néon : statique, composée par le navigateur, gratuite à l'image */}
      <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(7,5,18,0.75) 100%)' }} />

      <SlitherNotice message={notice} />

      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center">
          <RetroLoader label={t('table.common.loading', 'LOADING')} />
        </div>
      )}

      {/* haut gauche : quitter + mon score */}
      <div className="pointer-events-none absolute left-6 top-6 flex flex-col items-start gap-4">
        <QuitButton alive={alive} onQuit={leave} />
        {alive && me && (
          <div className="rounded-3xl border border-white/12 bg-black/55 px-6 py-3 backdrop-blur-sm">
            <div className="font-display text-[56px] leading-none tabular-nums" style={{ color: SLITHER_GOLD }}>
              {me.score}
            </div>
            <div className="mt-1 text-[20px] uppercase tracking-[0.18em] text-white/65">
              {t('table.slither.hud.rank', 'Rang {rank} / {count}').replace('{rank}', String(me.rank)).replace('{count}', String(hud.alive))}
              {me.kills > 0 && ` · ${t('table.slither.hud.kills', '{count} élim.').replace('{count}', String(me.kills))}`}
            </div>
          </div>
        )}
        {debug && <div className="rounded-lg bg-black/70 px-3 py-1 font-mono text-[16px] text-white/80">{hud.fps} fps · {netStatus}</div>}
      </div>

      {/* haut droit : top 5 de l'arène */}
      <div className="absolute right-6 top-6">
        <LiveTop top={hud.top} roster={roster} myId={netRef.current?.myId ?? null} myRank={me?.rank ?? 0} myScore={me?.score ?? 0} alive={alive} />
      </div>

      {/* bas gauche : boost (joueurs seulement) */}
      {isPlayer && (
        <div className="absolute bottom-8 left-8">
          <BoostButton
            enabled={boostEnabled}
            active={boostDown}
            onChange={(on) => {
              setBoostDown(on);
              inputRef.current?.setButtonBoost(on);
            }}
          />
        </div>
      )}

      {/* bas droit : radar */}
      <div className="pointer-events-none absolute bottom-8 right-8">
        <canvas ref={minimapRef} width={MINIMAP_SIZE} height={MINIMAP_SIZE} style={{ width: MINIMAP_SIZE, height: MINIMAP_SIZE }} />
      </div>

      {/* centre : prêt / mort / spectateur */}
      {ready && panel && !closed && (
        // en spectateur, le panneau descend : la caméra suit le meneur au centre
        <div className={`pointer-events-none absolute inset-0 flex justify-center ${panel === 'spectator' ? 'items-end pb-10' : 'items-center'}`}>
          <ArenaPanel
            mode={panel}
            skin={skin}
            onSkin={setSkin}
            onPlay={play}
            canPlay={canPlay}
            death={death}
            record={record}
            onInvite={() => void invite()}
            inviteDisabled={Date.now() - inviteAt < INVITE_COOLDOWN_MS}
            onEnter={() => setJoinOpen(true)}
            canEnter={joinable}
          />
        </div>
      )}

      {netStatus === 'reconnecting' && !closed && (
        <div className="pointer-events-none absolute left-1/2 top-6 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-white/20 bg-black/80 px-6 py-3 font-display text-[24px] uppercase tracking-wide text-white">
          <WifiOff className="h-6 w-6 text-[#FF3B5C]" />
          {t('table.slither.reconnecting', 'Connexion perdue, on revient…')}
        </div>
      )}

      {closed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-black/70">
          <div className="font-display text-[56px] uppercase tracking-wide text-white">{t('table.slither.closed', 'Arène fermée')}</div>
          <ArcadeButton variant="accent" size="xl" className="min-h-[80px] px-14 text-[28px]" icon={<LogOut className="h-7 w-7" />} onClick={() => navigate(LOBBY_PATH)}>
            {t('table.slither.backToLobby', 'Retour au lobby')}
          </ArcadeButton>
        </div>
      )}

      <EnterArenaModal open={joinOpen} mode="join" busy={busy} error={null} onClose={() => setJoinOpen(false)} onSubmit={(input) => void enter(input)} />
    </div>
  );
}
