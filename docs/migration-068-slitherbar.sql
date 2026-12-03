-- Migration 068 : Slither Bar (arène multijoueur entre les tables)
--
-- PREREQUIS : migrations 051 (table game_records), 053/054 (catalogue :
--   games, game_images, game_categories, game_category_games), 055 (liste des
--   modes de game_sessions) et 058 (colonne games.staging_only).
--
-- CONTEXTE :
--   Jeu maison des tables tactiles, MULTIJOUEUR TEMPS REEL : une arène
--   partagée par toutes les tables qui la rejoignent, façon Slither.io. La
--   salle (joueurs, hôte, invitations) vit dans game_sessions.runtime, la
--   partie elle-même tourne en mémoire dans le backend (WebSocket
--   /ws/slitherbar), jamais en base. Le classement du bar réutilise
--   game_records (mode 'slitherbar', unité 'pts') : rien à créer.
--
-- A APPLIQUER AVANT le déploiement du code (ou de tout test local, le .env
--   pointant sur la prod) : sans le nouveau mode, la création d'une arène est
--   refusée par la contrainte game_sessions_mode_check.
--
-- VISIBILITE : inséré en « staging uniquement » (active = false,
--   staging_only = true, cf. migration 058) : visible sur les tables de
--   staging pour validation, invisible au bar. Le staff l'allume pour la
--   production depuis la fiche du jeu dans le back-office.
--
-- JAQUETTE : servie par le frontend (frontend/public/games/slitherbar/cover.jpg,
--   1280x720, 16:9 comme les cartes du catalogue). Remplaçable à tout moment
--   par un upload depuis la fiche du jeu.
--
-- Idempotent : re-run safe.

-- ============================================================
-- 1) game_sessions.mode accepte 'slitherbar'
--    (liste de la migration 055 + le nouveau mode)
-- ============================================================
ALTER TABLE public.game_sessions
  DROP CONSTRAINT IF EXISTS game_sessions_mode_check;
ALTER TABLE public.game_sessions
  ADD CONSTRAINT game_sessions_mode_check
  CHECK (mode IN ('quiz', 'battle', 'chess', 'blackjack', 'flappybar', 'tournament', 'barinvaders', 'slitherbar'));

-- ============================================================
-- 2) Le jeu
-- ============================================================
INSERT INTO public.games
  (name, name_en, subtitle, subtitle_en, description, description_en,
   file_name, console_id, platform, display_order, max_players, player_counts,
   game_type, game_url, cover_url, active, staging_only)
SELECT
  'Slither Bar', 'Slither Bar',
  'L''arène de tout le bar', 'The whole bar''s arena',
  'Une seule arène pour toutes les tables : mange les orbes (bulles, glaçons, shots) pour grossir, accélère avec le boost et fais percuter les serpents des autres tables, qui explosent en orbes. Huit skins néon, radar des zones riches, top 5 en direct et classement du bar.',
  'One arena for every table: eat orbs (bubbles, ice cubes, shots) to grow, boost and make the other tables'' snakes crash, bursting into orbs. Eight neon skins, radar of the orb-rich areas, live top 5 and bar ranking.',
  NULL, NULL, ARRAY['Table']::TEXT[], 17, 16, ARRAY['1', '2', '3', '4', '4+']::TEXT[],
  'web', '/table/games/slitherbar', '/games/slitherbar/cover.jpg', false, true
WHERE NOT EXISTS (
  SELECT 1 FROM public.games WHERE game_type = 'web' AND game_url = '/table/games/slitherbar'
);

-- ============================================================
-- 3) Sa jaquette dans la galerie (les cartes des tables lisent game_images)
-- ============================================================
INSERT INTO public.game_images (game_id, image_url, position)
SELECT g.id, '/games/slitherbar/cover.jpg', 0
FROM public.games g
WHERE g.game_type = 'web' AND g.game_url = '/table/games/slitherbar'
  AND NOT EXISTS (
    SELECT 1 FROM public.game_images i
    WHERE i.game_id = g.id AND i.image_url = '/games/slitherbar/cover.jpg'
  );

-- ============================================================
-- 4) Catégorie : avec les autres jeux entre tables
-- ============================================================
INSERT INTO public.game_category_games (category_id, game_id)
SELECT c.id, g.id
FROM public.game_categories c
JOIN public.games g ON g.game_url = '/table/games/slitherbar' AND g.game_type = 'web'
WHERE c.name = 'Jeux entre tables'
ON CONFLICT DO NOTHING;
