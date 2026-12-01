import { useCallback, useEffect, useState } from 'react';
import { Loader2, Trash2, Trophy } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';

interface BoardSummary {
  mode: string;
  label: string;
  count: number;
  top: { rank: number; pseudo: string; score: number; unit: string }[];
}

function asBoards(raw: unknown): BoardSummary[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((b): b is BoardSummary => !!b && typeof b === 'object' && typeof (b as BoardSummary).mode === 'string')
    .map((b) => ({
      mode: b.mode,
      label: b.label ?? 'Classement',
      count: Number(b.count) || 0,
      top: Array.isArray(b.top) ? b.top : [],
    }));
}

/**
 * Classement(s) d'un jeu (table game_records) sur sa fiche du back-office,
 * avec un bouton pour vider chacun. Ne rend rien pour un jeu sans classement :
 * c'est le backend qui sait quels jeux en ont (backend/src/games/recordBoards.ts).
 */
export default function GameRecordsSection({ gameId }: { gameId: string }) {
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [clearing, setClearing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/api/games/${gameId}/records`);
      setBoards(asBoards(data?.items ?? data));
    } catch {
      setBoards([]);
    }
  }, [gameId]);

  useEffect(() => { load(); }, [load]);

  const handleClear = async (board: BoardSummary) => {
    if (board.count === 0) return;
    const nom = boards.length > 1 ? ` « ${board.label} »` : '';
    const ok = window.confirm(
      `Vider le classement${nom} ?\n\n${board.count} joueur${board.count > 1 ? 's seront retirés' : ' sera retiré'} du tableau d'honneur, sur toutes les tables.\nCette action est irréversible.`,
    );
    if (!ok) return;
    setClearing(board.mode);
    try {
      const { data } = await api.delete(`/api/games/${gameId}/records`, { params: { mode: board.mode } });
      const n = Number(data?.data?.deleted) || 0;
      toast.success(`Classement vidé (${n} entrée${n > 1 ? 's' : ''} supprimée${n > 1 ? 's' : ''})`);
      await load();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg ?? 'Impossible de vider le classement');
    } finally {
      setClearing(null);
    }
  };

  if (boards.length === 0) return null;

  return (
    <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-6">
      <h2 className="text-lg font-semibold flex items-center gap-2">
        <Trophy className="w-5 h-5 text-amber-500" /> Classement du bar
      </h2>

      {boards.map((board) => (
        <div key={board.mode} className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              {boards.length > 1 && <h3 className="font-medium text-gray-800">{board.label}</h3>}
              <p className="text-sm text-gray-500">
                {board.count === 0
                  ? 'Classement vide.'
                  : `${board.count} joueur${board.count > 1 ? 's' : ''} au classement`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleClear(board)}
              disabled={clearing !== null || board.count === 0}
              className="flex items-center gap-2 px-4 py-2 border border-red-300 text-red-600 rounded-lg hover:bg-red-50 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {clearing === board.mode ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Vider le classement
            </button>
          </div>

          {board.top.length > 0 && (
            <ol className="divide-y divide-gray-100 text-sm">
              {board.top.map((r) => (
                <li key={r.rank} className="flex items-center justify-between py-1.5">
                  <span>
                    <span className="inline-block w-6 text-gray-400">{r.rank}.</span>
                    {r.pseudo}
                  </span>
                  <span className="font-medium tabular-nums">
                    {r.score} {r.unit}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}
    </section>
  );
}
