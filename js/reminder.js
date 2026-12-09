// Recordatorio diario: calcula los avisos de los próximos días. La app
// Android los programa en el propio móvil como notificaciones locales, así
// que llegan sin conexión y sin servidor.
(function (root) {
  'use strict';

  const DAYS = 30;       // Avisos que se dejan programados por adelantado.
  const FIRST_ID = 1000; // Ids reservados para el recordatorio.
  const TITLE = 'Código Morse';

  const ids = (days = DAYS) => Array.from({ length: days }, (_, i) => FIRST_ID + i);

  const pad = (n) => String(n).padStart(2, '0');
  const timeText = (hour, minute) => `${pad(hour)}:${pad(minute)}`;

  function parseTime(text) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || '').trim());
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    return { hour: +m[1], minute: +m[2] };
  }

  function body(streak) {
    return streak > 0
      ? `Llevas ${streak} ${streak === 1 ? 'día' : 'días'} de racha. ¿Hacemos la lección de hoy? 📡`
      : '¿Hacemos la lección de hoy? 📡';
  }

  // Avisos desde hoy (si aún no es la hora y no has practicado) o desde
  // mañana. La racha solo se menciona en el primer aviso, el único día en
  // que sigue viva si no vuelves a abrir la app.
  function plan({ hour, minute, now = new Date(), doneToday = false, streak = 0, days = DAYS }) {
    const first = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
    const today = !doneToday && first > now;
    if (!today) first.setDate(first.getDate() + 1);
    // Si no has practicado hoy, mañana la racha ya estará rota.
    const alive = today || doneToday ? streak : 0;
    return ids(days).map((id, i) => {
      const at = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i, hour, minute);
      return { id, at, title: TITLE, body: body(i === 0 ? alive : 0) };
    });
  }

  const api = { DAYS, ids, plan, timeText, parseTime };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Reminder = api;
})(typeof window !== 'undefined' ? window : globalThis);
