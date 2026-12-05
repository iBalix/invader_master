/**
 * Gros bouton BOOST tactile (coin bas gauche). Actif tant que le doigt est
 * posé ; l'appui est pris au contact (pointerdown), pas au « clic ». Grisé
 * quand le serpent est trop petit pour accélérer.
 */

import { Zap } from 'lucide-react';
import { useT } from '../../../i18n/useT';
import { SLITHER_MAGENTA } from '../art/palette';

interface Props {
  enabled: boolean;
  active: boolean;
  onChange: (on: boolean) => void;
}

export default function BoostButton({ enabled, active, onChange }: Props) {
  const t = useT();
  const on = enabled && active;
  return (
    <button
      type="button"
      data-slither-ui
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        onChange(true);
      }}
      onPointerUp={() => onChange(false)}
      onPointerCancel={() => onChange(false)}
      onLostPointerCapture={() => onChange(false)}
      onContextMenu={(e) => e.preventDefault()}
      className="flex h-[168px] w-[168px] select-none flex-col items-center justify-center gap-1 rounded-full border-4 font-display text-[30px] uppercase tracking-wider transition-transform"
      style={{
        borderColor: enabled ? SLITHER_MAGENTA : 'rgba(255,255,255,0.18)',
        color: enabled ? '#FFFFFF' : 'rgba(255,255,255,0.35)',
        background: on ? `${SLITHER_MAGENTA}66` : enabled ? `${SLITHER_MAGENTA}22` : 'rgba(0,0,0,0.4)',
        boxShadow: on ? `0 0 46px ${SLITHER_MAGENTA}` : enabled ? `0 0 18px ${SLITHER_MAGENTA}55` : 'none',
        transform: on ? 'scale(0.94)' : 'scale(1)',
        touchAction: 'none',
      }}
    >
      <Zap className="h-12 w-12" />
      {t('table.slither.boost', 'Boost')}
    </button>
  );
}
