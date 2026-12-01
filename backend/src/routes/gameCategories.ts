import { Router } from 'express';
import { supabaseAdmin } from '../config/supabase.js';
import { authMiddleware } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';
import { idsValides, renumeroter } from '../lib/displayOrder.js';
import { normaliserDrapeaux, reglerVisibiliteCategorie } from '../lib/gamesColumns.js';

export const gameCategoryRoutes = Router();

gameCategoryRoutes.use(authMiddleware, requireRole('admin', 'salarie'));

const ALLOWED = [
  'name', 'name_en', 'display_order', 'icon_name', 'color', 'texture_url',
  'active', 'staging_only',
] as const;

function pick(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of ALLOWED) {
    if (key in body) out[key] = body[key];
  }
  normaliserDrapeaux(out);
  return out;
}

gameCategoryRoutes.get('/', async (_req, res) => {
  try {
    const { data: categories, error } = await supabaseAdmin
      .from('game_categories')
      .select('*')
      .order('display_order', { ascending: true })
      .order('name', { ascending: true });

    if (error) throw error;

    const { data: counts } = await supabaseAdmin
      .from('game_category_games')
      .select('category_id');

    const countMap: Record<string, number> = {};
    if (counts) {
      for (const row of counts) {
        countMap[row.category_id] = (countMap[row.category_id] ?? 0) + 1;
      }
    }

    const items = (categories ?? []).map((c) => ({
      ...c,
      gameCount: countMap[c.id] ?? 0,
    }));

    res.json({ status: 'success', items });
  } catch (err) {
    console.error('List game categories error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

// POST /api/game-categories/reorder { ids: [...] } : ordre complet apres
// glisser-deposer, renumerote en 10, 20, 30... (cf. lib/displayOrder.ts).
// Declaree avant /:id pour ne pas etre capturee par PUT/DELETE /:id.
gameCategoryRoutes.post('/reorder', async (req, res) => {
  const ids = idsValides(req.body);
  if (!ids) {
    res.status(400).json({ status: 'error', message: 'ids attendus (liste non vide, sans doublon)' });
    return;
  }
  try {
    await renumeroter('game_categories', ids);
    res.json({ status: 'success' });
  } catch (err) {
    console.error('Reorder game categories error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

gameCategoryRoutes.post('/', async (req, res) => {
  try {
    const fields = pick(req.body);
    await reglerVisibiliteCategorie(fields);
    const { data, error } = await supabaseAdmin
      .from('game_categories')
      .insert(fields)
      .select()
      .single();

    if (error) {
      res.status(400).json({ status: 'error', message: error.message });
      return;
    }

    res.status(201).json({ status: 'success', category: data });
  } catch (err) {
    console.error('Create game category error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

gameCategoryRoutes.put('/:id', async (req, res) => {
  try {
    const fields = pick(req.body);
    await reglerVisibiliteCategorie(fields);
    const { data, error } = await supabaseAdmin
      .from('game_categories')
      .update(fields)
      .eq('id', req.params.id)
      .select()
      .single();

    if (error) {
      res.status(400).json({ status: 'error', message: error.message });
      return;
    }

    res.json({ status: 'success', category: data });
  } catch (err) {
    console.error('Update game category error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

gameCategoryRoutes.delete('/:id', async (req, res) => {
  try {
    const { error } = await supabaseAdmin
      .from('game_categories')
      .delete()
      .eq('id', req.params.id);

    if (error) throw error;

    res.json({ status: 'success' });
  } catch (err) {
    console.error('Delete game category error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});
