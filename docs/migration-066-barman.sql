-- Migration 066 : Bar-Man au catalogue des jeux des tables
--
-- PREREQUIS : migrations 053/054 (catalogue games, game_images,
--   game_category_games) et 058 (colonne games.staging_only).
--
-- CONTEXTE :
--   Bar-Man est un jeu web maison joué à la MANETTE (1 à 4) sur le PC master
--   de la table, la dalle du slave dupliquant son image (bascule DDC, comme
--   pendant une partie RetroArch). Il ne crée aucune session de jeu : pas de
--   nouveau mode dans game_sessions, pas de table à créer. Le lancement passe
--   par table_launch_orders comme un émulateur ; le backend reconnaît le jeu à
--   son game_url (backend/src/services/tableLaunch.ts, MIRROR_WEB_GAMES).
--   Voir docs/bar-man/README.md.
--
-- VISIBILITE : "staging uniquement" (active = false, staging_only = true).
--   Le jeu n'apparait QUE sur les tables pointées sur l'environnement staging,
--   le temps de la validation. Pour l'ouvrir au bar : fiche du jeu dans le
--   back-office, cocher "Actif" (ce qui retire "staging uniquement").
--
-- JAQUETTE : servie par le frontend lui-même (frontend/public/covers/), donc
--   déployée avec le code ; URL relative, valable en staging comme en prod.
--
-- A executer dans le SQL Editor du dashboard Supabase. Idempotente.

-- ============================================================
-- 1) Le jeu
-- ============================================================
INSERT INTO public.games
  (name, name_en, subtitle, subtitle_en, description, description_en,
   file_name, console_id, platform, display_order, max_players, player_counts,
   game_type, game_url, cover_url, active, staging_only)
SELECT
  'Bar-Man', 'Bar-Man',
  'La chasse au verre', 'The glass chase',
  'Labyrinthe néon à la manette, de 1 à 4 joueurs : videz tous les verres sans vous faire attraper par les Spiritueux, et buvez une pinte pour les chasser à votre tour. En coop tous ensemble, ou en versus : certains jouent les Fantômes. Les deux écrans de la table affichent la partie.',
  'Neon maze with controllers, 1 to 4 players: drink every glass without getting caught by the Spirits, and down a pint to chase them in turn. Co-op all together, or versus: some players are the Ghosts. Both screens of the table show the game.',
  NULL, NULL, ARRAY['Table']::TEXT[], 17, 4, ARRAY['1', '2', '3', '4']::TEXT[],
  'web', '/table/games/barman', '/covers/bar-man.webp', false, true
WHERE NOT EXISTS (
  SELECT 1 FROM public.games WHERE game_type = 'web' AND game_url = '/table/games/barman'
);

-- ============================================================
-- 2) Jaquette affichée par les vignettes (game_images, position 0)
-- ============================================================
INSERT INTO public.game_images (game_id, image_url, position)
SELECT g.id, '/covers/bar-man.webp', 0
FROM public.games g
WHERE g.game_type = 'web' AND g.game_url = '/table/games/barman'
  AND NOT EXISTS (
    SELECT 1 FROM public.game_images i WHERE i.game_id = g.id AND i.image_url = '/covers/bar-man.webp'
  );

-- ============================================================
-- 3) Catégorie « 4 joueurs » (si elle existe ; nom comparé sans la casse)
-- ============================================================
INSERT INTO public.game_category_games (category_id, game_id)
SELECT c.id, g.id
FROM public.game_categories c
JOIN public.games g ON g.game_url = '/table/games/barman' AND g.game_type = 'web'
WHERE lower(c.name) = '4 joueurs'
ON CONFLICT DO NOTHING;
