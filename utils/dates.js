const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDateTime = (d) => `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
module.exports = {
  today: () => fmtDate(new Date()),
  now: () => fmtDateTime(new Date()),
  currentMonth: () => fmtDate(new Date()).slice(0, 7),
  nextMonth: (month) => { const [y, m] = month.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`; },
  addDays: (dateStr, days) => { const d = new Date(dateStr + 'T00:00:00'); d.setDate(d.getDate() + days); return fmtDate(d); },
  fmtDate, fmtDateTime,
};
