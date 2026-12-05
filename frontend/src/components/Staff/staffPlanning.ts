/**
 * Types et utilitaires partagés par les pages Staff (planning event / staff)
 * et l'export PDF. API : backend/src/routes/staffPlanning.ts. Tables : migration 070.
 */

export interface StaffMember {
  id: string;
  name: string;
  color: string;
  base_hours: number | string | null;
  active: boolean;
  sort_order: number;
}

export interface StaffShift {
  id: string;
  staff_id: string;
  shift_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM[:SS]
  end_time: string; // HH:MM[:SS], <= start => lendemain
  note: string | null;
}

export type StaffEventType =
  | 'blindtest'
  | 'quizz'
  | 'battle_royal'
  | 'privatisation'
  | 'tournoi_mario_kart'
  | 'tournoi_smash_bros'
  | 'tournoi_echecs'
  | 'autre';

export interface StaffPlanningEvent {
  id: string;
  event_date: string;
  start_time: string;
  name: string;
  event_type: StaffEventType;
  custom_type: string | null;
  note: string | null;
  /** Evenement programme (Contenus > Evenements) cree depuis le planning (migration 071). */
  content_event_id?: string | null;
  /** Animateur place via Evenement > Events à animer (migration 072). */
  animator_id?: string | null;
  animator_name?: string | null;
}

export const EVENT_TYPES: { value: StaffEventType; label: string; color: string }[] = [
  { value: 'blindtest', label: 'Blindtest', color: '#8B5CF6' },
  { value: 'quizz', label: 'Quizz', color: '#3B82F6' },
  { value: 'battle_royal', label: 'Battle Royal', color: '#EF4444' },
  { value: 'privatisation', label: 'Privatisation', color: '#F59E0B' },
  { value: 'tournoi_mario_kart', label: 'Tournoi Mario Kart', color: '#10B981' },
  { value: 'tournoi_smash_bros', label: 'Tournoi Smash Bros', color: '#EC4899' },
  { value: 'tournoi_echecs', label: "Tournoi d'échecs", color: '#6B7280' },
  { value: 'autre', label: 'Autre', color: '#14B8A6' },
];

export function eventTypeMeta(type: StaffEventType) {
  return EVENT_TYPES.find((t) => t.value === type) ?? EVENT_TYPES[EVENT_TYPES.length - 1];
}

export function eventTypeLabel(ev: Pick<StaffPlanningEvent, 'event_type' | 'custom_type'>): string {
  if (ev.event_type === 'autre') return ev.custom_type || 'Autre';
  return eventTypeMeta(ev.event_type).label;
}

/** Couleurs proposées pour les employés (les 4 premières = planning papier). */
export const STAFF_COLOR_PRESETS = [
  '#00B050', '#FF0000', '#00B0F0', '#FFFF00',
  '#FFC000', '#7030A0', '#FF66CC', '#92D050', '#0070C0', '#C65911',
];

// ─── Dates (toujours en heure locale, jamais via toISOString) ────────────────

export function toYmd(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function fromYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Date + heure locales (navigateur, heure du bar) -> ISO UTC pour la table `events`. */
export function localDateTimeIso(ymd: string, time: string): string {
  const d = fromYmd(ymd);
  const [h, m] = time.split(':').map(Number);
  d.setHours(h, m || 0, 0, 0);
  return d.toISOString();
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** Lundi de la semaine de `d`. */
export function startOfWeek(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (r.getDay() + 6) % 7; // 0 = lundi
  r.setDate(r.getDate() - dow);
  return r;
}

export const DAY_NAMES = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
export const MONTH_NAMES = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

export function weekTitle(monday: Date): string {
  const sunday = addDays(monday, 6);
  const left =
    monday.getMonth() === sunday.getMonth()
      ? `${monday.getDate()}`
      : `${monday.getDate()} ${MONTH_NAMES[monday.getMonth()]}`;
  return `Semaine du ${left} au ${sunday.getDate()} ${MONTH_NAMES[sunday.getMonth()]} ${sunday.getFullYear()}`;
}

// ─── Heures ──────────────────────────────────────────────────────────────────

/** "HH:MM[:SS]" -> minutes depuis minuit. */
export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function minutesToTime(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** "17:30" -> "17h30", "17:00" -> "17h", "00:30" -> "0h30". */
export function formatHour(t: string): string {
  const min = timeToMinutes(t);
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

/** Durée d'un créneau en minutes ; une fin <= début veut dire le lendemain. */
export function shiftDurationMinutes(start: string, end: string): number {
  const d = (timeToMinutes(end) - timeToMinutes(start) + 1440) % 1440;
  return d === 0 ? 1440 : d;
}

/**
 * Position d'un créneau sur l'axe de la journée de service, en minutes depuis
 * le minuit du jour : un début avant 6h est compté comme la nuit suivante.
 */
export function shiftSpan(start: string, end: string): { from: number; to: number } {
  let from = timeToMinutes(start);
  if (from < 6 * 60) from += 1440;
  return { from, to: from + shiftDurationMinutes(start, end) };
}

/** 11.5 -> "11,5" ; 28 -> "28". */
export function formatHours(hours: number): string {
  const r = Math.round(hours * 100) / 100;
  return String(r).replace('.', ',');
}

/** Noir ou blanc selon la couleur de fond. */
export function textColorFor(hex: string): string {
  const c = hex.replace('#', '');
  if (c.length !== 6) return '#111827';
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111827' : '#FFFFFF';
}

/** Défensif (cf. CLAUDE.md 4.5). */
export function listOf<T>(data: unknown): T[] {
  const d = data as { items?: unknown } | undefined;
  const list = d?.items ?? data;
  return Array.isArray(list) ? (list as T[]) : [];
}

export function apiErrorMessage(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { message?: string } } };
  return e?.response?.data?.message ?? fallback;
}

// ─── Mise en page de la semaine (écran et PDF) ───────────────────────────────

export interface PlacedShift {
  shift: StaffShift;
  lane: number;
  from: number;
  to: number;
}

export interface WeekDay {
  date: Date;
  ymd: string;
  shifts: PlacedShift[];
  laneCount: number;
  events: StaffPlanningEvent[];
}

export interface WeekLayout {
  days: WeekDay[];
  /** Bornes de la grille, en minutes depuis le minuit du jour (heures pleines). */
  startMin: number;
  endMin: number;
}

/** Grille par défaut 14h - 2h (fermeture max du bar), élargie si un créneau en sort. */
export function computeWeekLayout(
  monday: Date,
  shifts: StaffShift[],
  events: StaffPlanningEvent[],
): WeekLayout {
  let startMin = 14 * 60;
  let endMin = 26 * 60;

  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const ymd = toYmd(date);
    const dayShifts = shifts
      .filter((s) => s.shift_date === ymd)
      .map((shift) => ({ shift, ...shiftSpan(shift.start_time, shift.end_time) }))
      .sort((a, b) => a.from - b.from || a.to - b.to);

    // Premier couloir libre : deux créneaux qui se chevauchent sont côte à côte.
    const laneEnds: number[] = [];
    const placed: PlacedShift[] = dayShifts.map((s) => {
      let lane = laneEnds.findIndex((end) => end <= s.from);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(s.to);
      } else {
        laneEnds[lane] = s.to;
      }
      startMin = Math.min(startMin, Math.floor(s.from / 60) * 60);
      endMin = Math.max(endMin, Math.ceil(s.to / 60) * 60);
      return { ...s, lane };
    });

    return {
      date,
      ymd,
      shifts: placed,
      laneCount: Math.max(1, laneEnds.length),
      events: events
        .filter((e) => e.event_date === ymd)
        .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time)),
    };
  });

  return { days, startMin, endMin };
}

/** Total d'heures de la semaine par employé. */
export function totalHoursByMember(shifts: StaffShift[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of shifts) {
    out[s.staff_id] = (out[s.staff_id] ?? 0) + shiftDurationMinutes(s.start_time, s.end_time) / 60;
  }
  return out;
}

/** "14 - 15", "23 - 00", "00H - 1H", "1H - 2H" comme sur le planning papier. */
export function hourRowLabel(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const n = (h + 1) % 24;
  if (h === 0) return '00H - 1H';
  if (h < 6) return `${h}H - ${n}H`;
  return `${h} - ${n === 0 ? '00' : n}`;
}
