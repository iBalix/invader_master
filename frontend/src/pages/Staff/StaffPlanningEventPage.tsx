/**
 * Staff > Planning event : calendrier mensuel des événements du bar.
 * Un clic sur un jour ouvre la popup de création, un clic sur un événement
 * l'édite. Les événements sont repris sous chaque jour du planning staff.
 * API : /api/staff/events (backend/src/routes/staffPlanning.ts).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Loader2, Megaphone, Plus, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useAuth } from '../../hooks/useAuth';
import { usePermissions } from '../../hooks/usePermissions';
import {
  DAY_NAMES,
  EVENT_TYPES,
  MONTH_NAMES,
  type StaffEventType,
  type StaffPlanningEvent,
  addDays,
  apiErrorMessage,
  eventTypeLabel,
  eventTypeMeta,
  formatHour,
  fromYmd,
  localDateTimeIso,
  listOf,
  startOfWeek,
  textColorFor,
  timeToMinutes,
  toYmd,
} from '../../components/Staff/staffPlanning';

interface EventForm {
  id?: string;
  event_date: string;
  start_time: string;
  name: string;
  event_type: StaffEventType;
  custom_type: string;
  note: string;
  content_event_id?: string | null;
}

export default function StaffPlanningEventPage() {
  const { user } = useAuth();
  const { hasPageAccess } = usePermissions();
  const canEdit = hasPageAccess(user?.role ?? 'externe', 'staff/planning-event');

  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [events, setEvents] = useState<StaffPlanningEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<EventForm | null>(null);
  // Evenement a proposer aux evenements programmes (Contenus > Evenements).
  const [publish, setPublish] = useState<{ event: StaffPlanningEvent; ask: boolean } | null>(null);

  // 6 semaines affichées, du lundi précédant le 1er du mois.
  const gridStart = useMemo(() => startOfWeek(month), [month]);
  const cells = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)), [gridStart]);
  const from = toYmd(cells[0]);
  const to = toYmd(cells[cells.length - 1]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/staff/events', { params: { from, to } });
      setEvents(listOf<StaffPlanningEvent>(data));
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Impossible de charger les événements'));
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const byDay = useMemo(() => {
    const map = new Map<string, StaffPlanningEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.event_date) ?? [];
      list.push(ev);
      map.set(ev.event_date, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));
    }
    return map;
  }, [events]);

  const todayYmd = toYmd(new Date());

  const openNew = (ymd: string) => {
    if (!canEdit) return;
    setForm({ event_date: ymd, start_time: '20:00', name: '', event_type: 'quizz', custom_type: '', note: '' });
  };

  const openEdit = (ev: StaffPlanningEvent) => {
    setForm({
      id: ev.id,
      event_date: ev.event_date,
      start_time: ev.start_time.slice(0, 5),
      name: ev.name,
      event_type: ev.event_type,
      custom_type: ev.custom_type ?? '',
      note: ev.note ?? '',
      content_event_id: ev.content_event_id ?? null,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-primary-500" />
            Planning event
          </h1>
          <p className="text-gray-500 mt-1">Cliquez sur un jour pour ajouter un événement.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
            className="p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50"
            aria-label="Mois précédent"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="min-w-[10rem] text-center font-semibold text-gray-900 capitalize">
            {MONTH_NAMES[month.getMonth()]} {month.getFullYear()}
          </span>
          <button
            type="button"
            onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
            className="p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50"
            aria-label="Mois suivant"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const d = new Date();
              setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
            }}
            className="px-3 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-sm"
          >
            Aujourd'hui
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {EVENT_TYPES.map((t) => (
          <span key={t.value} className="flex items-center gap-1.5 text-xs text-gray-600">
            <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: t.color }} />
            {t.label}
          </span>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden relative">
        {loading && (
          <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10">
            <Loader2 className="w-6 h-6 animate-spin text-primary-500" />
          </div>
        )}
        <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-200">
          {DAY_NAMES.map((d) => (
            <div key={d} className="px-2 py-2 text-xs font-semibold uppercase text-gray-500 text-center">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((date) => {
            const ymd = toYmd(date);
            const inMonth = date.getMonth() === month.getMonth();
            const dayEvents = byDay.get(ymd) ?? [];
            return (
              <div
                key={ymd}
                role={canEdit ? 'button' : undefined}
                tabIndex={canEdit ? 0 : undefined}
                onClick={() => openNew(ymd)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') openNew(ymd);
                }}
                className={`group min-h-[7rem] border-b border-r border-gray-100 p-1.5 text-left transition ${
                  inMonth ? 'bg-white' : 'bg-gray-50/70'
                } ${canEdit ? 'cursor-pointer hover:bg-primary-50/40' : ''}`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`text-xs font-semibold w-6 h-6 flex items-center justify-center rounded-full ${
                      ymd === todayYmd ? 'bg-primary-500 text-white' : inMonth ? 'text-gray-800' : 'text-gray-400'
                    }`}
                  >
                    {date.getDate()}
                  </span>
                  {canEdit && <Plus className="w-3.5 h-3.5 text-gray-300 opacity-0 group-hover:opacity-100" />}
                </div>
                <div className="space-y-1">
                  {dayEvents.map((ev) => {
                    const color = eventTypeMeta(ev.event_type).color;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(ev);
                        }}
                        className="w-full text-left rounded px-1.5 py-1 text-[11px] leading-tight hover:opacity-90"
                        style={{ backgroundColor: color, color: textColorFor(color) }}
                        title={`${ev.name} - ${eventTypeLabel(ev)}${ev.note ? `\n${ev.note}` : ''}`}
                      >
                        {ev.content_event_id && (
                          <Megaphone className="w-3 h-3 inline-block mr-1 -mt-0.5" aria-label="Dans les évènements programmés" />
                        )}
                        <span className="font-semibold">{formatHour(ev.start_time)}</span> {ev.name}
                        <span className="block opacity-80 truncate">
                          {eventTypeLabel(ev)}
                          {ev.animator_name ? ` · ${ev.animator_name}` : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {form && (
        <EventModal
          form={form}
          readOnly={!canEdit}
          onClose={() => setForm(null)}
          onSaved={(saved, created) => {
            setForm(null);
            load();
            // Apres une creation, proposer l'ajout aux evenements programmes.
            if (saved && created && !saved.content_event_id) setPublish({ event: saved, ask: true });
          }}
          onPublish={(ev) => {
            setForm(null);
            setPublish({ event: ev, ask: false });
          }}
        />
      )}

      {publish && (
        <PublishModal
          event={publish.event}
          ask={publish.ask}
          onClose={() => setPublish(null)}
          onPublished={() => {
            setPublish(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function EventModal({
  form: initial,
  readOnly,
  onClose,
  onSaved,
  onPublish,
}: {
  form: EventForm;
  readOnly: boolean;
  onClose: () => void;
  onSaved: (saved: StaffPlanningEvent | null, created: boolean) => void;
  onPublish: (ev: StaffPlanningEvent) => void;
}) {
  const [form, setForm] = useState<EventForm>(initial);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof EventForm>(k: K, v: EventForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const date = fromYmd(form.event_date);
  const dayLabel = `${DAY_NAMES[(date.getDay() + 6) % 7]} ${date.getDate()} ${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Nom de l'événement requis");
      return;
    }
    if (form.event_type === 'autre' && !form.custom_type.trim()) {
      toast.error('Précisez le type de l’événement');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        custom_type: form.event_type === 'autre' ? form.custom_type : null,
        // Sert a recaler l'evenement programme lie, s'il existe.
        starts_at: localDateTimeIso(form.event_date, form.start_time),
      };
      const { data } = form.id
        ? await api.put(`/api/staff/events/${form.id}`, payload)
        : await api.post('/api/staff/events', payload);
      toast.success(form.id ? 'Événement modifié' : 'Événement ajouté');
      onSaved((data?.data as StaffPlanningEvent | undefined) ?? null, !form.id);
    } catch (err) {
      toast.error(apiErrorMessage(err, "Erreur lors de l'enregistrement"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!form.id || !window.confirm('Supprimer cet événement ?')) return;
    const withContent =
      !!form.content_event_id &&
      window.confirm('Supprimer aussi l’évènement programmé (Contenus > Évènements) ?\nAnnuler = le garder.');
    setSaving(true);
    try {
      await api.delete(`/api/staff/events/${form.id}`, { params: withContent ? { with_content: 1 } : undefined });
      toast.success('Événement supprimé');
      onSaved(null, false);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Erreur lors de la suppression'));
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <form
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        className="bg-white rounded-xl shadow-xl w-full max-w-md"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              {form.id ? "Modifier l'événement" : 'Nouvel événement'}
            </h2>
            <p className="text-sm text-gray-500">{dayLabel}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-gray-100" aria-label="Fermer">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <fieldset disabled={readOnly || saving} className="px-5 py-4 space-y-4">
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Nom de l'événement</span>
            <input
              type="text"
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Ex. Quizz Kaamelott"
              autoFocus
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-gray-700">Type</span>
            <select
              value={form.event_type}
              onChange={(e) => set('event_type', e.target.value as StaffEventType)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
            >
              {EVENT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          {form.event_type === 'autre' && (
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Type (précisez)</span>
              <input
                type="text"
                value={form.custom_type}
                onChange={(e) => set('custom_type', e.target.value)}
                placeholder="Ex. Karaoké"
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
              />
            </label>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Date</span>
              <input
                type="date"
                value={form.event_date}
                onChange={(e) => e.target.value && set('event_date', e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Heure de début</span>
              <input
                type="time"
                value={form.start_time}
                step={300}
                onChange={(e) => set('start_time', e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-sm font-medium text-gray-700">
              Note <span className="text-gray-400 font-normal">(facultatif)</span>
            </span>
            <input
              type="text"
              value={form.note}
              onChange={(e) => set('note', e.target.value)}
              placeholder="Ex. animé par Adrian, potentielle privatisation…"
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
            />
          </label>
        </fieldset>

        {form.id && (
          <div className="px-5 pb-4">
            {form.content_event_id ? (
              <p className="flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2">
                <CheckCircle2 className="w-4 h-4" />
                Dans les évènements programmés (Contenus &gt; Évènements)
              </p>
            ) : (
              !readOnly && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    onPublish({
                      id: form.id!,
                      event_date: initial.event_date,
                      start_time: initial.start_time,
                      name: initial.name,
                      event_type: initial.event_type,
                      custom_type: initial.custom_type || null,
                      note: initial.note || null,
                      content_event_id: null,
                    })
                  }
                  className="w-full flex items-center justify-center gap-2 text-sm text-primary-700 bg-primary-50 hover:bg-primary-100 rounded-lg px-3 py-2"
                >
                  <Megaphone className="w-4 h-4" />
                  Ajouter aux évènements programmés
                </button>
              )
            )}
          </div>
        )}

        {!readOnly && (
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
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2 text-sm bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-50"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Enregistrer
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}

/**
 * Proposition d'ajout aux evenements programmes (table `events`, page
 * Contenus > Evenements : projecteur et tables tactiles).
 * `ask` : etape "Voulez-vous… ?" avant le formulaire (juste apres une creation).
 */
function PublishModal({
  event,
  ask,
  onClose,
  onPublished,
}: {
  event: StaffPlanningEvent;
  ask: boolean;
  onClose: () => void;
  onPublished: () => void;
}) {
  const [step, setStep] = useState<'ask' | 'form'>(ask ? 'ask' : 'form');
  const [description, setDescription] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const date = fromYmd(event.event_date);
  const when = `${DAY_NAMES[(date.getDay() + 6) % 7]} ${date.getDate()} ${MONTH_NAMES[date.getMonth()]} à ${formatHour(event.start_time)}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/api/staff/events/${event.id}/publish`, {
        description,
        active,
        starts_at: localDateTimeIso(event.event_date, event.start_time.slice(0, 5)),
      });
      toast.success('Ajouté aux évènements programmés');
      onPublished();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Erreur lors de l'ajout"));
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-primary-500" />
            <h2 className="text-lg font-semibold text-gray-900">Évènements programmés</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-gray-100" aria-label="Fermer">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        {step === 'ask' ? (
          <>
            <div className="px-5 py-5 space-y-2">
              <p className="text-gray-900">
                Voulez-vous ajouter <span className="font-semibold">{event.name}</span> aux évènements programmés
                (Contenus &gt; Évènements) ?
              </p>
              <p className="text-sm text-gray-500">
                {when}. Il sera affiché sur le projecteur et les tables tactiles s'il est actif.
              </p>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-gray-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50"
              >
                Non
              </button>
              <button
                type="button"
                onClick={() => setStep('form')}
                autoFocus
                className="px-4 py-2 text-sm bg-primary-500 text-white rounded-lg hover:bg-primary-600"
              >
                Oui
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={submit}>
            <fieldset disabled={saving} className="px-5 py-4 space-y-4">
              <div className="text-sm text-gray-600">
                <span className="font-semibold text-gray-900">{event.name}</span> · {when}
              </div>
              <label className="block">
                <span className="text-sm font-medium text-gray-700">Description</span>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={4}
                  autoFocus
                  placeholder="Ex. Venez tester vos connaissances sur Kaamelott, lots à gagner !"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none"
                />
              </label>
              <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-gray-900">Évènement actif</p>
                  <p className="text-xs text-gray-500">
                    {active ? 'Affiché au bar (projecteur, tables).' : 'Enregistré mais masqué au bar.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  onClick={() => setActive((a) => !a)}
                  className={`relative w-11 h-6 rounded-full transition ${active ? 'bg-emerald-500' : 'bg-gray-300'}`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      active ? 'translate-x-5' : ''
                    }`}
                  />
                </button>
              </div>
            </fieldset>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-gray-100">
              <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50">
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2 text-sm bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-50"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Ajouter aux évènements
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
