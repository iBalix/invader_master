-- Migration 072 : animateur assigné à un événement du planning
--
-- PREREQUIS : migration 070 (tables Staff).
--
-- CONTEXTE :
--   Page Evenement > Events à animer (/evenements/animations). Les animateurs
--   (en général des comptes au rôle « externe », à qui on coche la permission
--   « Events à animer ») voient les événements à venir du Planning event et
--   s'assignent dessus : un animateur par événement, premier arrivé premier
--   servi. Limite : 2 blindtests et 2 quizz par personne et par mois (contrôlée
--   par le backend, cf. ANIMATION_QUOTAS dans backend/src/routes/staffPlanning.ts).
--   Un admin peut retirer ou remplacer l'animateur.
--
-- A executer dans le SQL Editor du dashboard Supabase. Idempotente.

ALTER TABLE public.staff_planning_events
  ADD COLUMN IF NOT EXISTS animator_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS animator_assigned_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS staff_planning_events_animator_idx
  ON public.staff_planning_events (animator_id, event_date);

COMMENT ON COLUMN public.staff_planning_events.animator_id IS
  'Animateur (profiles.id) qui s''est assigne a l''evenement. NULL = place libre.';

NOTIFY pgrst, 'reload schema';
