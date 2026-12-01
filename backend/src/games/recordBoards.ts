/**
 * Classements du bar vus depuis le back-office : quels jeux du catalogue en
 * tiennent un, et la remise a zero demandee depuis la fiche du jeu.
 *
 * Les records eux-memes vivent dans game_records (migration 051), un mode par
 * classement. Ce module ne fait que relier une fiche de jeu (games.game_url)
 * a ses modes. Volontairement autonome (aucun import des moteurs de jeu) : un
 * jeu reference ici mais pas encore deploye n'a simplement pas de fiche, donc
 * rien ne s'affiche.
 *
 * Nouveau jeu a classement : ajouter son entree dans BOARDS_BY_URL.
 * Bar Mined n'y est pas : ses meilleurs temps restent en localStorage sur la
 * dalle, il n'a pas de classement du bar.
 */

import { supabaseAdmin } from '../config/supabase.js';
import { broadcastTopic } from './realtime.js';

export interface RecordBoard {
  /** game_records.mode */
  mode: string;
  /** libelle affiche sur la fiche (utile quand un jeu a plusieurs classements) */
  label: string;
  /** 'high' : le plus grand score gagne ; 'low' : le plus petit (Soli Bar) */
  better: 'high' | 'low';
  /** topic temps reel ecoute par les dalles : un 'sync' leur fait recharger le classement */
  topic: string;
}

const BOARDS_BY_URL: Record<string, RecordBoard[]> = {
  '/table/games/flappybar': [
    { mode: 'flappybar', label: 'Classement', better: 'high', topic: 'flappybar:records' },
  ],
  '/table/games/barinvaders': [
    { mode: 'barinvaders', label: 'Classement', better: 'high', topic: 'barinvaders:records' },
  ],
  '/table/games/slitherbar': [
    { mode: 'slitherbar', label: 'Classement', better: 'high', topic: 'slitherbar:records' },
  ],
  '/table/games/solibar': [
    { mode: 'solibar', label: 'Classement', better: 'low', topic: 'solibar:records' },
  ],
  '/table/games/snakeshots': [
    { mode: 'snakeshots-comptoir', label: 'Mode Comptoir', better: 'high', topic: 'snakeshots/comptoir:records' },
    { mode: 'snakeshots-sansfond', label: 'Mode Sans fond', better: 'high', topic: 'snakeshots/sansfond:records' },
  ],
};

/** classements d'un jeu du catalogue ([] s'il n'en a pas) */
export function boardsForGame(game: { game_type?: string | null; game_url?: string | null }): RecordBoard[] {
  if (game.game_type !== 'web' || !game.game_url) return [];
  const url = game.game_url.trim().split(/[?#]/)[0].replace(/\/+$/, '');
  return BOARDS_BY_URL[url] ?? [];
}

export interface BoardSummary {
  mode: string;
  label: string;
  count: number;
  top: { rank: number; pseudo: string; score: number; unit: string; achievedAt: string }[];
}

export async function summarizeBoard(board: RecordBoard, limit = 5): Promise<BoardSummary> {
  const [countRes, topRes] = await Promise.all([
    supabaseAdmin
      .from('game_records')
      .select('id', { count: 'exact', head: true })
      .eq('mode', board.mode),
    supabaseAdmin
      .from('game_records')
      .select('pseudo, score, unit, achieved_at')
      .eq('mode', board.mode)
      .order('score', { ascending: board.better === 'low' })
      .order('achieved_at', { ascending: true })
      .limit(limit),
  ]);
  if (countRes.error) throw countRes.error;
  if (topRes.error) throw topRes.error;
  const rows = (topRes.data ?? []) as { pseudo: string; score: number | string; unit: string; achieved_at: string }[];
  return {
    mode: board.mode,
    label: board.label,
    count: countRes.count ?? 0,
    top: rows.map((r, i) => ({
      rank: i + 1,
      pseudo: r.pseudo,
      score: Number(r.score),
      unit: r.unit,
      achievedAt: r.achieved_at,
    })),
  };
}

/**
 * Vide un classement (et lui seul) puis previent les dalles pour qu'elles
 * rechargent leur tableau d'honneur. Renvoie le nombre de lignes supprimees.
 */
export async function clearBoard(board: RecordBoard): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from('game_records')
    .delete()
    .eq('mode', board.mode)
    .select('id');
  if (error) throw error;
  void broadcastTopic(board.topic, 'sync', {}).catch(() => undefined);
  return data?.length ?? 0;
}
