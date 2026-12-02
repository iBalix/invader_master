/**
 * Ecran « Programmation » du projecteur V2 (/screen/PROJO?vue=programmation).
 *
 * - /api/projector-v2-config  (admin, salarie) : lecture / ecriture du singleton
 *   `projector_v2_config` (migration 069), page Config ecrans > Projecteur V2.
 * - /public/projector-v2      (sans auth) : ce que l'ecran affiche, reglages +
 *   evenements de Contenus > Evenements + evenement mis en avant.
 *
 * Tant que la migration 069 n'est pas appliquee, la lecture renvoie les
 * reglages par defaut (l'ecran marche deja avec les evenements) et l'ecriture
 * repond un message explicite.
 */

import { Router } from 'express';
import { supabaseAdmin } from '../config/supabase.js';
import { authMiddleware } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';

const TABLE = 'projector_v2_config';

export const DEFAULT_PROJECTOR_V2_CONFIG = {
  id: null as string | null,
  background_type: 'default',
  background_url: null as string | null,
  background_youtube_id: null as string | null,
  background_dim: 55,
  featured_event_id: null as string | null,
  featured_image_url: null as string | null,
  featured_label: 'Prochain événement',
  featured_tagline: null as string | null,
  program_title: 'Programme et nouveautés',
  events_per_page: 6,
  qr_cards: [] as Array<{ title: string; subtitle: string; url: string }>,
};

type Config = typeof DEFAULT_PROJECTOR_V2_CONFIG;

function tableAbsente(error: { code?: string } | null): boolean {
  return !!error && (error.code === 'PGRST205' || error.code === '42P01');
}

async function lireConfig(): Promise<{ config: Config; migrationOk: boolean }> {
  const { data, error } = await supabaseAdmin.from(TABLE).select('*').limit(1).maybeSingle();
  if (tableAbsente(error)) return { config: { ...DEFAULT_PROJECTOR_V2_CONFIG }, migrationOk: false };
  if (error) throw error;
  return { config: { ...DEFAULT_PROJECTOR_V2_CONFIG, ...(data ?? {}) }, migrationOk: true };
}

const texte = (v: unknown, max = 300): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim().slice(0, max);
  return t || null;
};

const entier = (v: unknown, min: number, max: number, defaut: number): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaut;
};

/** Ne garde que les champs connus, bornes et nettoyes */
function nettoyer(body: Record<string, unknown>): Partial<Config> {
  const d = DEFAULT_PROJECTOR_V2_CONFIG;
  const type = String(body.background_type ?? d.background_type);
  const cards = Array.isArray(body.qr_cards) ? body.qr_cards : [];
  return {
    background_type: ['default', 'image', 'video', 'youtube'].includes(type) ? type : 'default',
    background_url: texte(body.background_url, 1000),
    background_youtube_id: texte(body.background_youtube_id, 100),
    background_dim: entier(body.background_dim, 0, 90, d.background_dim),
    featured_event_id: texte(body.featured_event_id, 64),
    featured_image_url: texte(body.featured_image_url, 1000),
    featured_label: texte(body.featured_label, 60) ?? d.featured_label,
    featured_tagline: texte(body.featured_tagline, 200),
    program_title: texte(body.program_title, 60) ?? d.program_title,
    events_per_page: entier(body.events_per_page, 3, 10, d.events_per_page),
    qr_cards: cards.slice(0, 3).map((c) => {
      const card = (c ?? {}) as Record<string, unknown>;
      return {
        title: texte(card.title, 80) ?? '',
        subtitle: texte(card.subtitle, 120) ?? '',
        url: texte(card.url, 500) ?? '',
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Back-office
// ---------------------------------------------------------------------------

export const projectorV2ConfigRoutes = Router();

projectorV2ConfigRoutes.use(authMiddleware, requireRole('admin', 'salarie'));

projectorV2ConfigRoutes.get('/', async (_req, res) => {
  try {
    const { config, migrationOk } = await lireConfig();
    res.json({ status: 'success', data: config, migrationOk });
  } catch (err) {
    console.error('Get projector v2 config error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

projectorV2ConfigRoutes.put('/', async (req, res) => {
  try {
    const fields = nettoyer((req.body ?? {}) as Record<string, unknown>);
    const { data: existing, error: readError } = await supabaseAdmin
      .from(TABLE)
      .select('id')
      .limit(1)
      .maybeSingle();
    if (tableAbsente(readError)) {
      res.status(409).json({
        status: 'error',
        message:
          "Table projector_v2_config introuvable : appliquer docs/migration-069-projector-v2-config.sql " +
          "dans Supabase (si c'est déjà fait : exécuter NOTIFY pgrst, 'reload schema';)",
      });
      return;
    }
    if (readError) throw readError;

    const query = existing
      ? supabaseAdmin.from(TABLE).update(fields).eq('id', existing.id)
      : supabaseAdmin.from(TABLE).insert(fields);
    const { data, error } = await query.select().single();
    if (error) {
      res.status(400).json({ status: 'error', message: error.message });
      return;
    }
    res.json({ status: 'success', data });
  } catch (err) {
    console.error('Update projector v2 config error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

// ---------------------------------------------------------------------------
// Ecran (public)
// ---------------------------------------------------------------------------

export const projectorV2PublicRoutes = Router();

/**
 * Un evenement reste au programme jusqu'a 6 h apres son heure de debut :
 * celui de ce soir ne disparait pas pendant qu'il a lieu.
 */
const EN_COURS_MS = 6 * 60 * 60 * 1000;

projectorV2PublicRoutes.get('/', async (_req, res) => {
  try {
    const { config } = await lireConfig();
    const depuis = new Date(Date.now() - EN_COURS_MS).toISOString();

    const { data: events, error } = await supabaseAdmin
      .from('events')
      .select('id, name, description, date, icon')
      .eq('active', true)
      .gte('date', depuis)
      .order('date', { ascending: true })
      .limit(40);
    if (error) throw error;
    const list = events ?? [];

    // mise en avant : l'evenement choisi s'il est encore actif, sinon le
    // prochain a venir (meme s'il a ete choisi puis desactive ou supprime)
    let featured = config.featured_event_id
      ? list.find((e) => e.id === config.featured_event_id) ?? null
      : null;
    if (!featured && config.featured_event_id) {
      const { data } = await supabaseAdmin
        .from('events')
        .select('id, name, description, date, icon')
        .eq('id', config.featured_event_id)
        .eq('active', true)
        .maybeSingle();
      featured = data ?? null;
    }
    if (!featured) featured = list.find((e) => new Date(e.date).getTime() >= Date.now()) ?? list[0] ?? null;

    // Visuel : celui de l'onglet Projecteur V2, sinon celui deja saisi dans
    // l'ancien onglet « Projecteur » (projector_config, lu par projo.php)
    if (!config.featured_image_url) {
      const { data: legacy } = await supabaseAdmin
        .from('projector_config')
        .select('next_event_image_url')
        .limit(1)
        .maybeSingle();
      if (legacy?.next_event_image_url) config.featured_image_url = legacy.next_event_image_url;
    }

    res.json({ status: 'success', data: { config, featured, events: list } });
  } catch (err) {
    console.error('Public projector v2 error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});
