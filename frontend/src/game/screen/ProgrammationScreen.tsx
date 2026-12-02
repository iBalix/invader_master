/**
 * Ecran « Programmation » du projecteur : /screen/PROJO?vue=programmation.
 *
 * Remplace projo.php (legacy) dans la DA de la V2 : evenement mis en avant a
 * gauche, programme a droite (qui defile s'il deborde), encarts QR en bas, sur
 * un fond reglable.
 *
 * Tout se regle dans Config ecrans > Projecteur V2 (table projector_v2_config,
 * migration 069) ; les evenements sont ceux de Contenus > Evenements.
 * L'ecran relit ses donnees chaque minute : une modif du back-office arrive
 * sans recharger le poste.
 *
 * Mise en page dessinee en 1920x1080 (le projecteur) puis mise a l'echelle de
 * la fenetre : l'apercu du back-office (iframe reduite) montre exactement la
 * meme chose.
 */

import { useEffect, useRef, useState } from 'react';
import { QrCanvas } from '../ui/bits';
import '../game.css';

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';
const LARGEUR = 1920;
const HAUTEUR = 1080;
const REFRESH_MS = 60_000;
/** vitesse du defilement du programme : temps pour faire passer une ligne */
const SECONDES_PAR_LIGNE = 4;
/** espace entre deux lignes du programme, en px (dans la ligne, pour un defilement sans a-coup) */
const ECART_LIGNES = 12;
const TZ = 'Europe/Paris';

export interface ProgEvent {
  id: string;
  name: string;
  description: string | null;
  date: string;
  icon: string | null;
}

export interface ProgConfig {
  background_type: 'default' | 'image' | 'video' | 'youtube';
  background_url: string | null;
  background_youtube_id: string | null;
  background_dim: number;
  featured_event_id: string | null;
  featured_image_url: string | null;
  featured_label: string;
  featured_tagline: string | null;
  program_title: string;
  events_per_page: number;
  qr_cards: Array<{ title: string; subtitle: string; url: string }>;
}

interface ProgData {
  config: ProgConfig;
  featured: ProgEvent | null;
  events: ProgEvent[];
}

// ---------------------------------------------------------------------------
// Dates (toujours a l'heure de Paris, quel que soit le fuseau du poste)
// ---------------------------------------------------------------------------

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, ...opts });
const fJour = fmt({ day: 'numeric' });
const fJourSemaine = fmt({ weekday: 'short' });
const fLong = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const fHeure = fmt({ hour: '2-digit', minute: '2-digit' });

/** 19:30 -> 19h30, 20:00 -> 20h */
function heure(d: Date): string {
  const [h, m] = fHeure.format(d).split(':');
  return m === '00' ? `${h}h` : `${h}h${m}`;
}

const sansPoint = (s: string) => s.replace(/\.$/, '');
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function cleJour(d: Date): string {
  return fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

// ---------------------------------------------------------------------------

function useEchelle(): number {
  const calc = () => Math.min(window.innerWidth / LARGEUR, window.innerHeight / HAUTEUR);
  const [echelle, setEchelle] = useState(calc);
  useEffect(() => {
    const onResize = () => setEchelle(calc());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return echelle;
}

function useMaintenant(intervalMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export default function ProgrammationScreen() {
  const [data, setData] = useState<ProgData | null>(null);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    let annule = false;
    const charger = async () => {
      try {
        const res = await fetch(`${API_URL}/public/projector-v2`);
        if (!res.ok) throw new Error(String(res.status));
        const json = await res.json();
        if (!annule && json?.data) {
          setData(json.data as ProgData);
          setErreur(false);
        }
      } catch {
        // backend injoignable : on garde l'affichage precedent
        if (!annule) setErreur(true);
      }
    };
    void charger();
    const t = setInterval(charger, REFRESH_MS);
    return () => {
      annule = true;
      clearInterval(t);
    };
  }, []);

  const echelle = useEchelle();

  return (
    <div className="flex h-dvh w-full items-center justify-center overflow-hidden bg-black">
      <div
        className="relative shrink-0 overflow-hidden text-white"
        style={{ width: LARGEUR, height: HAUTEUR, transform: `scale(${echelle})` }}
      >
        {data ? (
          <Programmation data={data} />
        ) : (
          <div className="game-bg flex h-full items-center justify-center">
            <h1 className="anim-title-glow text-7xl font-black tracking-[0.3em]">INVADER</h1>
            {erreur && <p className="absolute bottom-8 text-lg text-white/30">Connexion au serveur…</p>}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Programmation({ data }: { data: ProgData }) {
  const { config, featured, events } = data;
  const now = useMaintenant(30_000);

  // nombre de lignes visibles a la fois ; au-dela, la liste defile en continu
  const visibles = Math.max(3, Math.min(10, config.events_per_page || 6));

  const qrCards = (config.qr_cards ?? []).filter((c) => c.title || c.subtitle || c.url);

  return (
    <>
      <Fond config={config} />

      <div className="relative z-10 flex h-full flex-col px-20 pb-14 pt-12">
        {/* En-tete */}
        <header className="flex items-end justify-between">
          <h1 className="anim-title-glow text-5xl font-black tracking-[0.3em]">INVADER</h1>
          <div className="text-right">
            <p className="text-5xl font-black tabular-nums">{fHeure.format(now)}</p>
            <p className="mt-1 text-2xl text-white/60">{majuscule(fLong.format(now))}</p>
          </div>
        </header>

        {/* Corps */}
        <main className="mt-10 grid min-h-0 flex-1 grid-cols-[640px_1fr] gap-10">
          <MiseEnAvant config={config} event={featured} />

          <section className="flex min-h-0 flex-col rounded-[2rem] border border-white/10 bg-[#0a0a14]/70 p-10 backdrop-blur-md">
            <div className="flex items-center justify-between">
              <h2 className="text-3xl font-black uppercase tracking-[0.2em] text-cyan-300">
                {config.program_title}
              </h2>
            </div>

            {events.length === 0 ? (
              <div className="flex flex-1 items-center justify-center text-3xl text-white/40">
                Le programme arrive bientôt…
              </div>
            ) : (
              <ListeDefilante
                events={events}
                visibles={visibles}
                featuredId={featured?.id ?? null}
                aujourdhui={cleJour(now)}
              />
            )}
          </section>
        </main>

        {/* Encarts QR */}
        {qrCards.length > 0 && (
          <footer className="mt-8 grid gap-8" style={{ gridTemplateColumns: `repeat(${qrCards.length}, minmax(0, 1fr))` }}>
            {qrCards.map((c, i) => (
              <div
                key={i}
                className="anim-fade-up flex items-center gap-6 rounded-3xl border border-violet-400/30 bg-[#0a0a14]/70 px-7 py-5 backdrop-blur-md"
                style={{ animationDelay: `${0.1 * i}s` }}
              >
                {c.url && <QrCanvas value={c.url} size={112} />}
                <div className="min-w-0">
                  <p className="text-2xl font-black uppercase tracking-wide text-violet-200">{c.title}</p>
                  {c.subtitle && <p className="mt-1 text-xl text-white/60">{c.subtitle}</p>}
                </div>
              </div>
            ))}
          </footer>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------

function Fond({ config }: { config: ProgConfig }) {
  const dim = Math.max(0, Math.min(90, config.background_dim ?? 55)) / 100;
  const yt = config.background_youtube_id?.trim();
  return (
    <div className="absolute inset-0">
      <div className="game-bg absolute inset-0" />
      {config.background_type === 'image' && config.background_url && (
        <img src={config.background_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
      )}
      {config.background_type === 'video' && config.background_url && (
        <video
          src={config.background_url}
          className="absolute inset-0 h-full w-full object-cover"
          autoPlay
          muted
          loop
          playsInline
        />
      )}
      {config.background_type === 'youtube' && yt && (
        // iframe 16:9 plus large que l'ecran pour masquer les bandes et le titre
        <iframe
          title="fond"
          src={`https://www.youtube.com/embed/${encodeURIComponent(yt)}?autoplay=1&mute=1&loop=1&playlist=${encodeURIComponent(yt)}&controls=0&modestbranding=1&playsinline=1&rel=0&showinfo=0&iv_load_policy=3&disablekb=1`}
          allow="autoplay; encrypted-media"
          className="pointer-events-none absolute left-1/2 top-1/2 border-0"
          style={{ width: LARGEUR * 1.2, height: HAUTEUR * 1.2, transform: 'translate(-50%, -50%)' }}
        />
      )}
      {config.background_type !== 'default' && <div className="absolute inset-0 bg-[#0a0a14]" style={{ opacity: dim }} />}
      {/* voile de lisibilite commun, dans les teintes de la V2 */}
      <div className="absolute inset-0 bg-gradient-to-br from-violet-900/20 via-transparent to-cyan-900/20" />
    </div>
  );
}

function MiseEnAvant({ config, event }: { config: ProgConfig; event: ProgEvent | null }) {
  const d = event ? new Date(event.date) : null;
  return (
    <section className="anim-glow flex min-h-0 flex-col overflow-hidden rounded-[2rem] border-2 border-cyan-400/40 bg-[#0a0a14]/75 backdrop-blur-md">
      {config.featured_image_url ? (
        <div className="relative min-h-0 flex-1">
          <img src={config.featured_image_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#0a0a14] to-transparent" />
        </div>
      ) : (
        <div className="flex-1" />
      )}

      <div className="flex flex-col items-center px-10 pb-10 pt-6 text-center">
        <span className="anim-pop rounded-full border border-cyan-400/50 bg-cyan-400/10 px-6 py-2 text-xl font-bold uppercase tracking-[0.3em] text-cyan-300">
          {config.featured_label}
        </span>
        {event && d ? (
          <>
            <h2 className="mt-5 text-balance text-5xl font-black leading-tight">{event.name}</h2>
            <p className="mt-3 text-3xl font-bold text-violet-200">
              {majuscule(fLong.format(d))} · {heure(d)}
            </p>
            {config.featured_tagline && (
              <p className="mt-4 text-balance text-2xl italic text-white/60">{config.featured_tagline}</p>
            )}
          </>
        ) : (
          <p className="mt-5 text-3xl text-white/50">Restez connectés !</p>
        )}
      </div>
    </section>
  );
}

/**
 * Programme : lignes de hauteur fixe (cadre / `visibles`). Tant que tout tient,
 * la liste est immobile. Au-dela, elle defile de bas en haut en continu : la
 * liste est rendue deux fois a la suite et glisse de la hauteur d'une copie,
 * si bien que la fin enchaine sur le debut sans saut ni retour en arriere.
 * Animation 100 % CSS (transform), sans requestAnimationFrame.
 */
function ListeDefilante({
  events,
  visibles,
  featuredId,
  aujourdhui,
}: {
  events: ProgEvent[];
  visibles: number;
  featuredId: string | null;
  aujourdhui: string;
}) {
  const cadre = useRef<HTMLDivElement>(null);
  const [hauteur, setHauteur] = useState(0);
  useEffect(() => {
    const el = cadre.current;
    if (!el) return;
    // offsetHeight ignore le scale() de la scene : hauteur en px 1920x1080
    const mesurer = () => setHauteur(el.offsetHeight);
    mesurer();
    const obs = new ResizeObserver(mesurer);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const defile = events.length > visibles;
  const hLigne = hauteur > 0 ? hauteur / visibles : 0;
  const lignes = defile ? [...events, ...events] : events;
  // relance l'animation quand le programme change (pas a chaque relecture)
  const cle = events.map((e) => `${e.id}${e.date}`).join('|');

  return (
    <div
      ref={cadre}
      className="relative mt-6 min-h-0 flex-1 overflow-hidden"
      style={
        defile
          ? {
              // fondu en haut et en bas : les lignes entrent et sortent en douceur
              maskImage: 'linear-gradient(to bottom, transparent, black 6%, black 94%, transparent)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent, black 6%, black 94%, transparent)',
            }
          : undefined
      }
    >
      {hLigne > 0 && (
        <ul
          key={cle}
          className={defile ? 'anim-prog-defile' : ''}
          style={defile ? { animationDuration: `${events.length * SECONDES_PAR_LIGNE}s` } : undefined}
        >
          {lignes.map((e, i) => (
            <li key={`${e.id}-${i}`} style={{ height: hLigne, paddingBottom: ECART_LIGNES }}>
              <LigneEvenement
                event={e}
                index={defile ? -1 : i}
                misEnAvant={e.id === featuredId}
                aujourdhui={cleJour(new Date(e.date)) === aujourdhui}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LigneEvenement({
  event,
  index,
  misEnAvant,
  aujourdhui,
}: {
  event: ProgEvent;
  /** rang pour l'entree en cascade ; -1 = pas d'animation d'entree (liste qui defile) */
  index: number;
  misEnAvant: boolean;
  aujourdhui: boolean;
}) {
  const d = new Date(event.date);
  return (
    <div
      className={`${index >= 0 ? 'anim-slide-in ' : ''}flex h-full min-h-0 items-center gap-6 overflow-hidden rounded-2xl border px-5 py-2 ${
        misEnAvant ? 'border-cyan-400/50 bg-cyan-400/10' : 'border-white/10 bg-white/5'
      }`}
      style={index >= 0 ? { animationDelay: `${0.07 * index}s` } : undefined}
    >
      <div
        className={`flex h-full max-h-24 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-2 ${
          aujourdhui ? 'border-cyan-300 bg-cyan-300 text-[#0a0a14]' : 'border-violet-400/50 bg-violet-500/10'
        }`}
      >
        <span className="text-lg font-bold uppercase leading-none">{sansPoint(fJourSemaine.format(d))}</span>
        <span className="text-4xl font-black leading-none tabular-nums">{fJour.format(d)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[1.7rem] font-black leading-tight">
          <span className="mr-3 text-cyan-300 tabular-nums">{heure(d)}</span>
          {event.name}
        </p>
        {event.description && <p className="truncate text-xl text-white/60">{event.description}</p>}
      </div>
      {aujourdhui && (
        <span className="shrink-0 rounded-full bg-cyan-300 px-4 py-1.5 text-lg font-black uppercase tracking-wider text-[#0a0a14]">
          Ce soir
        </span>
      )}
    </div>
  );
}
