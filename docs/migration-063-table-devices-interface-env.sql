-- Migration 063 : environnement qui sert chaque dalle (production / staging)
--
-- CONTEXTE :
--   La page Gestion du bar peut basculer une table sur l'interface de staging
--   (bouton « Passer en staging » de la fiche d'une table). Production et
--   staging partagent cette base : il faut savoir quelles tables sont restees
--   sur staging pour ne pas en oublier une en plein service.
--
--   Le battement de coeur des dalles (POST /public/tables/heartbeat, toutes
--   les 30 s) ecrit desormais ici le nom de l'environnement du backend qui le
--   recoit : 'production', 'staging', ou 'local' sur un poste de dev. Une table
--   revenue en production s'y redeclare donc toute seule au battement suivant.
--
-- NULL = dalle jamais vue depuis cette migration. Pas de contrainte CHECK : la
--   valeur vient du backend (config/runtime.ts), pas d'un formulaire.
--
-- Tant que cette migration n'est pas appliquee, le backend continue a mettre a
-- jour last_seen_at sans cette colonne (cf. backend/src/lib/tableDevicesColumns.ts)
-- et le plan n'affiche simplement aucun badge.
--
-- A appliquer dans le SQL Editor Supabase. Idempotente.

ALTER TABLE public.table_devices
  ADD COLUMN IF NOT EXISTS interface_env TEXT;
