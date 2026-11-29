/**
 * Icônes vectorielles légères de Shooter Sweeper (SVG inline, aucun fichier) :
 *   - le SHOT piégé : un verre à shot rempli, mèche allumée (la « mine ») ;
 *   - le DRAPEAU : une pique à cocktail avec son fanion.
 * Dessinées sur une grille 32x32 à traits nets pour rester lisibles de 28 à
 * 110 px, la taille d'une case selon le niveau.
 */

interface IconProps {
  className?: string;
  /** shot qui a fait perdre : verre renversé en rouge */
  exploded?: boolean;
}

export function ShotIcon({ className, exploded }: IconProps) {
  const glass = exploded ? '#FFE955' : '#E8F4FF';
  const liquid = exploded ? '#FF3B5C' : '#FFB627';
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" shapeRendering="crispEdges">
      {/* mèche et étincelle */}
      <path d="M16 9 C16 6 19 6 19 3" fill="none" stroke="#C9C3E8" strokeWidth="1.6" shapeRendering="auto" />
      <rect x="18" y="1" width="3" height="3" fill="#FFE955" />
      <rect x="21" y="0" width="1.5" height="1.5" fill="#FF2BD6" />
      <rect x="16.5" y="0" width="1.5" height="1.5" fill="#33E2FF" />
      {/* verre */}
      <path d="M7 10 H25 L22.5 29 H9.5 Z" fill={glass} fillOpacity="0.18" stroke={glass} strokeWidth="2" strokeLinejoin="round" shapeRendering="auto" />
      {/* liquide */}
      <path d="M8.6 15 H23.4 L21.7 27.5 H10.3 Z" fill={liquid} shapeRendering="auto" />
      {/* reflet */}
      <rect x="11" y="16" width="2" height="8" fill="#FFFFFF" fillOpacity="0.55" />
    </svg>
  );
}

export function FlagIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" shapeRendering="crispEdges">
      {/* pique */}
      <rect x="10" y="4" width="2.5" height="24" fill="#F5F2FF" />
      <rect x="7" y="27" width="8.5" height="2.5" fill="#7B2BFF" />
      {/* fanion */}
      <path d="M12.5 4 L26 9.5 L12.5 15 Z" fill="#FF2BD6" shapeRendering="auto" />
      <path d="M12.5 4 L19 6.6 L12.5 9.5 Z" fill="#FF8AE8" shapeRendering="auto" />
    </svg>
  );
}
