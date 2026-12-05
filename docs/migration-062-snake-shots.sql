-- Migration 062 : Snake & Shots (snake solo) dans le catalogue des jeux
--
-- NUMERO : 062, parce que 059 (Soli Bar), 060 (Vrai ou faux) et 061
--   (Bar Mined) sont deja prises sur des branches en cours.
--
-- PREREQUIS : migrations 053/054 (catalogue renommé sans _v2 : games,
--   game_images, game_categories, game_category_games) et 058
--   (colonne games.staging_only).
--
-- CONTEXTE :
--   Jeu maison des tables tactiles, jeu SOLO : un Snake arcade à la sauce du
--   bar (pintes à boire, citrons et shots bonus, deux modes Comptoir / Sans
--   fond), jouable au TACTILE uniquement (ni clavier ni manette).
--   Il tourne dans le navigateur de la dalle : pas de session serveur, pas de
--   mode dans game_sessions. Le classement du bar passe par la table
--   game_records existante (migration 051, colonne mode libre : modes
--   'snakeshots-comptoir' et 'snakeshots-sansfond'), rien à créer pour lui.
--   Cette migration ne fait donc QUE l'ajouter au catalogue.
--
-- VISIBILITE : inséré en « staging uniquement » (active = false,
--   staging_only = true, cf. migration 058) : visible sur les tables de
--   staging pour validation, invisible au bar. Le staff l'allume pour la
--   production depuis la fiche du jeu dans le back-office.
--
-- JAQUETTE : servie par le frontend lui-même
--   (frontend/public/games/snakeshots/cover.jpg, 1280x720, 16:9 comme les
--   cartes du catalogue). Chemin relatif : il marche en staging comme en
--   production sans dépendre du Storage Supabase. Remplaçable à tout moment
--   par un upload depuis la fiche du jeu.
--
-- Idempotent : re-run safe.

-- ============================================================
-- 1) Le jeu
-- ============================================================
INSERT INTO public.games
  (name, name_en, subtitle, subtitle_en, description, description_en,
   file_name, console_id, platform, display_order, max_players, player_counts,
   game_type, game_url, cover_url, active, staging_only)
SELECT
  'Snake & Shots', 'Snake & Shots',
  'Le serpent du comptoir', 'The bar counter snake',
  'Le Snake de borne, version bar : bois les pintes pour grandir, attrape les citrons pour maigrir et les shots pour l''happy hour (points ×2), sans jamais te mordre la queue, et grimpe au classement du bar. Le serpent accélère à chaque pinte. Deux modes : Comptoir (bords mortels) et Sans fond (on traverse les bords). Se joue au doigt, avec une croix directionnelle.',
  'The arcade Snake, bar style: drink pints to grow, grab lemons to shrink and shots for happy hour (points ×2), without ever biting your own tail, and climb the bar ranking. The snake speeds up with every pint. Two modes: Counter (deadly edges) and Bottomless (go through the edges). Touch only, with an on-screen D-pad.',
  NULL, NULL, ARRAY['Table']::TEXT[], 16, 1, ARRAY['1']::TEXT[],
  'web', '/table/games/snakeshots', '/games/snakeshots/cover.jpg', false, true
WHERE NOT EXISTS (
  SELECT 1 FROM public.games WHERE game_type = 'web' AND game_url = '/table/games/snakeshots'
);

-- ============================================================
-- 2) Sa jaquette dans la galerie (les cartes des tables lisent game_images)
-- ============================================================
INSERT INTO public.game_images (game_id, image_url, position)
SELECT g.id, '/games/snakeshots/cover.jpg', 0
FROM public.games g
WHERE g.game_type = 'web' AND g.game_url = '/table/games/snakeshots'
  AND NOT EXISTS (
    SELECT 1 FROM public.game_images i
    WHERE i.game_id = g.id AND i.image_url = '/games/snakeshots/cover.jpg'
  );

-- ============================================================
-- 3) Catégorie : avec les autres jeux maison
-- ============================================================
INSERT INTO public.game_category_games (category_id, game_id)
SELECT c.id, g.id
FROM public.game_categories c
JOIN public.games g ON g.game_url = '/table/games/snakeshots' AND g.game_type = 'web'
WHERE c.name = 'Jeux entre tables'
ON CONFLICT DO NOTHING;
