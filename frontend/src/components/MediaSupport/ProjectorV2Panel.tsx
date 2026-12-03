/**
 * Config ecrans > onglet « Projecteur V2 ».
 *
 * Regle l'ecran « Programmation » du projecteur (/screen/PROJO?vue=programmation,
 * cf. game/screen/ProgrammationScreen.tsx) : fond, evenement mis en avant,
 * titre du programme et encarts QR. Les evenements eux-memes se gerent dans
 * Contenus > Evenements.
 *
 * Backend : /api/projector-v2-config (singleton projector_v2_config,
 * migration 069). L'apercu est l'ecran lui-meme dans une iframe : il montre
 * la config ENREGISTREE.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ExternalLink, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import FileUpload from '../Quiz/FileUpload';
import type { ProgConfig } from '../../game/screen/ProgrammationScreen';

interface EventRow {
  id: string;
  name: string;
  date: string;
  active: boolean;
}

const DEFAULT: ProgConfig = {
  background_type: 'default',
  background_url: null,
  background_youtube_id: null,
  background_dim: 55,
  featured_event_id: null,
  featured_image_url: null,
  featured_label: 'Prochain événement',
  featured_tagline: null,
  program_title: 'Programme et nouveautés',
  events_per_page: 6,
  qr_cards: [],
};

const FONDS: Array<{ value: ProgConfig['background_type']; label: string }> = [
  { value: 'default', label: 'Fond V2' },
  { value: 'image', label: 'Image' },
  { value: 'video', label: 'Vidéo' },
  { value: 'youtube', label: 'YouTube' },
];

const PROD_URL = 'https://invadermaster-frontend-production.up.railway.app/screen/PROJO?vue=programmation';
const STAGING_URL = 'https://invadermaster-frontend-staging.up.railway.app/screen/PROJO?vue=programmation';

/** accepte un ID ou un lien YouTube complet (watch?v=, youtu.be/, shorts/, embed/) */
function youtubeId(saisie: string): string {
  const s = saisie.trim();
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : s;
}

const inputCls =
  'w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent';

const fDate = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export default function ProjectorV2Panel() {
  const [config, setConfig] = useState<ProgConfig>(DEFAULT);
  const [migrationOk, setMigrationOk] = useState(true);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [apercuKey, setApercuKey] = useState(0);

  const load = useCallback(async () => {
    try {
      const [cfg, ev] = await Promise.all([api.get('/api/projector-v2-config'), api.get('/api/events')]);
      const c = cfg.data?.data ?? {};
      setConfig({ ...DEFAULT, ...c, qr_cards: Array.isArray(c.qr_cards) ? c.qr_cards : [] });
      setMigrationOk(cfg.data?.migrationOk !== false);
      const list = ev.data?.items ?? ev.data?.events ?? ev.data;
      setEvents(Array.isArray(list) ? list : []);
    } catch (err: any) {
      const status = err.response?.status;
      toast.error(
        `Chargement du projecteur V2 impossible${status ? ` (${status})` : ''} : ${
          err.response?.data?.message ?? err.message ?? 'erreur inconnue'
        }`,
        { duration: 8000 },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** evenements actifs encore a venir (ou de ce soir), dans l'ordre de l'ecran */
  const aVenir = useMemo(() => {
    const depuis = Date.now() - 6 * 60 * 60 * 1000;
    return events
      .filter((e) => e.active && new Date(e.date).getTime() >= depuis)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [events]);

  const choisiInvalide = config.featured_event_id && !aVenir.some((e) => e.id === config.featured_event_id);

  const set = <K extends keyof ProgConfig>(k: K, v: ProgConfig[K]) => setConfig((p) => ({ ...p, [k]: v }));

  const setCard = (i: number, k: 'title' | 'subtitle' | 'url', v: string) =>
    setConfig((p) => ({ ...p, qr_cards: p.qr_cards.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));

  const save = async () => {
    setSaving(true);
    try {
      await api.put('/api/projector-v2-config', {
        ...config,
        background_youtube_id: config.background_youtube_id ? youtubeId(config.background_youtube_id) : null,
      });
      toast.success('Projecteur V2 enregistré');
      await load();
      setApercuKey((k) => k + 1);
    } catch (err: any) {
      // message du backend + code HTTP : sans eux, « ça ne marche pas » ne
      // dit pas si c'est la migration, les droits ou le serveur
      const status = err.response?.status;
      const msg = err.response?.data?.message ?? err.message ?? 'Erreur inconnue';
      toast.error(`Sauvegarde impossible${status ? ` (${status})` : ''} : ${msg}`, { duration: 8000 });
      if (status === 409) setMigrationOk(false);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-gray-500">Chargement...</p>;

  return (
    <div className="space-y-6">
      {!migrationOk && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>
            Migration non appliquée : exécuter <code>docs/migration-069-projector-v2-config.sql</code> dans le SQL
            Editor Supabase pour pouvoir enregistrer. L'écran affiche déjà les événements avec les réglages par
            défaut.
          </span>
        </div>
      )}

      {/* Apercu */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Aperçu</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <button
              onClick={() => setApercuKey((k) => k + 1)}
              className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-gray-600 hover:bg-gray-50"
            >
              <RefreshCw className="h-4 w-4" /> Rafraîchir
            </button>
            <a href={PROD_URL} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-gray-600 hover:bg-gray-50">
              <ExternalLink className="h-4 w-4" /> Production
            </a>
            <a href={STAGING_URL} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-amber-800 hover:bg-amber-100">
              <ExternalLink className="h-4 w-4" /> Staging
            </a>
          </div>
        </div>
        <div className="aspect-video w-full overflow-hidden rounded-lg border bg-black">
          <iframe
            key={apercuKey}
            title="Aperçu projecteur"
            src="/screen/PROJO?vue=programmation&apercu=1"
            className="h-full w-full border-0"
          />
        </div>
        <p className="mt-2 text-xs text-gray-400">
          L'aperçu montre la configuration enregistrée. Sur le projecteur : Gestion du bar &rsaquo; PROJO &rsaquo; Mode
          d'affichage &rsaquo; « V2 · Programmation ». Un quiz, un battle ou un tournoi lancé prend la main sur cet
          écran, qui revient tout seul au programme ensuite.
        </p>
      </section>

      {/* Fond */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
        <h2 className="text-lg font-semibold">Fond</h2>
        <div className="flex gap-1 rounded-lg bg-gray-100 p-1 w-fit">
          {FONDS.map((f) => (
            <button
              key={f.value}
              onClick={() => set('background_type', f.value)}
              className={`px-4 py-2 text-sm font-medium rounded-md transition ${
                config.background_type === f.value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        {config.background_type === 'image' && (
          <FileUpload label="Image de fond (1920x1080)" accept="image/*" value={config.background_url} onChange={(v) => set('background_url', v)} />
        )}
        {config.background_type === 'video' && (
          <FileUpload label="Vidéo de fond (en boucle, sans son)" accept="video/*" value={config.background_url} onChange={(v) => set('background_url', v)} />
        )}
        {config.background_type === 'youtube' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Vidéo YouTube (lien ou ID)</label>
            <input
              type="text"
              value={config.background_youtube_id ?? ''}
              onChange={(e) => set('background_youtube_id', e.target.value)}
              placeholder="https://www.youtube.com/watch?v=… ou ID"
              className={`${inputCls} font-mono text-sm`}
            />
          </div>
        )}
        {config.background_type !== 'default' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Assombrissement du fond : {config.background_dim} %
            </label>
            <input
              type="range"
              min={0}
              max={90}
              step={5}
              value={config.background_dim}
              onChange={(e) => set('background_dim', Number(e.target.value))}
              className="w-full max-w-md"
            />
            <p className="text-xs text-gray-400">Plus c'est sombre, plus le texte se lit bien au projecteur.</p>
          </div>
        )}
      </section>

      {/* Mise en avant */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
        <h2 className="text-lg font-semibold">Événement mis en avant</h2>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Événement</label>
          <select
            value={config.featured_event_id ?? ''}
            onChange={(e) => set('featured_event_id', e.target.value || null)}
            className={`${inputCls} bg-white`}
          >
            <option value="">Automatique : le prochain événement</option>
            {aVenir.map((e) => (
              <option key={e.id} value={e.id}>
                {fDate.format(new Date(e.date))} — {e.name}
              </option>
            ))}
            {choisiInvalide && <option value={config.featured_event_id!}>(événement passé ou désactivé)</option>}
          </select>
          {choisiInvalide && (
            <p className="mt-1 text-xs text-amber-700">
              L'événement choisi est passé ou désactivé : repasser en « Automatique » ou en choisir un autre.
            </p>
          )}
        </div>
        <FileUpload label="Visuel (affiche de l'événement ; vide = celui de l'onglet « Projecteur »)" accept="image/*" value={config.featured_image_url} onChange={(v) => set('featured_image_url', v)} />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Étiquette</label>
            <input type="text" value={config.featured_label} onChange={(e) => set('featured_label', e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phrase d'accroche</label>
            <input
              type="text"
              value={config.featured_tagline ?? ''}
              onChange={(e) => set('featured_tagline', e.target.value)}
              placeholder="Que la force soit avec toi…"
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* Programme */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
        <h2 className="text-lg font-semibold">Programme</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Titre</label>
            <input type="text" value={config.program_title} onChange={(e) => set('program_title', e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Événements visibles à la fois</label>
            <input
              type="number"
              min={3}
              max={10}
              value={config.events_per_page}
              onChange={(e) => set('events_per_page', Number(e.target.value))}
              className={inputCls}
            />
            <p className="mt-1 text-xs text-gray-400">Au-delà, la liste défile en continu de bas en haut, en boucle.</p>
          </div>
        </div>
        <div className="rounded-lg bg-gray-50 p-4 text-sm text-gray-600">
          <p className="font-medium">
            {aVenir.length} événement{aVenir.length > 1 ? 's' : ''} à l'affiche
          </p>
          <ul className="mt-2 space-y-1 text-xs text-gray-500">
            {aVenir.slice(0, 8).map((e) => (
              <li key={e.id}>
                {fDate.format(new Date(e.date))} — {e.name}
              </li>
            ))}
            {aVenir.length > 8 && <li>…</li>}
          </ul>
          <p className="mt-3 text-xs">
            Les événements (actifs et à venir) viennent de{' '}
            <a href="/contenus/evenements" className="text-primary-500 underline">
              Contenus &rsaquo; Événements
            </a>
            .
          </p>
        </div>
      </section>

      {/* QR */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Encarts QR (bas de l'écran)</h2>
          {config.qr_cards.length < 3 && (
            <button
              onClick={() => set('qr_cards', [...config.qr_cards, { title: '', subtitle: '', url: '' }])}
              className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
            >
              <Plus className="h-4 w-4" /> Ajouter
            </button>
          )}
        </div>
        {config.qr_cards.length === 0 && <p className="text-sm text-gray-400">Aucun encart.</p>}
        {config.qr_cards.map((c, i) => (
          <div key={i} className="grid grid-cols-1 md:grid-cols-[1fr_1fr_1fr_auto] gap-3 items-end border-t pt-4 first:border-t-0 first:pt-0">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Titre</label>
              <input type="text" value={c.title} onChange={(e) => setCard(i, 'title', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Sous-titre</label>
              <input type="text" value={c.subtitle} onChange={(e) => setCard(i, 'subtitle', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Lien du QR (vide = pas de QR)</label>
              <input type="url" value={c.url} onChange={(e) => setCard(i, 'url', e.target.value)} placeholder="https://…" className={inputCls} />
            </div>
            <button
              onClick={() => set('qr_cards', config.qr_cards.filter((_, j) => j !== i))}
              className="p-2 text-gray-400 hover:text-red-500"
              title="Supprimer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </section>

      <div className="flex justify-end">
        <button
          onClick={save}
          disabled={saving}
          className="flex items-center gap-2 px-6 py-2.5 bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition disabled:opacity-50"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          Sauvegarder
        </button>
      </div>
    </div>
  );
}
