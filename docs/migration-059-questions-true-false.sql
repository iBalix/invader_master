-- Migration 059 : type de question « Vrai ou faux » (quiz / blindtest)
--
-- Nouveau type 'true_false' dans public.questions.type. Stockage :
--   answers              = ['Vrai', 'Faux']  (toujours dans cet ordre)
--   correct_answer_index = 0 (Vrai) ou 1 (Faux)
--
-- Au lancement d'une session, le moteur en fait un QCM a deux reponses non
-- melangees, marque `trueFalse` (cf. backend/src/games/quizFlow.ts) : scoring,
-- jokers et revelation sont ceux du QCM, le 50/50 y est refuse.
--
-- La route publique legacy (/api/public/quizzes/:slug, invader_admin /
-- invader_table) ne sert que type = 'qcm' : ces questions n'y apparaissent pas.
--
-- Idempotent : re-run safe.

ALTER TABLE public.questions DROP CONSTRAINT IF EXISTS questions_type_check;
ALTER TABLE public.questions ADD CONSTRAINT questions_type_check
  CHECK (type IN ('qcm', 'estimation', 'free_text', 'true_false'));
