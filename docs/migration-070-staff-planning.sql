-- Migration 070 : Staff — planning des événements et planning du personnel
--
-- CONTEXTE :
--   Nouvelle rubrique « Staff » du back-office (Sidebar > Staff) :
--     - /staff/planning-event : calendrier mensuel des événements du bar
--       (blindtest, quizz, battle royal, privatisation, tournois…).
--     - /staff/planning-staff : planning hebdomadaire des employés (créneaux
--       colorés par employé, total d'heures calculé, export PDF). Les
--       événements du planning event y sont rappelés sous chaque jour.
--   Accès par les cases « Staff - Planning event » / « Staff - Planning staff »
--   de Gestion des users > Permissions par rôle (l'admin a toujours tout).
--
-- TABLES :
--   staff_members          employés du planning (indépendants des comptes
--                          back-office : un extra n'a pas besoin de login)
--   staff_shifts           créneaux de travail. end_time <= start_time veut
--                          dire que le créneau finit le lendemain (ex. 19h-01h)
--   staff_planning_events  événements du calendrier
--
-- A executer dans le SQL Editor du dashboard Supabase. Idempotente.

CREATE TABLE IF NOT EXISTS public.staff_members (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  color       TEXT NOT NULL DEFAULT '#00B0F0',
  base_hours  NUMERIC(5,2),
  active      BOOLEAN NOT NULL DEFAULT true,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON COLUMN public.staff_members.base_hours IS
  'Base indispensable de volume horaire hebdomadaire (affichee a cote du total calcule).';

CREATE TABLE IF NOT EXISTS public.staff_shifts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id    UUID NOT NULL REFERENCES public.staff_members(id) ON DELETE CASCADE,
  shift_date  DATE NOT NULL,
  start_time  TIME NOT NULL,
  end_time    TIME NOT NULL,
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS staff_shifts_date_idx ON public.staff_shifts (shift_date);

COMMENT ON COLUMN public.staff_shifts.end_time IS
  'Si end_time <= start_time, le creneau se termine le lendemain (ex. 19:00 -> 01:00).';

CREATE TABLE IF NOT EXISTS public.staff_planning_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_date   DATE NOT NULL,
  start_time   TIME NOT NULL,
  name         TEXT NOT NULL,
  event_type   TEXT NOT NULL CHECK (event_type IN (
                 'blindtest', 'quizz', 'battle_royal', 'privatisation',
                 'tournoi_mario_kart', 'tournoi_smash_bros', 'tournoi_echecs', 'autre')),
  custom_type  TEXT,
  note         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS staff_planning_events_date_idx ON public.staff_planning_events (event_date);

-- RLS : le backend passe par service_role, qui ne bypass PAS la RLS (cf. CLAUDE.md 4.3).
ALTER TABLE public.staff_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_planning_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role full access" ON public.staff_members;
CREATE POLICY "service_role full access" ON public.staff_members
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "service_role full access" ON public.staff_shifts;
CREATE POLICY "service_role full access" ON public.staff_shifts
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "service_role full access" ON public.staff_planning_events;
CREATE POLICY "service_role full access" ON public.staff_planning_events
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Seed : l'équipe actuelle, avec les couleurs du planning papier.
-- Seulement si la table est vide (relancer la migration ne duplique rien).
INSERT INTO public.staff_members (name, color, base_hours, sort_order)
SELECT v.name, v.color, v.base_hours, v.sort_order
FROM (VALUES
  ('Jean-Marc', '#00B050', 28::numeric, 10),
  ('Noah',      '#FF0000', 11.5::numeric, 20),
  ('Eleonore',  '#00B0F0', 19::numeric, 30),
  ('François',  '#FFFF00', 12::numeric, 40)
) AS v(name, color, base_hours, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.staff_members);

-- Recharge le cache de schema de PostgREST (sinon l'API ne voit pas les tables tout de suite).
NOTIFY pgrst, 'reload schema';
