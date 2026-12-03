export function formatMoney(amount, currency = '£') {
  const n = Number(amount) || 0;
  const isWhole = Math.abs(n - Math.round(n)) < 0.005;
  return `${currency}${isWhole ? Math.round(n).toLocaleString() : n.toFixed(2)}`;
}

export function formatHours(hoursFloat) {
  if (!hoursFloat || hoursFloat <= 0) return '0 mins';
  const totalMins = Math.round(hoursFloat * 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m} min${m === 1 ? '' : 's'}`;
  if (m === 0) return `${h} hr${h === 1 ? '' : 's'}`;
  return `${h}h ${m}m`;
}

export function formatCountdown(msRemaining) {
  if (msRemaining <= 0) return 'Ready to decide!';
  const totalSeconds = Math.floor(msRemaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  return `${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
}

export function formatReadyTime(endsAt, now = Date.now()) {
  const remaining = (Number(endsAt) || 0) - now;
  if (remaining <= 0) return 'ready to decide';
  if (remaining < 3600 * 1000) {
    const mins = Math.max(1, Math.ceil(remaining / 60000));
    if (mins < 60) return `ready in ${mins} min`;
  }

  const endDate = new Date(endsAt);
  const nowDate = new Date(now);
  const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const startOfEndDay = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate()).getTime();
  const dayDiff = Math.round((startOfEndDay - startOfToday) / 86400000);

  const timeOpts =
    endDate.getMinutes() === 0
      ? { hour: 'numeric', hour12: true }
      : { hour: 'numeric', minute: '2-digit', hour12: true };
  const timeStr = new Intl.DateTimeFormat('en-GB', timeOpts)
    .format(endDate)
    .replace(/\s+([ap]\.?m\.?)$/i, (_, m) => m.replace(/\./g, '').toLowerCase());

  if (dayDiff === 0) return `ready today, ${timeStr}`;
  if (dayDiff === 1) return `ready tomorrow, ${timeStr}`;
  if (dayDiff > 1 && dayDiff < 7) {
    const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(endDate);
    return `ready ${weekday}, ${timeStr}`;
  }
  const dateLabel = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric' }).format(endDate);
  return `ready ${dateLabel}, ${timeStr}`;
}

export function formatWaitedDuration(item) {
  const addedAt = Number(item?.addedAt) || 0;
  const endsAt = Number(item?.endsAt) || 0;
  const derivedHrs = addedAt > 0 && endsAt > addedAt ? Math.round((endsAt - addedAt) / 3600000) : 0;
  const hrs = derivedHrs > 0 ? derivedHrs : Math.round(Number(item?.durationHours) || 0);
  if (hrs >= 24) {
    const days = Math.round(hrs / 24);
    return `${days} day${days === 1 ? '' : 's'}`;
  }
  return `${Math.max(1, hrs)}h`;
}

export function normalizeSafeUrl(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) return `https://${trimmed}`;
  return '';
}

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function toIcsUtcTimestamp(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    d.getUTCFullYear() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    'T' +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    'Z'
  );
}

export function downloadCoolingReminderIcs(item, currency) {
  const startMs = Math.max(Date.now() + 60 * 1000, item.endsAt);
  const endMs = startMs + 15 * 60 * 1000;
  const lines = [
    `Item: ${item.name} (${formatMoney(item.price, currency)} / ${formatHours(item.hoursWorked)} of work)`,
    item.note ? `Your original excuse: ${item.note}` : '',
    item.verdictSummary?.headline ? `Hold On. verdict: ${item.verdictSummary.headline}` : '',
    item.verdictSummary?.deepDiveNote ? `Workaround to test: ${item.verdictSummary.deepDiveNote}` : '',
    item.url ? `Link: ${item.url}` : '',
    'Wait finished — ask yourself: do you still genuinely want this, or has the urge faded?'
  ].filter(Boolean);

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Hold On.//Impulse Control//EN',
    'BEGIN:VEVENT',
    `UID:${item.id}@holdon.local`,
    `DTSTAMP:${toIcsUtcTimestamp(Date.now())}`,
    `DTSTART:${toIcsUtcTimestamp(startMs)}`,
    `DTEND:${toIcsUtcTimestamp(endMs)}`,
    `SUMMARY:${escapeIcsText(`Hold On. Wait Check-In: ${item.name} (${formatMoney(item.price, currency)})`)}`,
    `DESCRIPTION:${escapeIcsText(lines.join('\n'))}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hold-on-${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'reminder'}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export function buildThirtyDayCheckInIcs(entry, currency = '£', daysAhead = 30) {
  const baseMs = Number(entry?.resolvedAt) || Date.now();
  const startMs = Math.max(Date.now() + 60 * 1000, baseMs + daysAhead * 86400 * 1000);
  const endMs = startMs + 15 * 60 * 1000;
  const lines = [
    `30-Day Accountability Check-In for: ${entry.name} (${formatMoney(entry.price, currency)})`,
    entry.note ? `Your original excuse: "${entry.note}"` : '',
    entry.estimatedUses > 0 ? `You estimated using it ${entry.estimatedUses}x/year.` : '',
    entry.thirtyDayForecast ? `Original 30-day forecast: ${entry.thirtyDayForecast}` : '',
    'Open Hold On. to rate whether it was Worth it, Meh, or Regret — and why.'
  ].filter(Boolean);

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Hold On.//Impulse Control//EN',
    'BEGIN:VEVENT',
    `UID:${entry.id || Date.now()}-30d@holdon.local`,
    `DTSTAMP:${toIcsUtcTimestamp(Date.now())}`,
    `DTSTART:${toIcsUtcTimestamp(startMs)}`,
    `DTEND:${toIcsUtcTimestamp(endMs)}`,
    `SUMMARY:${escapeIcsText(`Hold On. 30-Day Check-In: ${entry.name} (${formatMoney(entry.price, currency)})`)}`,
    `DESCRIPTION:${escapeIcsText(lines.join('\n'))}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
}

export function downloadThirtyDayCheckInIcs(entry, currency = '£', daysAhead = 30) {
  const ics = buildThirtyDayCheckInIcs(entry, currency, daysAhead);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hold-on-30day-${(entry.name || 'item').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'checkin'}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}
