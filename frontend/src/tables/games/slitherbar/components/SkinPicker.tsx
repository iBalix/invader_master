/**
 * Sélecteur de skins : 8 cartes (4 x 2), chacune avec un aperçu du serpent
 * dessiné UNE fois en Canvas 2D (pas d'animation, pas d'image chargée).
 * Cibles de 96 px de haut : on vise du doigt sur une dalle vue de biais.
 */

import { memo, useEffect, useRef } from 'react';
import { useT } from '../../../i18n/useT';
import { SKINS, drawSkinPreview } from '../art/skins';

interface Props {
  value: number;
  onChange: (skin: number) => void;
  /** grille plus basse dans les panneaux de jeu */
  compact?: boolean;
}

const Preview = memo(function Preview({ skin, height }: { skin: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawSkinPreview(ref.current, skin);
  }, [skin]);
  return <canvas ref={ref} width={200} height={height} className="h-auto w-full" />;
});

export default function SkinPicker({ value, onChange, compact = false }: Props) {
  const t = useT();
  return (
    <div className="grid grid-cols-4 gap-2.5">
      {SKINS.map((skin, index) => {
        const selected = index === value;
        return (
          <button
            key={skin.id}
            type="button"
            onClick={() => onChange(index)}
            className={`flex flex-col items-center gap-1 rounded-2xl border-2 px-2 pb-2 pt-1 transition-colors active:scale-95 ${
              selected ? 'bg-white/10' : 'border-white/10 bg-black/35'
            }`}
            style={selected ? { borderColor: skin.glow, boxShadow: `0 0 18px ${skin.glow}55` } : undefined}
          >
            <Preview skin={index} height={compact ? 64 : 80} />
            <span
              className="truncate font-display text-[19px] uppercase tracking-wide"
              style={{ color: selected ? skin.glow : 'rgba(255,255,255,0.72)' }}
            >
              {t(skin.nameKey, skin.name)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
