/**
 * Lobby de Slither Bar. Trois zones, comme Bar Invaders : à gauche les
 * arènes ouvertes du bar et la création ; au centre la vitrine (serpents de
 * démonstration sur la grille néon) ; à droite, en permanence, le classement
 * général du bar (Hall of Fame : pseudo, table, skin, record).
 */

import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import AnimatedGrid, { AnimatedGridItem } from '../../../components/ui/AnimatedGrid';
import RetroLoader from '../../../components/ui/RetroLoader';
import BackButton from '../../../components/layout/BackButton';
import HeaderBar from '../../../components/layout/HeaderBar';
import BarRecordsPanel from '../../../components/games/BarRecordsPanel';
import { usePerfMode } from '../../../hooks/usePerfMode';
import { useT } from '../../../i18n/useT';
import { SLITHER_ACCENT } from '../art/palette';
import { skinOf } from '../art/skins';
import AttractArena from '../components/AttractArena';
import EnterArenaModal from '../components/EnterArenaModal';
import LobbyArenaCard from '../components/LobbyArenaCard';
import SlitherNotice from '../components/SlitherNotice';
import { useSlitherLobby } from '../hooks/useSlitherLobby';
import { getLastPseudo, getSlitherIdentity, saveLastPseudo, saveLastSkin, saveSlitherIdentity, tableLabel } from '../lib/identity';
import { slitherApi, slitherErrorKey } from '../lib/slitherApi';
import type { BarRecordItem, CreateSlitherInput, SlitherLobbyItem } from '../lib/slitherTypes';

const NOTICE_MS = 3_000;
export const SLITHER_LOBBY_PATH = '/table/games/slitherbar';

export default function SlitherLobbyPage() {
  const t = useT();
  const navigate = useNavigate();
  const perf = usePerfMode();
  const { items, loading } = useSlitherLobby();
  const [modal, setModal] = useState<{ mode: 'create' } | { mode: 'join'; item: SlitherLobbyItem } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    },
    [],
  );

  function showError(err: unknown) {
    const key = slitherErrorKey(err).replace(/^error_/, '');
    setNotice(t(`table.slither.error.${key}`, t('table.slither.error.generic', 'Une erreur est survenue')));
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), NOTICE_MS);
  }

  function openArena(sessionId: string) {
    navigate(`${SLITHER_LOBBY_PATH}/${sessionId}`);
  }

  async function handleSubmit(input: CreateSlitherInput) {
    if (!modal) return;
    setBusy(true);
    try {
      const res =
        modal.mode === 'create'
          ? await slitherApi.create(input)
          : await slitherApi.join(modal.item.sessionId, { pseudo: input.pseudo, skin: input.skin });
      saveLastPseudo(input.pseudo);
      saveLastSkin(input.skin);
      saveSlitherIdentity(res.sessionId, { playerToken: res.playerToken, pseudo: input.pseudo });
      openArena(res.sessionId);
    } catch (err) {
      showError(err);
      setBusy(false);
    }
  }

  /** sous le pseudo d'un record : table, skin et éliminations */
  function formatRecordDetails(item: BarRecordItem): string | null {
    const parts: string[] = [];
    const table = tableLabel(item.device);
    if (table) parts.push(table);
    const skin = item.details?.skin;
    if (typeof skin === 'number') parts.push(t(skinOf(skin).nameKey, skinOf(skin).name));
    const kills = item.details?.kills;
    if (typeof kills === 'number' && kills > 0) {
      parts.push(t('table.slither.records.kills', '{count} élim.').replace('{count}', String(kills)));
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  }

  return (
    <div className={`relative flex h-full w-full flex-col px-8 py-6 ${perf.reduced ? 'slither-reduced' : ''}`}>
      <SlitherNotice message={notice} />
      <HeaderBar
        title={t('table.slither.title', 'Slither Bar').toUpperCase()}
        left={<BackButton to="/table/games" label={t('table.games.title')} />}
        right={
          items.length > 0 ? (
            <ArcadeButton variant="accent" size="lg" icon={<Plus className="h-6 w-6" />} onClick={() => setModal({ mode: 'create' })}>
              {t('table.slither.lobby.create', 'Ouvrir une arène')}
            </ArcadeButton>
          ) : null
        }
      />

      <div className="mt-6 grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_472px_500px] gap-6">
        {/* zone gauche : les arènes */}
        <div className="tables-scroll min-h-0 overflow-y-auto pr-2">
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <RetroLoader label={t('table.common.loading', 'LOADING')} />
            </div>
          ) : items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-6 text-center">
              <div className="font-display text-4xl uppercase tracking-wide text-table-ink-soft">
                {t('table.slither.lobby.empty', 'Aucune arène ouverte')}
              </div>
              <div className="max-w-xl text-2xl text-table-ink-muted">
                {t('table.slither.lobby.emptySub', 'Ouvre une arène : les autres tables du bar te rejoignent, et le plus gros serpent gagne.')}
              </div>
              <ArcadeButton variant="accent" size="xl" className="min-h-[72px]" icon={<Plus className="h-7 w-7" />} onClick={() => setModal({ mode: 'create' })}>
                {t('table.slither.lobby.create', 'Ouvrir une arène')}
              </ArcadeButton>
            </div>
          ) : (
            <section>
              <h2 className="mb-3 font-display text-[22px] uppercase tracking-[0.3em] text-table-cyan/85">
                {t('table.slither.lobby.open', 'Arènes ouvertes')}
              </h2>
              <AnimatedGrid resetKey={`a${items.length}`} className="flex flex-col gap-3">
                {items.map((item) => (
                  <AnimatedGridItem key={item.sessionId}>
                    <LobbyArenaCard
                      item={item}
                      isMine={getSlitherIdentity(item.sessionId) !== null}
                      onJoin={() => setModal({ mode: 'join', item })}
                      onResume={() => openArena(item.sessionId)}
                      onWatch={() => openArena(item.sessionId)}
                    />
                  </AnimatedGridItem>
                ))}
              </AnimatedGrid>
            </section>
          )}
        </div>

        {/* zone centrale : la vitrine */}
        <div className="flex min-h-0 flex-col items-center gap-5">
          <AttractArena reduced={perf.reduced} />
          <div className="text-center text-[20px] leading-snug text-white/65">
            {t('table.slither.lobby.pitch', 'Une seule arène pour tout le bar : mange les orbes, grossis, et fais percuter les autres tables.')}
          </div>
        </div>

        {/* zone droite : le classement général du bar */}
        <BarRecordsPanel
          mode="slitherbar"
          title={t('table.slither.records.title', 'Hall of Fame du bar')}
          limit={10}
          highlightPseudo={getLastPseudo()}
          accent={SLITHER_ACCENT}
          formatDetails={formatRecordDetails}
          emptyTitle={t('table.slither.records.empty', 'Aucun record pour le moment')}
          emptySub={t('table.slither.records.emptySub', 'Le premier serpent entre au tableau')}
          className="min-h-0"
        />
      </div>

      <EnterArenaModal
        open={modal !== null}
        mode={modal?.mode ?? 'create'}
        busy={busy}
        error={modal ? notice : null}
        onClose={() => setModal(null)}
        onSubmit={(input) => void handleSubmit(input)}
      />
    </div>
  );
}
