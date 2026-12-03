/**
 * Staff : planning des événements et planning du personnel.
 *
 *   /api/staff/members   employés (nom, couleur, base horaire)
 *   /api/staff/shifts    créneaux de travail, filtrés par ?from=&to= (YYYY-MM-DD)
 *   /api/staff/events    événements du calendrier, filtrés par ?from=&to=
 *
 * Accès par page (Gestion des users > Permissions) :
 *   - staff/planning-event : écrire les événements
 *   - staff/planning-staff : employés et créneaux
 *   - la lecture des événements est ouverte aux deux pages, puisque le planning
 *     staff les rappelle sous chaque jour.
 * Tables : migration 070.
 */

import { Router } from 'express';
import { supabaseAdmin } from '../config/supabase.js';
import { authMiddleware } from '../middleware/auth.js';
import { requirePageAccess } from '../middleware/rbac.js';

export const staffPlanningRoutes = Router();

const PAGE_EVENT = 'staff/planning-event';
const PAGE_STAFF = 'staff/planning-staff';

export const STAFF_EVENT_TYPES = [
  'blindtest',
  'quizz',
  'battle_royal',
  'privatisation',
  'tournoi_mario_kart',
  'tournoi_smash_bros',
  'tournoi_echecs',
  'autre',
] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

staffPlanningRoutes.use(authMiddleware);

function serverError(res: import('express').Response, label: string, err: unknown) {
  console.error(`[staff] ${label}:`, err);
  // PGRST205 = table absente du cache de schema, 42P01 = table inconnue :
  // la migration 070 n'a pas ete appliquee.
  const code = (err as { code?: string } | null)?.code;
  if (code === 'PGRST205' || code === '42P01') {
    res.status(503).json({
      status: 'error',
      message: 'Tables du planning absentes : appliquer docs/migration-070-staff-planning.sql dans Supabase',
    });
    return;
  }
  res.status(500).json({ status: 'error', message: 'Erreur serveur' });
}

type Parsed<T> = { error: string; data?: undefined } | { error?: undefined; data: T };

function trimOrNull(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' ? null : t;
}

function isoOrNull(v: unknown): string | null {
  if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) return null;
  return new Date(v).toISOString();
}

function hhmm(v: unknown): string | null {
  return typeof v === 'string' && TIME_RE.test(v) ? v.slice(0, 5) : null;
}

/** Plage ?from=&to= optionnelle, validée. */
function rangeOf(query: Record<string, unknown>): { from?: string; to?: string } | null {
  const from = query.from;
  const to = query.to;
  if (from !== undefined && (typeof from !== 'string' || !DATE_RE.test(from))) return null;
  if (to !== undefined && (typeof to !== 'string' || !DATE_RE.test(to))) return null;
  return { from: from as string | undefined, to: to as string | undefined };
}

// ─── Employés ────────────────────────────────────────────────────────────────

staffPlanningRoutes.get('/members', requirePageAccess(PAGE_STAFF), async (_req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('staff_members')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (error) throw error;
    res.json({ status: 'success', items: data ?? [] });
  } catch (err) {
    serverError(res, 'members list', err);
  }
});

function memberPayload(body: Record<string, unknown>, partial: boolean): Parsed<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  if (body.name !== undefined || !partial) {
    const name = trimOrNull(body.name);
    if (!name) return { error: 'Nom requis' };
    out.name = name;
  }
  if (body.color !== undefined) {
    if (typeof body.color !== 'string' || !COLOR_RE.test(body.color)) return { error: 'Couleur invalide' };
    out.color = body.color.toUpperCase();
  }
  if (body.base_hours !== undefined) {
    if (body.base_hours === null || body.base_hours === '') out.base_hours = null;
    else {
      const n = Number(body.base_hours);
      if (!Number.isFinite(n) || n < 0 || n > 168) return { error: 'Base horaire invalide' };
      out.base_hours = n;
    }
  }
  if (body.active !== undefined) out.active = Boolean(body.active);
  if (body.sort_order !== undefined) {
    const n = Number(body.sort_order);
    if (Number.isInteger(n)) out.sort_order = n;
  }
  return { data: out };
}

staffPlanningRoutes.post('/members', requirePageAccess(PAGE_STAFF), async (req, res) => {
  try {
    const parsed = memberPayload(req.body ?? {}, false);
    if (parsed.error !== undefined) {
      res.status(400).json({ status: 'error', message: parsed.error });
      return;
    }
    if (parsed.data.sort_order === undefined) {
      const { data: last } = await supabaseAdmin
        .from('staff_members')
        .select('sort_order')
        .order('sort_order', { ascending: false })
        .limit(1);
      parsed.data.sort_order = ((last?.[0]?.sort_order as number | undefined) ?? 0) + 10;
    }
    const { data, error } = await supabaseAdmin.from('staff_members').insert(parsed.data).select().single();
    if (error) throw error;
    res.status(201).json({ status: 'success', data });
  } catch (err) {
    serverError(res, 'member create', err);
  }
});

staffPlanningRoutes.put('/members/:id', requirePageAccess(PAGE_STAFF), async (req, res) => {
  try {
    const parsed = memberPayload(req.body ?? {}, true);
    if (parsed.error !== undefined) {
      res.status(400).json({ status: 'error', message: parsed.error });
      return;
    }
    const { data, error } = await supabaseAdmin
      .from('staff_members')
      .update({ ...parsed.data, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select()
      .single();
    if (error) throw error;
    res.json({ status: 'success', data });
  } catch (err) {
    serverError(res, 'member update', err);
  }
});

staffPlanningRoutes.delete('/members/:id', requirePageAccess(PAGE_STAFF), async (req, res) => {
  try {
    const { error } = await supabaseAdmin.from('staff_members').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ status: 'success' });
  } catch (err) {
    serverError(res, 'member delete', err);
  }
});

// ─── Créneaux ────────────────────────────────────────────────────────────────

staffPlanningRoutes.get('/shifts', requirePageAccess(PAGE_STAFF), async (req, res) => {
  try {
    const range = rangeOf(req.query as Record<string, unknown>);
    if (!range) {
      res.status(400).json({ status: 'error', message: 'Dates invalides (YYYY-MM-DD)' });
      return;
    }
    let q = supabaseAdmin
      .from('staff_shifts')
      .select('*')
      .order('shift_date', { ascending: true })
      .order('start_time', { ascending: true });
    if (range.from) q = q.gte('shift_date', range.from);
    if (range.to) q = q.lte('shift_date', range.to);
    const { data, error } = await q;
    if (error) throw error;
    res.json({ status: 'success', items: data ?? [] });
  } catch (err) {
    serverError(res, 'shifts list', err);
  }
});

function shiftPayload(body: Record<string, unknown>): Parsed<Record<string, unknown>> {
  const staff_id = trimOrNull(body.staff_id);
  if (!staff_id) return { error: 'Employé requis' };
  const shift_date = typeof body.shift_date === 'string' && DATE_RE.test(body.shift_date) ? body.shift_date : null;
  if (!shift_date) return { error: 'Date invalide' };
  const start_time = hhmm(body.start_time);
  const end_time = hhmm(body.end_time);
  if (!start_time || !end_time) return { error: 'Heures invalides' };
  if (start_time === end_time) return { error: "L'heure de fin doit différer de l'heure de début" };
  return { data: { staff_id, shift_date, start_time, end_time, note: trimOrNull(body.note) } };
}

staffPlanningRoutes.post('/shifts', requirePageAccess(PAGE_STAFF), async (req, res) => {
  try {
    const parsed = shiftPayload(req.body ?? {});
    if (parsed.error !== undefined) {
      res.status(400).json({ status: 'error', message: parsed.error });
      return;
    }
    const { data, error } = await supabaseAdmin.from('staff_shifts').insert(parsed.data).select().single();
    if (error) throw error;
    res.status(201).json({ status: 'success', data });
  } catch (err) {
    serverError(res, 'shift create', err);
  }
});

staffPlanningRoutes.put('/shifts/:id', requirePageAccess(PAGE_STAFF), async (req, res) => {
  try {
    const parsed = shiftPayload(req.body ?? {});
    if (parsed.error !== undefined) {
      res.status(400).json({ status: 'error', message: parsed.error });
      return;
    }
    const { data, error } = await supabaseAdmin
      .from('staff_shifts')
      .update({ ...parsed.data, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select()
      .single();
    if (error) throw error;
    res.json({ status: 'success', data });
  } catch (err) {
    serverError(res, 'shift update', err);
  }
});

staffPlanningRoutes.delete('/shifts/:id', requirePageAccess(PAGE_STAFF), async (req, res) => {
  try {
    const { error } = await supabaseAdmin.from('staff_shifts').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ status: 'success' });
  } catch (err) {
    serverError(res, 'shift delete', err);
  }
});

// ─── Événements ──────────────────────────────────────────────────────────────

staffPlanningRoutes.get('/events', requirePageAccess(PAGE_EVENT, PAGE_STAFF), async (req, res) => {
  try {
    const range = rangeOf(req.query as Record<string, unknown>);
    if (!range) {
      res.status(400).json({ status: 'error', message: 'Dates invalides (YYYY-MM-DD)' });
      return;
    }
    let q = supabaseAdmin
      .from('staff_planning_events')
      .select('*')
      .order('event_date', { ascending: true })
      .order('start_time', { ascending: true });
    if (range.from) q = q.gte('event_date', range.from);
    if (range.to) q = q.lte('event_date', range.to);
    const { data, error } = await q;
    if (error) throw error;
    res.json({ status: 'success', items: data ?? [] });
  } catch (err) {
    serverError(res, 'events list', err);
  }
});

function eventPayload(body: Record<string, unknown>): Parsed<Record<string, unknown>> {
  const event_date = typeof body.event_date === 'string' && DATE_RE.test(body.event_date) ? body.event_date : null;
  if (!event_date) return { error: 'Date invalide' };
  const start_time = hhmm(body.start_time);
  if (!start_time) return { error: 'Heure de début invalide' };
  const name = trimOrNull(body.name);
  if (!name) return { error: "Nom de l'événement requis" };
  const event_type = body.event_type as string;
  if (!(STAFF_EVENT_TYPES as readonly string[]).includes(event_type)) return { error: 'Type invalide' };
  const custom_type = event_type === 'autre' ? trimOrNull(body.custom_type) : null;
  if (event_type === 'autre' && !custom_type) return { error: 'Précisez le type pour « Autre »' };
  return { data: { event_date, start_time, name, event_type, custom_type, note: trimOrNull(body.note) } };
}

staffPlanningRoutes.post('/events', requirePageAccess(PAGE_EVENT), async (req, res) => {
  try {
    const parsed = eventPayload(req.body ?? {});
    if (parsed.error !== undefined) {
      res.status(400).json({ status: 'error', message: parsed.error });
      return;
    }
    const { data, error } = await supabaseAdmin.from('staff_planning_events').insert(parsed.data).select().single();
    if (error) throw error;
    res.status(201).json({ status: 'success', data });
  } catch (err) {
    serverError(res, 'event create', err);
  }
});

staffPlanningRoutes.put('/events/:id', requirePageAccess(PAGE_EVENT), async (req, res) => {
  try {
    const parsed = eventPayload(req.body ?? {});
    if (parsed.error !== undefined) {
      res.status(400).json({ status: 'error', message: parsed.error });
      return;
    }
    const { data, error } = await supabaseAdmin
      .from('staff_planning_events')
      .update({ ...parsed.data, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select()
      .single();
    if (error) throw error;

    // Evenement deja publie dans Contenus > Evenements : on garde le nom et la
    // date alignes. starts_at est calcule par le navigateur (heure de Paris),
    // le serveur tournant en UTC.
    const startsAt = isoOrNull(req.body?.starts_at);
    if (data?.content_event_id && startsAt) {
      const { error: syncError } = await supabaseAdmin
        .from('events')
        .update({ name: data.name, date: startsAt })
        .eq('id', data.content_event_id);
      if (syncError) console.error('[staff] event content sync:', syncError);
    }
    res.json({ status: 'success', data });
  } catch (err) {
    serverError(res, 'event update', err);
  }
});

staffPlanningRoutes.delete('/events/:id', requirePageAccess(PAGE_EVENT), async (req, res) => {
  try {
    // ?with_content=1 : supprime aussi l'evenement programme publie depuis le planning.
    if (req.query.with_content === '1') {
      const { data: row } = await supabaseAdmin
        .from('staff_planning_events')
        .select('*')
        .eq('id', req.params.id)
        .maybeSingle();
      const contentId = (row as { content_event_id?: string | null } | null)?.content_event_id;
      if (contentId) {
        const { error: delError } = await supabaseAdmin.from('events').delete().eq('id', contentId);
        if (delError) throw delError;
      }
    }
    const { error } = await supabaseAdmin.from('staff_planning_events').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ status: 'success' });
  } catch (err) {
    serverError(res, 'event delete', err);
  }
});

// ─── Publication dans Contenus > Évènements ──────────────────────────────────

/** Icone de la table `events` (cf. ICON_OPTIONS de components/Events/EventModal). */
const CONTENT_ICON_BY_TYPE: Record<string, string | null> = {
  blindtest: 'Jeu',
  quizz: 'Jeu',
  battle_royal: 'Jeu',
  privatisation: null,
  tournoi_mario_kart: 'Tournoi',
  tournoi_smash_bros: 'Tournoi',
  tournoi_echecs: 'Tournoi',
  autre: null,
};

/**
 * Ajoute un evenement du planning aux evenements programmes (table `events`,
 * page Contenus > Evenements, projecteur et tables tactiles).
 * Body : { description, active, starts_at (ISO) }.
 */
staffPlanningRoutes.post('/events/:id/publish', requirePageAccess(PAGE_EVENT), async (req, res) => {
  try {
    const startsAt = isoOrNull(req.body?.starts_at);
    if (!startsAt) {
      res.status(400).json({ status: 'error', message: 'Date de début invalide' });
      return;
    }
    const { data: ev, error: evError } = await supabaseAdmin
      .from('staff_planning_events')
      .select('*')
      .eq('id', req.params.id)
      .maybeSingle();
    if (evError) throw evError;
    if (!ev) {
      res.status(404).json({ status: 'error', message: 'Événement introuvable' });
      return;
    }
    if (ev.content_event_id) {
      res.status(409).json({ status: 'error', message: 'Événement déjà ajouté aux évènements programmés' });
      return;
    }

    const { data: content, error: insError } = await supabaseAdmin
      .from('events')
      .insert({
        name: ev.name,
        description: trimOrNull(req.body?.description) ?? '',
        date: startsAt,
        icon: CONTENT_ICON_BY_TYPE[ev.event_type as string] ?? null,
        active: req.body?.active === undefined ? true : Boolean(req.body.active),
      })
      .select()
      .single();
    if (insError) throw insError;

    // Lien (migration 071). Colonne absente : la publication reste valable.
    const { data: linked, error: linkError } = await supabaseAdmin
      .from('staff_planning_events')
      .update({ content_event_id: content.id, updated_at: new Date().toISOString() })
      .eq('id', ev.id)
      .select()
      .single();
    if (linkError) console.error('[staff] event content link (migration 071 appliquee ?):', linkError);

    res.status(201).json({ status: 'success', data: { event: linked ?? ev, content_event: content } });
  } catch (err) {
    serverError(res, 'event publish', err);
  }
});
