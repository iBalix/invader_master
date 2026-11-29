/**
 * Saisie du pseudo avant chaque partie (clavier tactile système) : c'est sous
 * ce nom que la partie entre au classement du bar. Préremplie avec le pseudo
 * de la partie précédente de la même visite (`initial`), jamais avec un
 * pseudo enregistré : rien n'est gardé sur la dalle.
 */

import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import ArcadeModal from '../../../components/ui/ArcadeModal';
import { useT } from '../../../i18n/useT';
import { isValidPseudo } from '../lib/pseudo';

interface Props {
  open: boolean;
  /** pseudo de la partie précédente, dans la même visite ('' sinon) */
  initial: string;
  onSubmit: (pseudo: string) => void;
  onClose: () => void;
}

export default function PseudoModal({ open, initial, onSubmit, onClose }: Props) {
  const t = useT();
  const [pseudo, setPseudo] = useState<string>(initial);

  // à chaque ouverture, on repart du pseudo de la partie précédente
  useEffect(() => {
    if (open) setPseudo(initial);
  }, [open, initial]);

  const valid = isValidPseudo(pseudo);
  const showHint = pseudo.trim().length > 0 && !valid;

  const submit = () => {
    if (valid) onSubmit(pseudo.trim());
  };

  return (
    // pas de fermeture au toucher du fond : juste après « C'est parti », la
    // fenêtre s'efface encore en fondu et un toucher sur la croix tomberait
    // sur ce fond (retour aux modes involontaire). La croix X ferme.
    <ArcadeModal open={open} onClose={onClose} dismissOnBackdrop={false} title={t('table.snake.pseudo.title', 'Ton pseudo')} size="md">
      <div className="flex flex-col gap-5">
        <div className="text-[20px] text-table-ink-soft">
          {t('table.snake.pseudo.sub', 'C\'est sous ce nom que tes parties entrent au classement du bar.')}
        </div>
        <div>
          <input
            autoFocus
            value={pseudo}
            onChange={(e) => setPseudo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            maxLength={16}
            placeholder={t('table.snake.pseudo.placeholder', 'Ex. : Kevin du 12')}
            className="h-[76px] w-full rounded-2xl border-2 border-white/15 bg-black/40 px-6 text-2xl text-table-ink outline-none placeholder:text-table-ink-muted focus:border-table-cyan/70"
          />
          {showHint && (
            <div className="mt-2 px-1 text-[20px] font-semibold text-table-ink-muted">
              {t('table.snake.pseudo.invalid', 'Entre 2 et 16 caractères')}
            </div>
          )}
        </div>
        <ArcadeButton
          variant="accent"
          size="xl"
          fullWidth
          className="min-h-[72px]"
          icon={<Play className="h-7 w-7" />}
          disabled={!valid}
          onClick={submit}
        >
          {t('table.snake.pseudo.submit', 'C\'est parti')}
        </ArcadeButton>
      </div>
    </ArcadeModal>
  );
}
