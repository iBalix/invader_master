-- Migration 069 : configuration de l'ecran « Programmation » du projecteur V2
--
-- Ecran : /screen/PROJO?vue=programmation (frontend/src/game/screen/ProgrammationScreen.tsx)
-- Reglages : Config ecrans > onglet « Projecteur V2 » (back-office)
--
-- Singleton, comme projector_config (qu'on ne touche pas : projo.php legacy
-- le lit et le reecrit encore). Les evenements listes viennent de la table
-- `events` (Contenus > Evenements), rien n'est duplique ici.
--
-- A executer dans le SQL Editor de Supabase. Idempotente.

CREATE TABLE IF NOT EXISTS public.projector_v2_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Fond : 'default' (degrade de la V2), 'image', 'video' (fichier uploade)
  -- ou 'youtube' (ID de la video, lue en boucle et sans son)
  background_type TEXT NOT NULL DEFAULT 'default'
    CHECK (background_type IN ('default', 'image', 'video', 'youtube')),
  background_url TEXT,
  background_youtube_id TEXT,
  -- assombrissement du fond, 0 (aucun) a 90 (presque noir)
  background_dim INTEGER NOT NULL DEFAULT 55 CHECK (background_dim BETWEEN 0 AND 90),

  -- Mise en avant : un evenement choisi, ou NULL = le prochain evenement a venir
  featured_event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  featured_image_url TEXT,
  featured_label TEXT NOT NULL DEFAULT 'Prochain événement',
  featured_tagline TEXT,

  -- Colonne programme
  program_title TEXT NOT NULL DEFAULT 'Programme et nouveautés',
  -- nombre d'evenements visibles a la fois (au-dela, la liste defile en continu)
  events_per_page INTEGER NOT NULL DEFAULT 6 CHECK (events_per_page BETWEEN 3 AND 10),

  -- Encarts QR en bas : [{ "title": "...", "subtitle": "...", "url": "https://..." }]
  qr_cards JSONB NOT NULL DEFAULT '[]'::jsonb,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

DROP TRIGGER IF EXISTS projector_v2_config_updated_at ON public.projector_v2_config;
CREATE TRIGGER projector_v2_config_updated_at
  BEFORE UPDATE ON public.projector_v2_config
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- RLS : sans policy, le backend (service_role via PostgREST) ne voit rien
-- (cf. CLAUDE.md 4.3)
ALTER TABLE public.projector_v2_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role full access" ON public.projector_v2_config;
CREATE POLICY "service_role full access"
  ON public.projector_v2_config
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- Ligne initiale, reprise des textes de l'ecran actuel (projo.php). Les liens
-- des QR sont a renseigner dans le back-office : sans lien, pas de QR.
INSERT INTO public.projector_v2_config (featured_tagline, qr_cards)
SELECT
  NULL,
  '[
    {"title": "Suivez-nous sur Instagram", "subtitle": "@invadermontpellier", "url": ""},
    {"title": "1 avis = -10% sur votre conso", "subtitle": "Envoie-nous de la force avec 5 étoiles Google", "url": ""}
  ]'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM public.projector_v2_config);

-- Recharge le cache de schema de PostgREST : sans ca, l'API peut ignorer la
-- nouvelle table quelques minutes (erreur PGRST205, onglet « migration non
-- appliquee » alors qu'elle l'est).
NOTIFY pgrst, 'reload schema';
