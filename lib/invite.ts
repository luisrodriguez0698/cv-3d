/** Utilidades de las invitaciones: archivo de calendario (.ics) y enlace de WhatsApp. */

const pad = (n: number) => String(n).padStart(2, "0");
const icsDate = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;

/** Descarga un evento .ics (lo abren Google Calendar, Apple Calendar y Outlook). */
export function downloadIcs(e: { title: string; start: Date; hours: number; location: string; description: string; file: string }) {
  const end = new Date(e.start.getTime() + e.hours * 3_600_000);
  const esc = (s: string) => s.replace(/[,;\\]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CV Luis Rodriguez//Demo invitaciones//ES",
    "BEGIN:VEVENT",
    `UID:${e.file}-${e.start.getTime()}@demo`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(e.start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${esc(e.title)}`,
    `LOCATION:${esc(e.location)}`,
    `DESCRIPTION:${esc(e.description)}`,
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(e.title)} es mañana`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([body], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${e.file}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Enlace de WhatsApp con el mensaje ya escrito. Sin número: WhatsApp deja elegir el contacto
 * (en una invitación real se pondría el número del anfitrión).
 */
export const whatsappLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/** Cuenta regresiva (se calcula solo en el navegador para evitar desajustes de hidratación). */
export function diffParts(target: Date, now: number) {
  const diff = Math.max(0, target.getTime() - now);
  return {
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor(diff / 3_600_000) % 24,
    minutes: Math.floor(diff / 60_000) % 60,
    seconds: Math.floor(diff / 1000) % 60,
  };
}
