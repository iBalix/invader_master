/**
 * Evenement > Events à animer : les événements à venir du Planning event, sur
 * lesquels les animateurs (souvent rôle « externe ») s'assignent.
 *
 * - Un animateur par événement, premier arrivé premier servi.
 * - Limite : 2 blindtests et 2 quizz par personne et par mois (contrôlée par
 *   le backend, quotas renvoyés par l'API).
 * - L'admin peut retirer ou remplacer l'animateur (sans limite).
 * API : /api/staff/animations (backend/src/routes/staffPlanning.ts), migration 072.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Loader2, Mic, UserMinus, UserPlus } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import {
  DAY_NAMES,
  MONTH_NAMES,
  type StaffPlanningEvent,
  apiErrorMessage,
  eventTypeLabel,
  eventTypeMeta,
  formatHour,
  fromYmd,
  textColorFor,
} from '../components/Staff/staffPlanning';

interface AnimationEvent extends StaffPlanningEvent {
  animator_id: string | null;
  animator_name: string | null;
}

interface Animator {
  id: string;
  name: string;
  role: string;
}

const MONTH_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

const QUOTA_TYPE_LABEL: Record<string, string> = { blindtest: 'Blindtests', quizz: 'Quizz' };

export default function EventAnimationsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [events, setEvents] = useState<AnimationEvent[]>([]);
  const [quotas, setQuotas] = useState<Record<string, number>>({});
  const [animators, setAnimators] = useState<Animator[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [onlyFree, setOnlyFree] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/staff/animations');
      const list = data?.items ?? data;
      setEvents(Array.isArray(list) ? list : []);
      setQuotas(data?.quotas ?? {});
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Impossible de charger les événements'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!isAdmin) return;
    api
      .get('/api/staff/animators')
      .then(({ data }) => setAnimators(Array.isArray(data?.items) ? data.items : []))
      .catch(() => setAnimators([]));
  }, [isAdmin]);

  /** "YYYY-MM" -> { type -> nb d'events pris par moi }. */
  const myCounts = useMemo(() => {
    const out: Record<string, Record<string, number>> = {};
    for (const ev of events) {
      if (ev.animator_id !== user?.id) continue;
      const m = ev.event_date.slice(0, 7);
      out[m] = out[m] ?? {};
      out[m][ev.event_type] = (out[m][ev.event_type] ?? 0) + 1;
    }
    return out;
  }, [events, user?.id]);

  const months = useMemo(() => {
    const visible = onlyFree ? events.filter((e) => !e.animator_id || e.animator_id === user?.id) : events;
    const map = new Map<string, AnimationEvent[]>();
    for (const ev of visible) {
      const key = ev.event_date.slice(0, 7);
      map.set(key, [...(map.get(key) ?? []), ev]);
    }
    return [...map.entries()];
  }, [events, onlyFree, user?.id]);

  const quotaReached = (ev: AnimationEvent) => {
    const max = quotas[ev.event_type];
    if (max === undefined) return false;
    return (myCounts[ev.event_date.slice(0, 7)]?.[ev.event_type] ?? 0) >= max;
  };

  const run = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusyId(id);
    try {
      await fn();
      toast.success(ok);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Action impossible'));
    } finally {
      setBusyId(null);
      load();
    }
  };

  const assign = (ev: AnimationEvent) =>
    run(ev.id, () => api.post(`/api/staff/animations/${ev.id}/assign`), 'Vous êtes placé sur cet événement');

  const unassign = (ev: AnimationEvent) => {
    const self = ev.animator_id === user?.id;
    const msg = self ? 'Vous désister de cet événement ?' : `Retirer ${ev.animator_name ?? "l'animateur"} de cet événement ?`;
    if (!window.confirm(msg)) return;
    run(ev.id, () => api.post(`/api/staff/animations/${ev.id}/unassign`), self ? 'Désisté' : 'Animateur retiré');
  };

  const setAnimator = (ev: AnimationEvent, userId: string) =>
    run(
      ev.id,
      () => api.put(`/api/staff/animations/${ev.id}/animator`, { user_id: userId || null }),
      userId ? 'Animateur placé' : 'Animateur retiré',
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Mic className="w-6 h-6 text-primary-500" />
            Events à animer
          </h1>
          <p className="text-gray-500 mt-1">
            Placez-vous sur les événements que vous voulez animer. Premier arrivé, premier servi.
            {Object.keys(quotas).length > 0 && (
              <>
                {' '}Maximum{' '}
                {Object.entries(quotas)
                  .map(([t, n]) => `${n} ${(QUOTA_TYPE_LABEL[t] ?? t).toLowerCase()}`)
                  .join(' et ')}{' '}
                par mois.
              </>
            )}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={onlyFree}
            onChange={(e) => setOnlyFree(e.target.checked)}
            className="w-4 h-4 accent-primary-500"
          />
          Places libres et les miennes
        </label>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-primary-500" />
        </div>
      ) : months.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-10 text-center text-gray-500">
          Aucun événement à venir pour le moment.
        </div>
      ) : (
        months.map(([key, list]) => {
          const [y, m] = key.split('-').map(Number);
          const mine = myCounts[key] ?? {};
          return (
            <section key={key} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-500">
                  {MONTH_NAMES[m - 1]} {y}
                </h2>
                {Object.keys(quotas).length > 0 && (
                  <div className="flex gap-2 text-xs">
                    {Object.entries(quotas).map(([t, max]) => {
                      const n = mine[t] ?? 0;
                      return (
                        <span
                          key={t}
                          className={`px-2 py-0.5 rounded-full border ${
                            n >= max ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-gray-200 bg-white text-gray-600'
                          }`}
                        >
                          Mes {(QUOTA_TYPE_LABEL[t] ?? t).toLowerCase()} : {n}/{max}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
                {list.map((ev) => {
                  const d = fromYmd(ev.event_date);
                  const meta = eventTypeMeta(ev.event_type);
                  const mineEv = ev.animator_id === user?.id;
                  const free = !ev.animator_id;
                  const blocked = free && quotaReached(ev);
                  const busy = busyId === ev.id;
                  return (
                    <div key={ev.id} className="flex flex-col md:flex-row md:items-center gap-3 px-4 py-3">
                      <div className="w-24 shrink-0">
                        <div className="text-xs uppercase text-gray-500">{DAY_NAMES[(d.getDay() + 6) % 7]}</div>
                        <div className="text-lg font-bold text-gray-900 leading-tight">
                          {d.getDate()} <span className="text-sm font-medium text-gray-500">{MONTH_SHORT[d.getMonth()]}</span>
                        </div>
                        <div className="text-sm text-gray-600">{formatHour(ev.start_time)}</div>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-gray-900">{ev.name}</span>
                          <span
                            className="text-[11px] px-1.5 py-0.5 rounded font-medium"
                            style={{ backgroundColor: meta.color, color: textColorFor(meta.color) }}
                          >
                            {eventTypeLabel(ev)}
                          </span>
                        </div>
                        {ev.note && <p className="text-sm text-gray-500 mt-0.5">{ev.note}</p>}
                      </div>

                      <div className="flex items-center gap-2 md:justify-end md:min-w-[17rem]">
                        {isAdmin ? (
                          <>
                            <select
                              value={ev.animator_id ?? ''}
                              disabled={busy}
                              onChange={(e) => setAnimator(ev, e.target.value)}
                              className={`flex-1 md:w-52 rounded-lg border px-2 py-1.5 text-sm ${
                                free ? 'border-dashed border-gray-300 text-gray-500' : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                              }`}
                              title="Placer / remplacer l'animateur"
                            >
                              <option value="">— Place libre —</option>
                              {ev.animator_id && !animators.some((a) => a.id === ev.animator_id) && (
                                <option value={ev.animator_id}>{ev.animator_name ?? 'Animateur'}</option>
                              )}
                              {animators.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name}
                                  {a.role !== 'externe' ? ` (${a.role})` : ''}
                                </option>
                              ))}
                            </select>
                          </>
                        ) : free ? (
                          <AssignButton busy={busy} blocked={blocked} onClick={() => assign(ev)} />
                        ) : mineEv ? (
                          <>
                            <span className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                              <CheckCircle2 className="w-4 h-4" /> Vous animez
                            </span>
                            <button
                              type="button"
                              onClick={() => unassign(ev)}
                              disabled={busy}
                              className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                            >
                              <UserMinus className="w-3.5 h-3.5" /> Me désister
                            </button>
                          </>
                        ) : (
                          <span className="text-sm text-gray-500">
                            Pris par <span className="font-medium text-gray-800">{ev.animator_name ?? 'un animateur'}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}

function AssignButton({ busy, blocked, onClick }: { busy: boolean; blocked: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || blocked}
      title={blocked ? 'Limite mensuelle atteinte pour ce type' : undefined}
      className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg bg-primary-500 text-white hover:bg-primary-600 disabled:bg-gray-200 disabled:text-gray-500 whitespace-nowrap"
    >
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
      {blocked ? 'Limite atteinte' : "S'assigner"}
    </button>
  );
}
