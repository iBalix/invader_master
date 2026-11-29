-- Migration 059 : Soli Bar (Solitaire solo) au catalogue des jeux
--
-- PREREQUIS : migration 058 (colonne games.staging_only).
--
-- CONTEXTE :
--   Cinquieme jeu web des tables tactiles, le premier en solo : un Klondike
--   joue seul sur sa dalle (frontend/src/tables/games/solibar/). Pas de lobby
--   ni de session : aucun nouveau mode dans game_sessions. Le classement du
--   bar (au nombre de coups, le moins gagne) reutilise game_records (migration
--   051, mode 'solibar', unite 'coups') : rien a creer, la colonne mode n'a
--   pas de contrainte et la policy service_role est deja posee. Seule l'entree
--   catalogue est necessaire pour que le jeu apparaisse dans le lanceur.
--
-- VISIBILITE : "staging uniquement" (active = false, staging_only = true, cf.
--   migration 058) : le jeu n'apparait que sur les tables de staging, pas au
--   bar. Pour l'ouvrir aux clients une fois valide, depuis le back-office
--   (fiche du jeu) : decocher "staging uniquement" puis cocher "actif".
--
-- VIGNETTE : servie par le frontend lui-meme (frontend/public/games/solibar/),
--   URL relative, donc valable sur les tables (meme origine). Pour un usage
--   hors des tables, televerser cover.png depuis la fiche du jeu a la place.
--
-- A appliquer dans le SQL Editor Supabase. Idempotente : re-run safe.

INSERT INTO public.games
  (name, name_en, subtitle, subtitle_en, description, description_en,
   file_name, console_id, platform, display_order, max_players, player_counts,
   game_type, game_url, cover_url, active, staging_only)
SELECT
  'Soli Bar', 'Soli Bar',
  'Le solitaire du comptoir', 'The bar counter solitaire',
  'Le Solitaire classique (Klondike) aux couleurs du bar : monte les quatre couleurs de l''As au Roi. Touche une carte puis sa place, ou fais-la glisser ; le joystick marche aussi. Pioche d''une carte, pas de retour en arrière, bouton Ranger 3 fois par partie. Classement du bar au nombre de coups : le moins de coups gagne.',
  'Classic Solitaire (Klondike) in the bar''s colours: build the four suits from Ace to King. Tap a card then its spot, or drag it; the joystick works too. Draw one card, no going back, Collect button 3 times per game. Bar leaderboard by number of moves: fewest moves wins.',
  NULL, NULL, ARRAY['Table']::TEXT[], 14, 1, ARRAY['1']::TEXT[],
  'web', '/table/games/solibar', NULL, false, true
WHERE NOT EXISTS (
  SELECT 1 FROM public.games WHERE game_type = 'web' AND game_url = '/table/games/solibar'
);

INSERT INTO public.game_images (game_id, image_url, position)
SELECT g.id, '/games/solibar/cover.png', 0
FROM public.games g
WHERE g.game_type = 'web' AND g.game_url = '/table/games/solibar'
  AND NOT EXISTS (SELECT 1 FROM public.game_images i WHERE i.game_id = g.id);

-- meme categorie que les autres jeux maison
INSERT INTO public.game_category_games (category_id, game_id)
SELECT c.id, g.id
FROM public.game_categories c
JOIN public.games g ON g.game_url = '/table/games/solibar' AND g.game_type = 'web'
WHERE c.name = 'Jeux entre tables'
ON CONFLICT DO NOTHING;
