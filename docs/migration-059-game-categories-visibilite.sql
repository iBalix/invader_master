-- Migration 059 : visibilite des categories de jeux (active / staging_only)
--
-- POURQUOI. Meme besoin que la migration 058 pour les jeux : pouvoir masquer
-- une categorie des tables tactiles, ou la montrer uniquement sur
-- l'environnement staging (qui partage cette base avec la production).
--
-- SEMANTIQUE (identique a games, cf. migration 058) :
--   active = true                          -> visible partout (bar et staging)
--   active = false, staging_only = true    -> visible en staging seulement
--   active = false, staging_only = false   -> masquee partout
-- Le backend garantit a l'ecriture que les deux ne sont jamais vrais ensemble
-- (backend/src/routes/gameCategories.ts).
--
-- ATTENTION. Contrairement aux jeux, le code de production anterieur a cette
-- migration ne filtre PAS les categories : tant que ce code n'est pas fusionne
-- dans main, une categorie inactive ou "staging uniquement" reste visible au bar.
--
-- FENETRE DE MIGRATION. Le backend sonde la presence des colonnes : tant
-- qu'elles manquent, toutes les categories restent visibles et rien ne casse.
--
-- A executer dans le SQL Editor du dashboard Supabase. Idempotente.

ALTER TABLE public.game_categories
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.game_categories
  ADD COLUMN IF NOT EXISTS staging_only BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.game_categories.active IS
  'false = categorie masquee sur les tables tactiles. Defaut true.';
COMMENT ON COLUMN public.game_categories.staging_only IS
  'true = categorie visible uniquement sur l''environnement staging (toujours avec active = false). Defaut false.';
