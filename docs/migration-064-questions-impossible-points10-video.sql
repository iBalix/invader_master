-- Migration 064 : questions de quiz — difficulte « Impossible », jusqu'a 10
-- points par question, video uploadee en fichier
--
-- 1. Difficulte « Impossible » : rien a faire en base, `questions.difficulty`
--    est un TEXT[] sans contrainte. Le bareme auto est cote backend
--    (DIFFICULTY_POINTS, backend/src/games/types.ts) : Impossible = 4 pts.
--
-- 2. points_override : la borne passe de 1..5 a 1..10.
--
-- 3. Video en fichier (comme la musique / les images) :
--      video_url      = URL publique du fichier dans le bucket invader-assets
--                       (dossier videos/, upload via POST /api/upload)
--      video_duration = duree en secondes, lue par le back-office a l'upload.
--                       Elle fixe la duree de la phase 'media' plein ecran.
--    Une question a soit une video YouTube, soit une video fichier ; si les
--    deux sont remplies, le fichier l'emporte.
--
-- Idempotent : re-run safe.

ALTER TABLE public.questions DROP CONSTRAINT IF EXISTS questions_points_override_check;
ALTER TABLE public.questions ADD CONSTRAINT questions_points_override_check
  CHECK (points_override IS NULL OR (points_override >= 1 AND points_override <= 10));

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS video_url TEXT,
  ADD COLUMN IF NOT EXISTS video_duration INTEGER;

ALTER TABLE public.questions DROP CONSTRAINT IF EXISTS questions_video_duration_check;
ALTER TABLE public.questions ADD CONSTRAINT questions_video_duration_check
  CHECK (video_duration IS NULL OR video_duration > 0);
