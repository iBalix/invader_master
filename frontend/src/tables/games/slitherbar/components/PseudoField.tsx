/**
 * Champ pseudo des modales de Slither Bar, avec un raccourci « nom de la
 * table » (ex. « Table 03 ») : au bar, beaucoup jouent sous le numéro de leur
 * table plutôt que sous un pseudo. Hauteur de la ligne d'erreur réservée :
 * la modale ne saute pas quand elle apparaît.
 */

import { forwardRef } from 'react';
import { useHostname } from '../../../hooks/useHostname';
import { useT } from '../../../i18n/useT';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onBlur?: () => void;
  error?: boolean;
}

const PseudoField = forwardRef<HTMLInputElement, Props>(function PseudoField({ value, onChange, onSubmit, onBlur, error = false }, ref) {
  const t = useT();
  const identity = useHostname();
  const tableName = identity ? `${t('table.slither.tableName', 'Table')} ${identity.tableNumber}` : null;

  return (
    <div>
      <div className="flex gap-3">
        <input
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onSubmit();
          }}
          maxLength={16}
          placeholder={t('table.slither.pseudoPlaceholder', 'Ton pseudo')}
          className={`h-[72px] min-w-0 flex-1 rounded-2xl border-2 bg-black/40 px-5 text-2xl text-table-ink outline-none placeholder:text-table-ink-muted ${
            error ? 'border-red-500/80' : 'border-white/15 focus:border-table-cyan/70'
          }`}
        />
        {tableName && (
          <button
            type="button"
            onClick={() => onChange(tableName)}
            className="h-[72px] shrink-0 rounded-2xl border-2 border-table-cyan/40 bg-table-cyan/10 px-5 font-display text-2xl uppercase tracking-wide text-table-cyan active:scale-95"
          >
            {tableName}
          </button>
        )}
      </div>
      <div className="mt-1.5 h-7 px-1 text-[20px] font-semibold leading-7 text-red-400">
        {error ? t('table.slither.pseudoInvalid', 'Entre 2 et 16 caractères') : ''}
      </div>
    </div>
  );
});

export default PseudoField;
