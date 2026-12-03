-- Migration 071 : lien entre un événement du Planning event et l'évènement
-- programmé correspondant (Contenus > Évènements, table `events`).
--
-- PREREQUIS : migration 070 (tables Staff).
--
-- CONTEXTE :
--   Après l'enregistrement d'un événement dans Staff > Planning event, le
--   back-office propose de l'ajouter aux évènements programmés (avec une
--   description et un interrupteur actif / inactif). Cette colonne garde le
--   lien : l'événement n'est proposé qu'une fois, et changer son nom, sa date
--   ou son heure dans le planning met à jour l'évènement programmé.
--
-- FENETRE DE MIGRATION : sans la colonne, la publication fonctionne quand
--   même (backend/src/routes/staffPlanning.ts) mais le lien n'est pas gardé.
--
-- A executer dans le SQL Editor du dashboard Supabase. Idempotente.

ALTER TABLE public.staff_planning_events
  ADD COLUMN IF NOT EXISTS content_event_id UUID REFERENCES public.events(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.staff_planning_events.content_event_id IS
  'Evenement programme (Contenus > Evenements, table events) cree depuis le planning. NULL = pas publie.';

NOTIFY pgrst, 'reload schema';
