-- Migration 067 : games.lobby_quit_button, bouton « Quitter » du lobby de Bar-Man
--
-- PREREQUIS : migration 066 (Bar-Man au catalogue).
--
-- CONTEXTE :
--   Bar-Man se joue à la manette et ne se quitte qu'en maintenant START 3 s.
--   Pour une table sans manette, son lobby peut afficher un bouton tactile
--   « Quitter ». Cette colonne l'allume ou l'éteint depuis la fiche du jeu
--   (back-office, Contenus > Jeux). Elle ne concerne que les jeux à la manette
--   joués sur le master ; les autres jeux l'ignorent. Jamais de bouton pendant
--   la partie, quelle que soit la valeur.
--
-- FENETRE DE MIGRATION : le backend sonde la colonne avant d'écrire
--   (routes/gameRoutes.ts) ; tant qu'elle manque, l'option est ignorée et le
--   bouton reste affiché.
--
-- A executer dans le SQL Editor du dashboard Supabase. Idempotente.

ALTER TABLE public.games
  ADD COLUMN IF NOT EXISTS lobby_quit_button BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN public.games.lobby_quit_button IS
  'Jeux a la manette (Bar-Man) : true = bouton tactile « Quitter » sur le lobby, false = sortie par START maintenu 3 s uniquement. Defaut true.';
