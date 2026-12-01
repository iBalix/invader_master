import { Router } from 'express';
import { supabaseAdmin } from '../config/supabase.js';
import { boardsForGame, clearBoard, summarizeBoard, type RecordBoard } from '../games/recordBoards.js';
import { idsValides, renumeroter } from '../lib/displayOrder.js';
import { normaliserDrapeaux, reglerVisibilite } from '../lib/gamesColumns.js';
import { authMiddleware } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';

export const gameRoutes = Router();

gameRoutes.use(authMiddleware, requireRole('admin', 'salarie'));

const ALLOWED = [
  'name', 'name_en', 'subtitle', 'subtitle_en', 'description', 'description_en',
  'file_name', 'console_id', 'platform', 'competition', 'competition_link',
  'cover_url', 'display_order', 'max_players', 'player_counts',
  'youtube_video_id', 'youtube_start_sec', 'youtube_duration_sec',
  'control_a', 'control_b', 'control_x', 'control_y',
  'control_l', 'control_r', 'control_start', 'control_select',
  'special_note', 'game_type', 'game_url', 'active', 'staging_only',
  'lobby_quit_button',
] as const;

/** configurations de joueurs, alignees une a une sur les puces de filtre */
const PLAYER_COUNTS = ['1', '2', '3', '4', '4+'] as const;

function pick(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of ALLOWED) {
    if (key in body) out[key] = body[key];
  }
  // game_type : vocabulaire fermé (le CHECK SQL protège aussi, mais on évite
  // un 500 PostgREST opaque sur une valeur farfelue)
  if ('game_type' in out && out.game_type !== 'emulator' && out.game_type !== 'web') {
    delete out.game_type;
  }
  // active / staging_only : booleens stricts (cf. normaliserDrapeaux)
  normaliserDrapeaux(out);
  // bouton « Quitter » du lobby (Bar-Man) : booleen strict, vrai par defaut
  if ('lobby_quit_button' in out) out.lobby_quit_button = out.lobby_quit_button !== false;
  // Clamp max_players to 1-20 (Flappy Bar accueille tout le bar, CHECK releve
  // a 20 par docs/migration-051-flappybar.sql)
  if (out.max_players != null) {
    const n = Number(out.max_players);
    if (Number.isFinite(n)) out.max_players = Math.max(1, Math.min(20, Math.round(n)));
    else delete out.max_players;
  }
  // player_counts : vocabulaire ferme, aligne sur les puces de filtre des
  // bornes. C'est un ENSEMBLE de configurations supportees, pas un plafond :
  // les echecs valent ['2'] et ne doivent pas ressortir sous "1 joueur".
  // Le CHECK SQL protege aussi, mais on evite un 500 PostgREST opaque.
  if ('player_counts' in out) {
    const brut = Array.isArray(out.player_counts) ? out.player_counts : [];
    const retenus = PLAYER_COUNTS.filter((v) => brut.includes(v));
    out.player_counts = retenus;
    // max_players est DERIVE des tags, jamais saisi : deux champs decrivant le
    // meme fait finissent toujours par diverger. Il ne sert plus qu'a deux
    // choses, l'affichage et le repli des bornes quand player_counts est vide.
    // '4+' vaut 8, le plafond du CHECK depuis migration-046 (blackjack en
    // reseau) ; sinon on prend le tag le plus haut.
    if (retenus.length > 0) {
      out.max_players = retenus.includes('4+')
        ? 8
        : Math.max(...retenus.map((v) => Number(v)));
    }
  }
  // Sanitize youtube_start_sec / youtube_duration_sec (integers >= 0)
  for (const k of ['youtube_start_sec', 'youtube_duration_sec'] as const) {
    if (out[k] != null && out[k] !== '') {
      const n = Number(out[k]);
      if (Number.isFinite(n) && n >= 0) out[k] = Math.round(n);
      else out[k] = null;
    }
  }
  return out;
}

gameRoutes.get('/', async (req, res) => {
  try {
    const { search } = req.query;

    let query = supabaseAdmin
      .from('games')
      .select('*')
      .order('display_order', { ascending: true })
      .order('name', { ascending: true });

    if (typeof search === 'string' && search.trim()) {
      query = query.ilike('name', `%${search.trim()}%`);
    }

    const { data, error } = await query;
    if (error) throw error;

    const { data: consoles } = await supabaseAdmin
      .from('game_consoles')
      .select('id, name, display_name');
    const consoleMap = new Map(
      (consoles ?? []).map((c) => [c.id, { name: c.name, display_name: c.display_name }]),
    );

    const { data: catLinks } = await supabaseAdmin
      .from('game_category_games')
      .select('game_id, category_id');
    const { data: cats } = await supabaseAdmin.from('game_categories').select('id, name');
    const catMap = new Map((cats ?? []).map((c) => [c.id, c.name]));

    const gameCats: Record<string, string[]> = {};
    if (catLinks) {
      for (const l of catLinks) {
        if (!gameCats[l.game_id]) gameCats[l.game_id] = [];
        const name = catMap.get(l.category_id);
        if (name) gameCats[l.game_id].push(name);
      }
    }

    const items = (data ?? []).map((g) => {
      const c = consoleMap.get(g.console_id);
      return {
        ...g,
        console_name: c?.name ?? null,
        console_display_name: c?.display_name ?? null,
        categories: gameCats[g.id] ?? [],
      };
    });

    res.json({ status: 'success', items });
  } catch (err) {
    console.error('List games error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

// POST /api/games/reorder { ids: [...] } : ordre complet apres glisser-deposer,
// renumerote en 10, 20, 30... (cf. lib/displayOrder.ts).
gameRoutes.post('/reorder', async (req, res) => {
  const ids = idsValides(req.body);
  if (!ids) {
    res.status(400).json({ status: 'error', message: 'ids attendus (liste non vide, sans doublon)' });
    return;
  }
  try {
    await renumeroter('games', ids);
    res.json({ status: 'success' });
  } catch (err) {
    console.error('Reorder games error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

gameRoutes.get('/:id', async (req, res) => {
  try {
    const { data: game, error } = await supabaseAdmin
      .from('games')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (error || !game) {
      res.status(404).json({ status: 'error', message: 'Jeu introuvable' });
      return;
    }

    const { data: images } = await supabaseAdmin
      .from('game_images')
      .select('id, image_url, position')
      .eq('game_id', game.id)
      .order('position', { ascending: true });

    const { data: catLinks } = await supabaseAdmin
      .from('game_category_games')
      .select('category_id')
      .eq('game_id', game.id);

    let console_: unknown = null;
    if (game.console_id) {
      const { data } = await supabaseAdmin
        .from('game_consoles')
        .select('id, name, display_name, library, logo_url')
        .eq('id', game.console_id)
        .single();
      console_ = data;
    }

    res.json({
      status: 'success',
      game: {
        ...game,
        images: images ?? [],
        category_ids: (catLinks ?? []).map((l) => l.category_id),
        console: console_,
      },
    });
  } catch (err) {
    console.error('Get game error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

/**
 * La colonne player_counts existe-t-elle deja ?
 *
 * migration-047 s'applique a la main dans le SQL Editor (convention du projet),
 * donc le code peut etre deploye avant. Sans ce garde-fou, PostgREST refuserait
 * tout enregistrement de jeu ("column games.player_counts does not exist")
 * entre les deux : le back-office serait casse pour une migration en retard.
 *
 * On sonde avant chaque enregistrement et on retire simplement le champ tant que
 * la colonne manque. Seul le succes est memorise, JAMAIS l'absence : la
 * migration s'applique en base sans redemarrer le backend, et un cache negatif
 * obligerait a redeployer pour que les tags se remettent a fonctionner. Le cout
 * de la sonde est donc un select limit 1 par sauvegarde, uniquement pendant la
 * fenetre degradee. A retirer quand la migration sera passee partout.
 */
let colonneTagsVue = false;

async function colonneTagsPresente(): Promise<boolean> {
  if (colonneTagsVue) return true;
  const { error } = await supabaseAdmin.from('games').select('player_counts').limit(1);
  if (error) {
    console.warn(
      '[games] colonne player_counts absente, tags de joueurs ignores a l\'ecriture. Appliquer docs/migration-047-games-v2-player-counts.sql.',
    );
    return false;
  }
  colonneTagsVue = true;
  return true;
}

/**
 * La colonne lobby_quit_button existe-t-elle deja ? (docs/migration-067)
 * Meme sonde que colonneTagsPresente : tant qu'elle manque, le champ est
 * retire de l'ecriture au lieu de casser l'enregistrement du jeu.
 */
let colonneQuitterVue = false;

async function colonneQuitterPresente(): Promise<boolean> {
  if (colonneQuitterVue) return true;
  const { error } = await supabaseAdmin.from('games').select('lobby_quit_button').limit(1);
  if (error) {
    console.warn(
      '[games] colonne lobby_quit_button absente, option ignoree a l\'ecriture. Appliquer docs/migration-067-games-lobby-quit-button.sql.',
    );
    return false;
  }
  colonneQuitterVue = true;
  return true;
}

gameRoutes.post('/', async (req, res) => {
  try {
    const { category_ids, images } = req.body;
    const fields = pick(req.body);
    if (!(await colonneTagsPresente())) delete fields.player_counts;
    if ('lobby_quit_button' in fields && !(await colonneQuitterPresente())) delete fields.lobby_quit_button;
    await reglerVisibilite(fields);

    const { data: game, error } = await supabaseAdmin
      .from('games')
      .insert(fields)
      .select()
      .single();

    if (error || !game) {
      res.status(400).json({ status: 'error', message: error?.message ?? 'Erreur insertion' });
      return;
    }

    if (Array.isArray(category_ids) && category_ids.length > 0) {
      const links = category_ids.map((cid: string) => ({
        category_id: cid,
        game_id: game.id,
      }));
      const { error: cErr } = await supabaseAdmin.from('game_category_games').insert(links);
      if (cErr) {
        await supabaseAdmin.from('games').delete().eq('id', game.id);
        res.status(400).json({ status: 'error', message: `Catégories: ${cErr.message}` });
        return;
      }
    }

    if (Array.isArray(images) && images.length > 0) {
      const imgRows = images.map((url: string, i: number) => ({
        game_id: game.id,
        image_url: url,
        position: i,
      }));
      const { error: iErr } = await supabaseAdmin.from('game_images').insert(imgRows);
      if (iErr) {
        await supabaseAdmin.from('games').delete().eq('id', game.id);
        res.status(400).json({ status: 'error', message: `Images: ${iErr.message}` });
        return;
      }
    }

    res.status(201).json({ status: 'success', game });
  } catch (err) {
    console.error('Create game error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

gameRoutes.put('/:id', async (req, res) => {
  try {
    const { category_ids, images } = req.body;
    const fields = pick(req.body);
    if (!(await colonneTagsPresente())) delete fields.player_counts;
    if ('lobby_quit_button' in fields && !(await colonneQuitterPresente())) delete fields.lobby_quit_button;
    await reglerVisibilite(fields);

    // On selectionne la ligne mise a jour pour detecter un update silencieux
    // (RLS qui filtre, ID invalide). Sans ca, PostgREST renvoie 204 meme si 0
    // ligne touchee et le client pense que ca a marche.
    const { data: updated, error } = await supabaseAdmin
      .from('games')
      .update(fields)
      .eq('id', req.params.id)
      .select('id');

    if (error) {
      res.status(400).json({ status: 'error', message: error.message });
      return;
    }
    if (!updated || updated.length === 0) {
      res.status(409).json({
        status: 'error',
        message:
          "Aucune ligne modifiee (ID introuvable ou RLS bloque l'update). Verifier la cle SUPABASE_SERVICE_ROLE_KEY du backend.",
      });
      return;
    }

    if (Array.isArray(category_ids)) {
      await supabaseAdmin
        .from('game_category_games')
        .delete()
        .eq('game_id', req.params.id);
      if (category_ids.length > 0) {
        const links = category_ids.map((cid: string) => ({
          category_id: cid,
          game_id: req.params.id,
        }));
        await supabaseAdmin.from('game_category_games').insert(links);
      }
    }

    if (Array.isArray(images)) {
      await supabaseAdmin.from('game_images').delete().eq('game_id', req.params.id);
      if (images.length > 0) {
        const imgRows = images.map((url: string, i: number) => ({
          game_id: req.params.id,
          image_url: url,
          position: i,
        }));
        await supabaseAdmin.from('game_images').insert(imgRows);
      }
    }

    const { data: game } = await supabaseAdmin
      .from('games')
      .select('*')
      .eq('id', req.params.id)
      .single();

    res.json({ status: 'success', game });
  } catch (err) {
    console.error('Update game error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

/** classements du jeu :id ; null si le jeu n'existe pas */
async function boardsOfGame(id: string): Promise<RecordBoard[] | null> {
  const { data, error } = await supabaseAdmin
    .from('games')
    .select('game_type, game_url')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data ? boardsForGame(data) : null;
}

/**
 * Classements du jeu (table game_records). items = [] pour un jeu sans
 * classement : la fiche n'affiche alors rien.
 */
gameRoutes.get('/:id/records', async (req, res) => {
  try {
    const boards = await boardsOfGame(req.params.id);
    if (!boards) {
      res.status(404).json({ status: 'error', message: 'Jeu introuvable' });
      return;
    }
    const items = await Promise.all(boards.map((b) => summarizeBoard(b)));
    res.json({ status: 'success', items });
  } catch (err) {
    console.error('Get game records error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

/**
 * Remise a zero d'un classement du jeu (irreversible, confirmee cote front).
 * ?mode=<game_records.mode> obligatoire quand le jeu en a plusieurs
 * (Snake & Shots) ; facultatif sinon.
 */
gameRoutes.delete('/:id/records', async (req, res) => {
  try {
    const boards = await boardsOfGame(req.params.id);
    if (!boards) {
      res.status(404).json({ status: 'error', message: 'Jeu introuvable' });
      return;
    }
    if (boards.length === 0) {
      res.status(400).json({ status: 'error', message: "Ce jeu n'a pas de classement" });
      return;
    }
    const mode = typeof req.query.mode === 'string' ? req.query.mode : null;
    const board = mode ? boards.find((b) => b.mode === mode) : boards.length === 1 ? boards[0] : undefined;
    if (!board) {
      res.status(400).json({ status: 'error', message: 'Classement inconnu pour ce jeu' });
      return;
    }
    const deleted = await clearBoard(board);
    console.log(`[games] classement "${board.mode}" vide par ${req.user?.email ?? '?'} (${deleted} ligne(s))`);
    res.json({ status: 'success', data: { mode: board.mode, deleted } });
  } catch (err) {
    console.error('Clear game records error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});

gameRoutes.delete('/:id', async (req, res) => {
  try {
    const { error } = await supabaseAdmin
      .from('games')
      .delete()
      .eq('id', req.params.id);

    if (error) throw error;

    res.json({ status: 'success' });
  } catch (err) {
    console.error('Delete game error:', err);
    res.status(500).json({ status: 'error', message: 'Erreur serveur' });
  }
});
