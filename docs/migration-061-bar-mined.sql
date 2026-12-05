-- Migration 061 : Bar Mined (démineur solo) dans le catalogue des jeux
--
-- NUMERO : 061, parce que 059 (Soli Bar) et 060 (Vrai ou faux) sont deja
--   prises sur la branche staging.
--
-- PREREQUIS : migrations 053/054 (catalogue renommé sans _v2 : games,
--   game_images, game_categories, game_category_games) et 058
--   (colonne games.staging_only).
--
-- CONTEXTE :
--   Jeu maison des tables tactiles, jeu SOLO : un
--   Démineur à la sauce du bar (les mines sont des shots piégés, trois
--   niveaux Demi / Pinte / Girafe), jouable au TACTILE uniquement. Il tourne
--   entièrement dans le navigateur
--   de la dalle : pas de session serveur, pas de mode dans game_sessions, pas
--   de record du bar (les meilleurs temps restent dans le localStorage de la
--   dalle). Cette migration ne fait donc QUE l'ajouter au catalogue.
--
-- VISIBILITE : inséré en « staging uniquement » (active = false,
--   staging_only = true, cf. migration 058) : visible sur les tables de
--   staging pour validation, invisible au bar. Le staff l'allume pour la
--   production depuis la fiche du jeu dans le back-office.
--
-- JAQUETTE : servie par le frontend lui-même
--   (frontend/public/games/barmined/cover.jpg, 1280x720, 16:9 comme
--   les cartes du catalogue). Chemin relatif : il marche en staging comme en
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
  'Bar Mined', 'Bar Mined',
  'Le démineur du comptoir', 'The bar counter minesweeper',
  'Le Démineur, version bar : débusque tous les shots piégés sans en avaler un seul. Trois verres au choix (Demi 9×9, Pinte 16×16, Girafe 30×16), premier coup toujours sûr, record de la table par niveau. Se joue au doigt : toucher pour creuser, appui long pour le drapeau.',
  'Minesweeper, bar style: find every trapped shot without downing a single one. Three glasses to choose from (Half 9×9, Pint 16×16, Tower 30×16), first move always safe, table record for each level. Touch only: tap to dig, long press to flag.',
  NULL, NULL, ARRAY['Table']::TEXT[], 15, 1, ARRAY['1']::TEXT[],
  'web', '/table/games/barmined', '/games/barmined/cover.jpg', false, true
WHERE NOT EXISTS (
  SELECT 1 FROM public.games WHERE game_type = 'web' AND game_url = '/table/games/barmined'
);

-- ============================================================
-- 2) Sa jaquette dans la galerie (les cartes des tables lisent game_images)
-- ============================================================
INSERT INTO public.game_images (game_id, image_url, position)
SELECT g.id, '/games/barmined/cover.jpg', 0
FROM public.games g
WHERE g.game_type = 'web' AND g.game_url = '/table/games/barmined'
  AND NOT EXISTS (
    SELECT 1 FROM public.game_images i
    WHERE i.game_id = g.id AND i.image_url = '/games/barmined/cover.jpg'
  );

-- ============================================================
-- 3) Catégorie : avec les autres jeux maison
-- ============================================================
INSERT INTO public.game_category_games (category_id, game_id)
SELECT c.id, g.id
FROM public.game_categories c
JOIN public.games g ON g.game_url = '/table/games/barmined' AND g.game_type = 'web'
WHERE c.name = 'Jeux entre tables'
ON CONFLICT DO NOTHING;
