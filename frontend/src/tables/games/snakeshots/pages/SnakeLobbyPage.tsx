/**
 * Lobby de Snake & Shots : /table/games/snakeshots
 *
 * Le pseudo du joueur (classement du bar), le choix du mode en deux grandes
 * cartes (Comptoir / Sans fond), la légende des consommables, le rappel des
 * gestes, et à droite le classement du bar de chaque mode (toutes tables). Tactile uniquement (ni clavier ni manette, comme Bar Mined).
 */


import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { Gamepad2, Hand, Pencil, Pointer, Trophy, User, type LucideIcon } from 'lucide-react';
import BackButton from '../../../components/layout/BackButton';
import HeaderBar from '../../../components/layout/HeaderBar';
import { usePerfMode } from '../../../hooks/usePerfMode';
import { useT } from '../../../i18n/useT';
import { spriteUrl } from '../art/sprites';
import BarRecordsPanel from '../../../components/games/BarRecordsPanel';
import { useBarRecords } from '../../../hooks/useBarRecords';
import PseudoModal from '../components/PseudoModal';
import { formatScore } from '../lib/format';
import { getPseudo, isValidPseudo, savePseudo } from '../lib/pseudo';
import { recordsKey } from '../lib/snakeApi';
import { MODE_ORDER, MODES, type ModeId } from '../lib/modes';
import { GLASS, LEMON, SHOT } from '../lib/snakeEngine';
import '../snake.css';

const MODE_SUBS: Record<ModeId, string> = {
  comptoir: 'Les bords du comptoir sont mortels',
  sansfond: 'On traverse les bords, comme un verre sans fond',
};

/** aperçu du plateau : grille en CSS pur et un petit serpent */
function BoardPreview({ accent, wrap }: { accent: string; wrap: boolean }) {
  const cell = 14;
  const cols = 20;
  const rows = 11;
  // serpent qui sort par la droite et revient par la gauche en mode sans fond
  const body = wrap
    ? [[16, 5], [17, 5], [18, 5], [19, 5], [0, 5], [1, 5], [2, 5]]
    : [[7, 7], [8, 7], [9, 7], [10, 7], [10, 6], [10, 5], [11, 5], [12, 5]];
  return (
    <div
      className="relative rounded-lg p-1.5"
      style={{
        width: cols * cell + 12,
        height: rows * cell + 12,
        background: '#07040f',
        boxShadow: `0 0 0 2px ${accent}${wrap ? '44' : 'cc'}`,
      }}
    >
      <div
        className="relative h-full w-full rounded"
        style={{
          backgroundImage: 'linear-gradient(rgba(123,43,255,.22) 1px, transparent 1px), linear-gradient(90deg, rgba(123,43,255,.22) 1px, transparent 1px)',
          backgroundSize: `${cell}px ${cell}px`,
        }}
      >
        {body.map(([x, y], k) => (
          <div
            key={k}
            className="absolute rounded-[4px]"
            style={{
              left: x * cell + 1,
              top: y * cell + 1,
              width: cell - 2,
              height: cell - 2,
              background: k === body.length - 1 ? '#7DF0FF' : k % 2 ? '#28C4E6' : '#33E2FF',
            }}
          />
        ))}
        <img src={spriteUrl(GLASS)} alt="" className="absolute" style={{ left: 15 * cell, top: 2 * cell, width: cell, height: cell }} />
      </div>
    </div>
  );
}

/** meilleure partie du bar pour un mode (ligne de la carte) */
function TopRecord({ id }: { id: ModeId }) {
  const t = useT();
  const { items } = useBarRecords(recordsKey(id), 1);
  const top = items[0];
  return (
    <div className="flex items-center gap-2 text-[22px] text-table-ink-soft">
      <Trophy className="h-6 w-6 text-table-yellow" />
      {top
        ? `${t('table.snake.barBest', 'Record du bar')} : ${top.pseudo} · ${formatScore(top.score)}`
        : t('table.snake.noBarBest', 'Pas encore de record du bar')}
    </div>
  );
}

export default function SnakeLobbyPage() {
  const t = useT();
  const navigate = useNavigate();
  const perf = usePerfMode();
  const [pseudo, setPseudo] = useState(getPseudo);
  const [asking, setAsking] = useState<ModeId | 'edit' | null>(null);
  const [tab, setTab] = useState<ModeId>('comptoir');
  const hasPseudo = isValidPseudo(pseudo);

  const go = (id: ModeId) => navigate(`/table/games/snakeshots/${id}`);
  const play = (id: ModeId) => {
    if (hasPseudo) go(id);
    else setAsking(id);
  };
  const onPseudo = (value: string) => {
    savePseudo(value);
    setPseudo(value);
    const next = asking;
    setAsking(null);
    if (next && next !== 'edit') go(next);
  };

  const controls: { icon: LucideIcon; title: string; body: string }[] = [
    {
      icon: Gamepad2,
      title: t('table.snake.ctl.pad.title', 'Croix'),
      body: t('table.snake.ctl.pad.body', 'Appuie sur une flèche pour tourner. Laisse le doigt et fais-le glisser d\'une flèche à l\'autre.'),
    },
    {
      icon: Pointer,
      title: t('table.snake.ctl.swipe.title', 'Glisser'),
      body: t('table.snake.ctl.swipe.body', 'Tu peux aussi glisser le doigt sur le plateau pour tourner.'),
    },
    {
      icon: Hand,
      title: t('table.snake.ctl.pause.title', 'Pause'),
      body: t('table.snake.ctl.pause.body', 'Bouton Pause du bandeau. Touche le plateau pour reprendre.'),
    },
  ];

  const items: { kind: number; title: string; body: string }[] = [
    { kind: GLASS, title: t('table.snake.legend.glass.title', 'Pinte'), body: t('table.snake.legend.glass.body', '+10 et un anneau de plus. Chaque pinte accélère le serpent.') },
    { kind: LEMON, title: t('table.snake.legend.lemon.title', 'Citron'), body: t('table.snake.legend.lemon.body', '+30 et deux anneaux de moins. Il ne reste que quelques secondes.') },
    { kind: SHOT, title: t('table.snake.legend.shot.title', 'Shot'), body: t('table.snake.legend.shot.body', '+50 et happy hour : tous les points comptent double pendant 8 s.') },
  ];

  return (
    <div className={`ss-root relative flex h-full w-full flex-col px-8 py-6 ${perf.reduced ? 'ss-reduced' : ''}`}>
      <HeaderBar
        title={
          <span className="ss-logo text-[40px] text-table-cyan">
            SNAKE <span className="text-table-magenta">&amp;</span> SHOTS
          </span>
        }
        left={<BackButton to="/table/games" label={t('table.games.title')} />}
      />

      <div className="mt-4 flex min-h-0 flex-1 gap-8">
        {/* ----- gauche : joueur, modes, consommables, gestes */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-between gap-5">
          <div className="flex items-center justify-center gap-4">
            <div className="text-[24px] text-table-ink-soft">
              {t('table.snake.tagline', 'Bois les pintes, évite ta propre queue, et ne rate pas les shots.')}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAsking('edit')}
            className="mx-auto flex h-[68px] items-center gap-3 rounded-full border-2 border-table-cyan/60 bg-[#0c0820]/90 px-7 text-[24px] text-table-ink active:scale-95"
          >
            <User className="h-7 w-7 text-table-cyan" />
            {hasPseudo ? (
              <>
                <span className="text-table-ink-muted">{t('table.snake.pseudo.label', 'Joueur')} :</span>
                <span className="font-display text-[30px] uppercase tracking-wider">{pseudo}</span>
                <Pencil className="h-5 w-5 text-table-ink-muted" />
              </>
            ) : (
              <span className="font-display text-[26px] uppercase tracking-wider">{t('table.snake.pseudo.choose', 'Choisis ton pseudo')}</span>
            )}
          </button>

          <div>
            <h2 className="text-center font-display text-[28px] uppercase tracking-[0.3em] text-table-cyan/85">
              {t('table.snake.chooseMode', 'Choisis ton comptoir')}
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-6">
              {MODE_ORDER.map((id) => {
                const mode = MODES[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => play(id)}
                    className="flex flex-col items-center gap-3 rounded-3xl border-2 bg-[#0c0820]/90 px-6 py-5 text-center transition-transform duration-150 active:scale-[0.97]"
                    style={{
                      borderColor: `${mode.accent}99`,
                      boxShadow: perf.reduced ? undefined : `0 0 24px ${mode.accent}33`,
                    }}
                  >
                    <div className="ss-logo text-[30px]" style={{ color: mode.accent }}>
                      {t(`table.snake.mode.${id}`, id.toUpperCase())}
                    </div>
                    <div className="text-[20px] text-table-ink-muted">{t(`table.snake.mode.${id}.sub`, MODE_SUBS[id])}</div>
                    <BoardPreview accent={mode.accent} wrap={mode.wrap} />
                    <TopRecord id={id} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            {items.map(({ kind, title, body }) => (
              <div key={kind} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-table-bg-elev/70 px-4 py-3">
                <img src={spriteUrl(kind)} alt="" className="h-11 w-11 shrink-0" />
                <div>
                  <div className="font-display text-[21px] uppercase tracking-wider text-table-ink">{title}</div>
                  <div className="text-[15px] leading-snug text-table-ink-soft">{body}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-4">
            {controls.map(({ icon: Icon, title, body }) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-table-bg-elev/70 px-4 py-3">
                <div className="mb-1 flex items-center gap-2 font-display text-[21px] uppercase tracking-wider text-table-ink">
                  <Icon className="h-5 w-5 text-table-cyan" />
                  {title}
                </div>
                <div className="text-[15px] leading-snug text-table-ink-soft">{body}</div>
              </div>
            ))}
          </div>
        </div>

        {/* ----- droite : classement du bar, toutes tables */}
        <aside className="flex w-[500px] shrink-0 flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 rounded-full border border-white/10 bg-[#0c0820]/90 p-1.5">
            {MODE_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className="h-[52px] rounded-full font-display text-[22px] uppercase tracking-wider transition-colors"
                style={
                  tab === id
                    ? { background: MODES[id].accent, color: '#04020a' }
                    : { color: MODES[id].accent }
                }
              >
                {t(`table.snake.mode.${id}`, id)}
              </button>
            ))}
          </div>
          <BarRecordsPanel
            key={tab}
            mode={recordsKey(tab)}
            title={t('table.snake.records.title', 'Records du bar')}
            limit={8}
            highlightPseudo={pseudo}
            accent={MODES[tab].accent}
            formatScore={(item) => formatScore(item.score)}
            formatDetails={(item) => {
              const glasses = Number(item.details?.glasses);
              return Number.isFinite(glasses) ? t('table.snake.records.glasses', '{n} pintes').replace('{n}', String(glasses)) : null;
            }}
            emptyTitle={t('table.snake.records.empty', 'Aucun record pour le moment')}
            emptySub={t('table.snake.records.emptySub', 'La première partie classée entre au tableau')}
            className="min-h-0 flex-1"
          />
        </aside>
      </div>

      <PseudoModal open={asking !== null} onSubmit={onPseudo} onClose={() => setAsking(null)} />
    </div>
  );
}
