/**
 * Export PDF du planning staff d'une semaine, sur le modèle du planning papier :
 * A4 paysage, une colonne par jour (élargie s'il y a des créneaux côte à côte),
 * blocs colorés par employé, bandeau des événements, puis le récapitulatif des
 * heures (base indispensable / total de la semaine).
 */

import { jsPDF } from 'jspdf';
import {
  DAY_NAMES,
  type StaffMember,
  type StaffPlanningEvent,
  type StaffShift,
  computeWeekLayout,
  eventTypeLabel,
  formatHour,
  formatHours,
  hourRowLabel,
  textColorFor,
  toYmd,
  totalHoursByMember,
  weekTitle,
} from './staffPlanning';

function rgb(hex: string): [number, number, number] {
  const c = hex.replace('#', '');
  return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)];
}

export function exportPlanningPdf(
  monday: Date,
  members: StaffMember[],
  shifts: StaffShift[],
  events: StaffPlanningEvent[],
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const layout = computeWeekLayout(monday, shifts, events);
  const memberById = new Map(members.map((m) => [m.id, m]));

  const pageW = 297;
  const marginX = 10;
  const hourColW = 18;
  const top = 22;
  const headerH = 7;
  const bandH = 3;
  const rowH = 8.5;
  const hours = (layout.endMin - layout.startMin) / 60;
  const gridTop = top + headerH + bandH;
  const gridH = hours * rowH;
  const eventsMax = Math.max(1, ...layout.days.map((d) => d.events.length));
  const eventsH = Math.max(8, eventsMax * 6 + 2);

  const totalLanes = layout.days.reduce((s, d) => s + d.laneCount, 0);
  const daysW = pageW - 2 * marginX - hourColW;
  const laneW = daysW / totalLanes;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`Planning - ${weekTitle(monday)}`, pageW / 2, 14, { align: 'center' });

  doc.setLineWidth(0.2);
  doc.setDrawColor(0, 0, 0);

  // Colonne des heures
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.rect(marginX, top, hourColW, headerH);
  doc.text('Heure', marginX + 1.5, top + headerH + bandH - 0.6);
  for (let i = 0; i < hours; i++) {
    const y = gridTop + i * rowH;
    doc.rect(marginX, y, hourColW, rowH);
    doc.text(hourRowLabel(layout.startMin + i * 60), marginX + 1.5, y + rowH / 2 + 1.2);
  }
  doc.rect(marginX, gridTop + gridH, hourColW, eventsH);
  doc.text('Events', marginX + 1.5, gridTop + gridH + eventsH / 2 + 1.2);

  // Jours
  let x = marginX + hourColW;
  layout.days.forEach((day, i) => {
    const w = day.laneCount * laneW;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    doc.rect(x, top, w, headerH);
    doc.text(`${DAY_NAMES[i].toUpperCase()} ${day.date.getDate()}`, x + w / 2, top + headerH / 2 + 1.3, {
      align: 'center',
    });
    doc.setFillColor(89, 89, 89);
    doc.rect(x, top + headerH, w, bandH, 'FD');

    // Cadre des heures du jour
    doc.rect(x, gridTop, w, gridH);

    for (const p of day.shifts) {
      const m = memberById.get(p.shift.staff_id);
      const color = m?.color ?? '#9CA3AF';
      const bx = x + p.lane * laneW;
      const by = gridTop + ((p.from - layout.startMin) / 60) * rowH;
      const bh = ((p.to - p.from) / 60) * rowH;
      doc.setFillColor(...rgb(color));
      doc.rect(bx, by, laneW, bh, 'FD');

      doc.setTextColor(...rgb(textColorFor(color)));
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      const label = [
        m?.name ?? '?',
        `${formatHour(p.shift.start_time)} - ${formatHour(p.shift.end_time)}`,
      ];
      const lines = label.flatMap((l) => doc.splitTextToSize(l, laneW - 2) as string[]);
      const lineH = 3;
      let ty = by + bh / 2 - ((lines.length - 1) * lineH) / 2 + 1;
      for (const line of lines) {
        doc.text(line, bx + laneW / 2, ty, { align: 'center' });
        ty += lineH;
      }
    }

    // Bandeau des événements
    const ey = gridTop + gridH;
    doc.setFillColor(89, 89, 89);
    doc.rect(x, ey, w, eventsH, 'FD');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(7);
    day.events.forEach((ev, k) => {
      const txt = `${ev.name} ${formatHour(ev.start_time)}`;
      const line = (doc.splitTextToSize(txt, w - 2) as string[])[0];
      doc.text(line, x + w / 2, ey + 4.5 + k * 6, { align: 'center' });
    });

    // Notes sous le bandeau (ex. "animé par ...")
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(6.5);
    const notes = day.events
      .map((ev) => [ev.animator_name ? `Animé par ${ev.animator_name}` : '', ev.note ?? ''].filter(Boolean).join(', '))
      .filter(Boolean)
      .join(' / ');
    if (notes) {
      const nl = doc.splitTextToSize(notes, w - 1) as string[];
      doc.text(nl.slice(0, 3), x + 0.5, ey + eventsH + 3.5);
    }

    x += w;
  });

  // Récapitulatif des heures
  const totals = totalHoursByMember(shifts);
  const shown = members.filter((m) => m.active || totals[m.id]);
  let ly = gridTop + gridH + eventsH + 14;
  const lx = marginX + hourColW + 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(0, 0, 0);
  doc.text('Employé', lx, ly);
  doc.text('Base horaire', lx + 40, ly);
  doc.text('Total semaine', lx + 65, ly);
  doc.setFont('helvetica', 'normal');
  ly += 2;
  for (const m of shown) {
    doc.setFillColor(...rgb(m.color));
    doc.setDrawColor(...rgb(m.color));
    doc.rect(lx, ly, 32, 4.5, 'F');
    doc.setTextColor(...rgb(textColorFor(m.color)));
    doc.text(m.name, lx + 1, ly + 3.3);
    doc.setTextColor(0, 0, 0);
    const base = m.base_hours === null || m.base_hours === '' ? '-' : formatHours(Number(m.base_hours));
    doc.text(base, lx + 52, ly + 3.3, { align: 'right' });
    doc.text(`${formatHours(totals[m.id] ?? 0)} h`, lx + 82, ly + 3.3, { align: 'right' });
    ly += 5;
  }

  // Types d'événements de la semaine, à droite
  const weekEvents = layout.days.flatMap((d) => d.events);
  if (weekEvents.length > 0) {
    let ry = gridTop + gridH + eventsH + 14;
    const rx = pageW / 2 + 20;
    doc.setFont('helvetica', 'bold');
    doc.text('Événements', rx, ry);
    doc.setFont('helvetica', 'normal');
    ry += 5;
    for (const d of layout.days) {
      for (const ev of d.events) {
        const dayName = DAY_NAMES[(d.date.getDay() + 6) % 7];
        const line = `${dayName} ${d.date.getDate()} - ${formatHour(ev.start_time)} : ${ev.name} (${eventTypeLabel(ev)})`;
        doc.text((doc.splitTextToSize(line, pageW - rx - marginX) as string[])[0], rx, ry);
        ry += 4.2;
        if (ry > 200) break;
      }
    }
  }

  doc.save(`planning-staff-${toYmd(monday)}.pdf`);
}
