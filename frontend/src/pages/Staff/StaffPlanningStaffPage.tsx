/**
 * Staff > Planning staff : planning hebdomadaire des employés, sur le modèle du
 * planning papier (une colonne par jour, blocs colorés par employé, bandeau des
 * événements, total d'heures par employé) avec export PDF de la semaine.
 *
 * - Clic dans la colonne d'un jour : nouveau créneau à cette heure.
 * - Clic sur un créneau : modification / suppression.
 * - Les événements viennent du Planning event (/api/staff/events).
 * API : backend/src/routes/staffPlanning.ts. Tables : migration 070.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  FileDown,
  Loader2,
  Plus,
  Save,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import {
  DAY_NAMES,
  MONTH_NAMES,
  STAFF_COLOR_PRESETS,
  type StaffMember,
  type StaffPlanningEvent,
  type StaffShift,
  addDays,
  apiErrorMessage,
  computeWeekLayout,
  eventTypeLabel,
  formatHour,
  formatHours,
  fromYmd,
  hourRowLabel,
  listOf,
  minutesToTime,
  shiftDurationMinutes,
  startOfWeek,
  textColorFor,
  toYmd,
  totalHoursByMember,
  weekTitle,
} from '../../components/Staff/staffPlanning';
import { exportPlanningPdf } from '../../components/Staff/exportPlanningPdf';

const HOUR_PX = 48;
const LANE_MIN_PX = 64;

interface ShiftForm {
  id?: string;
  staff_id: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  note: string;
}

export default function StaffPlanningStaffPage() {
  const [monday, setMonday] = useState(() => startOfWeek(new Date()));
  const [members, setMembers] = useState<StaffMember[]>([]);
  const [shifts, setShifts] = useState<StaffShift[]>([]);
  const [events, setEvents] = useState<StaffPlanningEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [shiftForm, setShiftForm] = useState<ShiftForm | null>(null);
  const [showMembers, setShowMembers] = useState(false);

  const from = toYmd(monday);
  const to = toYmd(addDays(monday, 6));

  const loadMembers = useCallback(async () => {
    try {
      const { data } = await api.get('/api/staff/members');
      setMembers(listOf<StaffMember>(data));
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Impossible de charger les employés'));
    }
  }, []);

  const loadWeek = useCallback(async () => {
    setLoading(true);
    try {
      const [s, e] = await Promise.all([
        api.get('/api/staff/shifts', { params: { from, to } }),
        api.get('/api/staff/events', { params: { from, to } }),
      ]);
      setShifts(listOf<StaffShift>(s.data));
      setEvents(listOf<StaffPlanningEvent>(e.data));
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Impossible de charger le planning'));
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);
  useEffect(() => {
    loadWeek();
  }, [loadWeek]);

  const layout = useMemo(() => computeWeekLayout(monday, shifts, events), [monday, shifts, events]);
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const totals = useMemo(() => totalHoursByMember(shifts), [shifts]);
  const activeMembers = members.filter((m) => m.active);
  const legendMembers = members.filter((m) => m.active || totals[m.id]);

  const hours = (layout.endMin - layout.startMin) / 60;
  const gridH = hours * HOUR_PX;
  const todayYmd = toYmd(new Date());

  const openNewAt = (ymd: string, offsetY: number) => {
    if (activeMembers.length === 0) {
      toast.error("Ajoutez d'abord un employé");
      setShowMembers(true);
      return;
    }
    const minute = layout.startMin + Math.floor((offsetY / HOUR_PX) * 2) * 30;
    setShiftForm({
      staff_id: activeMembers[0].id,
      shift_date: ymd,
      start_time: minutesToTime(minute),
      end_time: minutesToTime(minute + 4 * 60),
      note: '',
    });
  };

  const openEdit = (s: StaffShift) =>
    setShiftForm({
      id: s.id,
      staff_id: s.staff_id,
      shift_date: s.shift_date,
      start_time: s.start_time.slice(0, 5),
      end_time: s.end_time.slice(0, 5),
      note: s.note ?? '',
    });

  const handleExport = () => {
    try {
      exportPlanningPdf(monday, members, shifts, events);
    } catch (err) {
      console.error(err);
      toast.error("Erreur lors de la génération du PDF");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Clock className="w-6 h-6 text-primary-500" />
            Planning staff
          </h1>
          <p className="text-gray-500 mt-1">{weekTitle(monday)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMonday((m) => addDays(m, -7))}
            className="p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50"
            aria-label="Semaine précédente"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <input
            type="date"
            value={from}
            onChange={(e) => e.target.value && setMonday(startOfWeek(fromYmd(e.target.value)))}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
            title="Aller à la semaine de…"
          />
          <button
            type="button"
            onClick={() => setMonday((m) => addDays(m, 7))}
            className="p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50"
            aria-label="Semaine suivante"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setMonday(startOfWeek(new Date()))}
            className="px-3 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-sm"
          >
            Cette semaine
          </button>
          <button
            type="button"
            onClick={() => setShowMembers(true)}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-sm"
          >
            <Users className="w-4 h-4" /> Employés
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-500 text-white hover:bg-primary-600 text-sm disabled:opacity-50"
          >
            <FileDown className="w-4 h-4" /> Exporter en PDF
          </button>
        </div>
      </div>

      {/* Grille de la semaine */}
      <div className="bg-white rounded-xl border border-gray-300 overflow-x-auto relative">
        {loading && (
          <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-20">
            <Loader2 className="w-6 h-6 animate-spin text-primary-500" />
          </div>
        )}
        <div className="flex min-w-max">
          {/* Colonne des heures */}
          <div className="w-20 shrink-0 border-r border-gray-300 text-xs text-gray-700">
            <div className="h-10 border-b border-gray-300 flex items-end px-2 pb-1 font-medium">Heure</div>
            <div className="h-2 bg-gray-600" />
            {Array.from({ length: hours }, (_, i) => (
              <div key={i} className="border-b border-gray-200 px-2 flex items-center" style={{ height: HOUR_PX }}>
                {hourRowLabel(layout.startMin + i * 60)}
              </div>
            ))}
            <div className="min-h-[3.5rem] px-2 py-2 font-medium border-t border-gray-300">Events</div>
          </div>

          {layout.days.map((day, i) => (
            <div
              key={day.ymd}
              className="border-r border-gray-300 last:border-r-0 flex flex-col"
              style={{ flexGrow: day.laneCount, flexBasis: 0, minWidth: day.laneCount * LANE_MIN_PX }}
            >
              <div
                className={`h-10 border-b border-gray-300 flex items-center justify-center text-xs font-bold uppercase ${
                  day.ymd === todayYmd ? 'text-primary-600' : 'text-gray-900'
                }`}
              >
                {DAY_NAMES[i]} {day.date.getDate()}
              </div>
              <div className="h-2 bg-gray-600" />

              <div
                className="relative cursor-pointer hover:bg-gray-50/80"
                style={{ height: gridH }}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  openNewAt(day.ymd, e.clientY - rect.top);
                }}
                title="Cliquer pour ajouter un créneau"
              >
                {Array.from({ length: hours }, (_, h) => (
                  <div
                    key={h}
                    className="absolute left-0 right-0 border-b border-gray-100"
                    style={{ top: (h + 1) * HOUR_PX - 1 }}
                  />
                ))}
                {day.shifts.map((p) => {
                  const m = memberById.get(p.shift.staff_id);
                  const color = m?.color ?? '#9CA3AF';
                  return (
                    <button
                      key={p.shift.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(p.shift);
                      }}
                      className="absolute border border-gray-800/60 flex flex-col items-center justify-center text-center text-xs leading-tight px-1 hover:brightness-95 overflow-hidden"
                      style={{
                        top: ((p.from - layout.startMin) / 60) * HOUR_PX,
                        height: ((p.to - p.from) / 60) * HOUR_PX,
                        left: `${(p.lane / day.laneCount) * 100}%`,
                        width: `${100 / day.laneCount}%`,
                        backgroundColor: color,
                        color: textColorFor(color),
                      }}
                      title={p.shift.note ?? undefined}
                    >
                      <span className="font-semibold">{m?.name ?? '?'}</span>
                      <span>
                        {formatHour(p.shift.start_time)} - {formatHour(p.shift.end_time)}
                      </span>
                      {p.shift.note && <span className="opacity-80 truncate max-w-full">{p.shift.note}</span>}
                    </button>
                  );
                })}
              </div>

              <div className="min-h-[3.5rem] bg-gray-600 text-white text-xs text-center px-1 py-2 space-y-1 border-t border-gray-300 flex-1">
                {day.events.map((ev) => (
                  <div key={ev.id} title={`${eventTypeLabel(ev)}${ev.note ? ` - ${ev.note}` : ''}`}>
                    {ev.name} {formatHour(ev.start_time)}
                    {ev.animator_name && <div className="text-[10px] text-amber-200">Animé par {ev.animator_name}</div>}
                    {ev.note && <div className="text-[10px] text-gray-300">{ev.note}</div>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Récapitulatif des heures */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 max-w-xl">
        <h2 className="text-sm font-semibold text-gray-900 mb-3">Volume horaire de la semaine</h2>
        {legendMembers.length === 0 ? (
          <p className="text-sm text-gray-500">Aucun employé. Ajoutez-en via le bouton « Employés ».</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-gray-500 uppercase">
                <th className="text-left font-medium pb-2">Employé</th>
                <th className="text-right font-medium pb-2">Base indispensable</th>
                <th className="text-right font-medium pb-2">Total semaine</th>
                <th className="text-right font-medium pb-2">Écart</th>
              </tr>
            </thead>
            <tbody>
              {legendMembers.map((m) => {
                const total = totals[m.id] ?? 0;
                const base = m.base_hours === null || m.base_hours === '' ? null : Number(m.base_hours);
                const diff = base === null ? null : total - base;
                return (
                  <tr key={m.id} className="border-t border-gray-100">
                    <td className="py-1.5">
                      <span
                        className="inline-block px-2 py-0.5 rounded text-xs font-medium min-w-[7rem]"
                        style={{ backgroundColor: m.color, color: textColorFor(m.color) }}
                      >
                        {m.name}
                      </span>
                    </td>
                    <td className="text-right text-gray-600">{base === null ? '-' : `${formatHours(base)} h`}</td>
                    <td className="text-right font-semibold text-gray-900">{formatHours(total)} h</td>
                    <td
                      className={`text-right ${
                        diff === null ? 'text-gray-400' : diff < 0 ? 'text-red-600' : diff > 0 ? 'text-amber-600' : 'text-emerald-600'
                      }`}
                    >
                      {diff === null ? '-' : `${diff > 0 ? '+' : ''}${formatHours(diff)} h`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {shiftForm && (
        <ShiftModal
          form={shiftForm}
          members={members}
          onClose={() => setShiftForm(null)}
          onSaved={() => {
            setShiftForm(null);
            loadWeek();
          }}
        />
      )}
      {showMembers && (
        <MembersModal
          members={members}
          onClose={() => setShowMembers(false)}
          onChanged={() => {
            loadMembers();
            loadWeek();
          }}
        />
      )}
    </div>
  );
}

// ─── Popup créneau ───────────────────────────────────────────────────────────

function ShiftModal({
  form: initial,
  members,
  onClose,
  onSaved,
}: {
  form: ShiftForm;
  members: StaffMember[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<ShiftForm>(initial);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof ShiftForm>(k: K, v: ShiftForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Les employés désactivés restent sélectionnables sur leurs anciens créneaux.
  const options = members.filter((m) => m.active || m.id === initial.staff_id);
  const valid = /^\d{2}:\d{2}$/.test(form.start_time) && /^\d{2}:\d{2}$/.test(form.end_time) && form.start_time !== form.end_time;
  const duration = valid ? shiftDurationMinutes(form.start_time, form.end_time) / 60 : 0;
  const overnight = valid && form.end_time < form.start_time;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) {
      toast.error('Heures invalides');
      return;
    }
    setSaving(true);
    try {
      if (form.id) await api.put(`/api/staff/shifts/${form.id}`, form);
      else await api.post('/api/staff/shifts', form);
      toast.success(form.id ? 'Créneau modifié' : 'Créneau ajouté');
      onSaved();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Erreur lors de l'enregistrement"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!form.id || !window.confirm('Supprimer ce créneau ?')) return;
    setSaving(true);
    try {
      await api.delete(`/api/staff/shifts/${form.id}`);
      toast.success('Créneau supprimé');
      onSaved();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Erreur lors de la suppression'));
      setSaving(false);
    }
  };

  const date = fromYmd(form.shift_date);
  const selected = members.find((m) => m.id === form.staff_id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <form onSubmit={submit} onMouseDown={(e) => e.stopPropagation()} className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">{form.id ? 'Modifier le créneau' : 'Nouveau créneau'}</h2>
            <p className="text-sm text-gray-500">
              {DAY_NAMES[(date.getDay() + 6) % 7]} {date.getDate()} {MONTH_NAMES[date.getMonth()]}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-gray-100" aria-label="Fermer">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <fieldset disabled={saving} className="px-5 py-4 space-y-4">
          <div>
            <span className="text-sm font-medium text-gray-700">Employé</span>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {options.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => set('staff_id', m.id)}
                  className={`px-3 py-2 rounded-lg text-sm font-medium border-2 transition ${
                    form.staff_id === m.id ? 'border-gray-900 shadow' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: m.color, color: textColorFor(m.color) }}
                >
                  {m.name}
                </button>
              ))}
            </div>
            {!selected && <p className="text-xs text-red-600 mt-1">Choisissez un employé</p>}
          </div>

          <label className="block">
            <span className="text-sm font-medium text-gray-700">Date</span>
            <input
              type="date"
              value={form.shift_date}
              onChange={(e) => e.target.value && set('shift_date', e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-sm font-medium text-gray-700">De</span>
              <input
                type="time"
                step={900}
                value={form.start_time}
                onChange={(e) => set('start_time', e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">À</span>
              <input
                type="time"
                step={900}
                value={form.end_time}
                onChange={(e) => set('end_time', e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
              />
            </label>
          </div>
          <p className="text-sm text-gray-600">
            Durée : <span className="font-semibold">{formatHours(duration)} h</span>
            {overnight && <span className="text-gray-400"> (fin le lendemain)</span>}
          </p>

          <label className="block">
            <span className="text-sm font-medium text-gray-700">
              Note <span className="text-gray-400 font-normal">(facultatif)</span>
            </span>
            <input
              type="text"
              value={form.note}
              onChange={(e) => set('note', e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
            />
          </label>
        </fieldset>

        <div className="flex items-center justify-between gap-2 px-5 py-4 border-t border-gray-100">
          {form.id ? (
            <button
              type="button"
              onClick={remove}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-2 text-sm text-red-600 rounded-lg hover:bg-red-50"
            >
              <Trash2 className="w-4 h-4" /> Supprimer
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50">
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving || !selected}
              className="flex items-center gap-2 px-4 py-2 text-sm bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Enregistrer
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

// ─── Gestion des employés ────────────────────────────────────────────────────

interface MemberDraft {
  id?: string;
  name: string;
  color: string;
  base_hours: string;
  active: boolean;
}

function toDraft(m: StaffMember): MemberDraft {
  return {
    id: m.id,
    name: m.name,
    color: m.color,
    base_hours: m.base_hours === null ? '' : String(m.base_hours),
    active: m.active,
  };
}

function MembersModal({
  members,
  onClose,
  onChanged,
}: {
  members: StaffMember[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [drafts, setDrafts] = useState<MemberDraft[]>(() => members.map(toDraft));
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    setDrafts((prev) => {
      const unsaved = prev.filter((d) => !d.id);
      return [...members.map(toDraft), ...unsaved];
    });
  }, [members]);

  const update = (i: number, patch: Partial<MemberDraft>) =>
    setDrafts((list) => list.map((d, k) => (k === i ? { ...d, ...patch } : d)));

  const used = new Set(drafts.map((d) => d.color.toUpperCase()));
  const nextColor = STAFF_COLOR_PRESETS.find((c) => !used.has(c)) ?? STAFF_COLOR_PRESETS[0];

  const save = async (i: number) => {
    const d = drafts[i];
    if (!d.name.trim()) {
      toast.error('Nom requis');
      return;
    }
    setBusy(i);
    try {
      const payload = {
        name: d.name,
        color: d.color,
        base_hours: d.base_hours.trim() === '' ? null : Number(d.base_hours.replace(',', '.')),
        active: d.active,
      };
      if (d.id) await api.put(`/api/staff/members/${d.id}`, payload);
      else {
        await api.post('/api/staff/members', payload);
        setDrafts((list) => list.filter((_, k) => k !== i));
      }
      toast.success('Employé enregistré');
      onChanged();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Erreur lors de l'enregistrement"));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (i: number) => {
    const d = drafts[i];
    if (!d.id) {
      setDrafts((list) => list.filter((_, k) => k !== i));
      return;
    }
    if (
      !window.confirm(
        `Supprimer ${d.name} ? Tous ses créneaux seront supprimés aussi.\nPour garder l'historique, décochez plutôt « Actif ».`,
      )
    )
      return;
    setBusy(i);
    try {
      await api.delete(`/api/staff/members/${d.id}`);
      toast.success('Employé supprimé');
      onChanged();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Erreur lors de la suppression'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="text-lg font-semibold text-gray-900">Employés</h2>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-gray-100" aria-label="Fermer">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <div className="px-5 py-4 overflow-y-auto space-y-2">
          <div className="grid grid-cols-[1fr_9rem_7rem_4rem_5rem] gap-2 text-xs font-medium text-gray-500 uppercase px-1">
            <span>Nom</span>
            <span>Couleur</span>
            <span>Base (h/sem.)</span>
            <span>Actif</span>
            <span />
          </div>
          {drafts.map((d, i) => (
            <div key={d.id ?? `new-${i}`} className="grid grid-cols-[1fr_9rem_7rem_4rem_5rem] gap-2 items-center">
              <input
                type="text"
                value={d.name}
                onChange={(e) => update(i, { name: e.target.value })}
                placeholder="Prénom"
                className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
                style={{ borderLeft: `6px solid ${d.color}` }}
              />
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  value={d.color}
                  onChange={(e) => update(i, { color: e.target.value.toUpperCase() })}
                  className="w-9 h-8 rounded border border-gray-300 cursor-pointer"
                />
                <div className="flex flex-wrap gap-0.5 w-[5.5rem]">
                  {STAFF_COLOR_PRESETS.slice(0, 8).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => update(i, { color: c })}
                      className="w-3.5 h-3.5 rounded-sm border border-gray-300"
                      style={{ backgroundColor: c }}
                      aria-label={c}
                    />
                  ))}
                </div>
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={d.base_hours}
                onChange={(e) => update(i, { base_hours: e.target.value })}
                placeholder="ex. 28"
                className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
              />
              <input
                type="checkbox"
                checked={d.active}
                onChange={(e) => update(i, { active: e.target.checked })}
                className="w-4 h-4 accent-primary-500 justify-self-center"
              />
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => save(i)}
                  disabled={busy !== null}
                  className="p-2 rounded-lg text-primary-600 hover:bg-primary-50 disabled:opacity-50"
                  title="Enregistrer"
                >
                  {busy === i ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => remove(i)}
                  disabled={busy !== null}
                  className="p-2 rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-50"
                  title="Supprimer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-4 border-t border-gray-100 flex justify-between">
          <button
            type="button"
            onClick={() => setDrafts((list) => [...list, { name: '', color: nextColor, base_hours: '', active: true }])}
            className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50"
          >
            <Plus className="w-4 h-4" /> Ajouter un employé
          </button>
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg bg-gray-900 text-white hover:bg-gray-800">
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
