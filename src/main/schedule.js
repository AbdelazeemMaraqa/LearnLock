// Pure scheduling logic (no Electron): a daily window [windowStart, deadline] on learning days.
// The learner can start any time inside the window; at the deadline an unstarted session auto-locks.
// ctx = { schedule: settings.schedule, days: state.days, makeups: state.makeups, installedAt }

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function atTime(dateStr, hhmm) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi, 0, 0);
}

const statusOf = (ctx, key, date) => {
  const d = ctx.days[key] || (key === `${date}@day` && ctx.days[`${date}@base`]); // v1 key alias
  return (d && d.status) || null;
};

function slotsFor(date, ctx) {
  const sch = ctx.schedule;
  const day = atTime(date, '00:00').getDay();
  const out = [];
  if (sch.days.includes(day)) out.push({ key: `${date}@day`, date, windowStart: sch.windowStart, deadline: sch.deadline });
  for (const m of (ctx.makeups && ctx.makeups[date]) || []) out.push({ key: `${date}@${m.id}`, date, windowStart: '00:00', deadline: m.time, makeup: true });
  return out.map((s) => ({ ...s, start: atTime(date, s.windowStart), due: atTime(date, s.deadline), status: statusOf(ctx, s.key, date) }))
    .sort((a, b) => a.due - b.due);
}

function upcoming(now, ctx, days = 7) {
  const res = [];
  for (let i = 0; i < days; i++) res.push(...slotsFor(ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)), ctx));
  return res;
}

// Today's first slot that hasn't been done/rescheduled (counts only slots after installation).
function openSlotToday(now, ctx) {
  return slotsFor(ymd(now), ctx).find((s) => !s.status && !(ctx.installedAt && s.due.getTime() < ctx.installedAt)) || null;
}

// What the scheduler should do now. `seen` = {prepared:Set, ready:Set, reminded:Set} of slot keys already handled.
function actions(now, ctx, seen) {
  const out = [];
  const t = now.getTime();
  const remMs = (ctx.schedule.reminderMin || 0) * 60000;
  for (const s of slotsFor(ymd(now), ctx)) {
    if (s.status) continue;
    if (ctx.installedAt && s.due.getTime() < ctx.installedAt) continue; // don't catch up slots from before setup
    if (t >= s.start.getTime() - 60 * 60000 && !seen.prepared.has(s.key)) out.push({ type: 'prepare', slot: s });
    if (t >= s.start.getTime() && t < s.due.getTime() - remMs && !seen.ready.has(s.key)) out.push({ type: 'ready', slot: s });
    if (remMs && t >= s.due.getTime() - remMs && t < s.due.getTime() && !seen.reminded.has(s.key)) out.push({ type: 'remind', slot: s });
    if (t >= s.due.getTime()) { out.push({ type: 'lock', slot: s }); break; } // catch up later the same day if asleep/off
  }
  return out;
}

// True when schedule settings should not be changed (within 60 minutes before an open deadline).
function nearDeadline(now, ctx) {
  const t = now.getTime();
  return slotsFor(ymd(now), ctx).some((s) => !s.status && s.due.getTime() - t < 60 * 60000 && s.due.getTime() > t);
}

module.exports = { ymd, atTime, slotsFor, upcoming, openSlotToday, actions, nearDeadline };
