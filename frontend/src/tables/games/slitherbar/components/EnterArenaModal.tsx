/**
 * Modale d'entrée dans une arène, en création comme en jonction :
 * pseudo (ou nom de la table), skin, et pour la création le nombre de
 * tables max et de bots. Tout tient SANS SCROLL sur une dalle 1080p.
 */

import { useEffect, useRef, useState } from 'react';
import { LogIn, Plus } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import ArcadeModal from '../../../components/ui/ArcadeModal';
import { useT } from '../../../i18n/useT';
import { SKINS } from '../art/skins';
import { getLastPseudo, getLastSkin, isValidPseudo } from '../lib/identity';
import type { CreateSlitherInput } from '../lib/slitherTypes';
import PseudoField from './PseudoField';
import SkinPicker from './SkinPicker';

interface Props {
  open: boolean;
  mode: 'create' | 'join';
  onClose: () => void;
  onSubmit: (input: CreateSlitherInput) => void;
  busy?: boolean;
  error?: string | null;
}

const PLAYER_CHOICES: readonly number[] = [4, 8, 12, 16];
const BOT_CHOICES: readonly number[] = [0, 3, 6, 10];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
      <div className="mb-2.5 font-display text-[20px] uppercase tracking-[0.2em] text-table-cyan/80">{title}</div>
      {children}
    </div>
  );
}

function Segment({ options, value, onChange }: { options: readonly number[]; value: number; onChange: (v: number) => void }) {
  return (
    <div className="inline-flex gap-1.5 rounded-2xl border border-white/10 bg-black/35 p-1.5">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          className={`h-[64px] min-w-[84px] rounded-xl px-5 font-display text-2xl tracking-wide transition-colors ${
            option === value ? 'bg-table-cyan text-black' : 'text-white/70'
          }`}
          onClick={() => onChange(option)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

export default function EnterArenaModal({ open, mode, onClose, onSubmit, busy = false, error = null }: Props) {
  const t = useT();
  const [pseudo, setPseudo] = useState<string>(() => getLastPseudo());
  const [skin, setSkin] = useState<number>(() => Math.min(getLastSkin(), SKINS.length - 1));
  const [maxPlayers, setMaxPlayers] = useState(12);
  const [bots, setBots] = useState(6);
  const [touched, setTouched] = useState(false);
  const pseudoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setPseudo(getLastPseudo());
      setSkin(Math.min(getLastSkin(), SKINS.length - 1));
      setTouched(false);
    }
  }, [open]);

  const valid = isValidPseudo(pseudo);

  function submit() {
    if (busy) return;
    if (!valid) {
      setTouched(true);
      pseudoRef.current?.focus();
      return;
    }
    onSubmit({ pseudo: pseudo.trim(), skin, maxPlayers, bots });
  }

  const create = mode === 'create';
  return (
    <ArcadeModal
      open={open}
      onClose={onClose}
      title={create ? t('table.slither.create.title', 'Nouvelle arène') : t('table.slither.join.title', 'Entrer dans l\'arène')}
      size="2xl"
      dense
    >
      <div className="flex flex-col gap-4">
        <Section title={t('table.slither.create.pseudo', 'Ton pseudo ou ta table')}>
          <PseudoField ref={pseudoRef} value={pseudo} onChange={setPseudo} onSubmit={submit} onBlur={() => setTouched(true)} error={touched && !valid} />
        </Section>

        <Section title={t('table.slither.create.skin', 'Ton serpent')}>
          <SkinPicker value={skin} onChange={setSkin} />
        </Section>

        {create && (
          <div className="grid grid-cols-2 gap-4">
            <Section title={t('table.slither.create.maxPlayers', 'Tables max')}>
              <Segment options={PLAYER_CHOICES} value={maxPlayers} onChange={setMaxPlayers} />
            </Section>
            <Section title={t('table.slither.create.bots', 'Bots')}>
              <Segment options={BOT_CHOICES} value={bots} onChange={setBots} />
            </Section>
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-5 py-3 text-center text-[20px] font-semibold text-red-300">
            {error}
          </div>
        )}

        <ArcadeButton
          variant="accent"
          size="xl"
          fullWidth
          className="min-h-[76px] text-[26px]"
          icon={create ? <Plus className="h-7 w-7" /> : <LogIn className="h-7 w-7" />}
          disabled={busy}
          onClick={submit}
        >
          {create ? t('table.slither.create.submit', 'Ouvrir l\'arène') : t('table.slither.join.submit', 'Entrer')}
        </ArcadeButton>
      </div>
    </ArcadeModal>
  );
}
