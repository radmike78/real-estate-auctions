// Clark County sales run on Las Vegas (Pacific) wall-clock time.

/** Converts a Las Vegas wall-clock time to an ISO UTC string (handles PST/PDT). */
export function pacificToIso(y: number, month0: number, d: number, h: number, mi = 0): string {
  const guess = Date.UTC(y, month0, d, h, mi);
  const offsetOf = (t: number) => {
    const name =
      new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', timeZoneName: 'longOffset' })
        .formatToParts(new Date(t))
        .find((p) => p.type === 'timeZoneName')?.value ?? 'GMT-08:00';
    const m = name.match(/GMT([+-])(\d{2}):(\d{2})/);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 60_000 : 0;
  };
  const first = guess - offsetOf(guess);
  return new Date(guess - offsetOf(first)).toISOString();
}

/** "5 minutes ago", "3 hours ago", "2 days ago" — for "last checked" labels. */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'} ago`;
  if (!Number.isFinite(s)) return 'unknown';
  if (s < 90) return 'just now';
  if (s < 3600) return unit(Math.round(s / 60), 'minute');
  if (s < 86_400) return unit(Math.round(s / 3600), 'hour');
  return unit(Math.round(s / 86_400), 'day');
}

/** Today's date (YYYY-MM-DD) in Nevada/California time, the day paid-through and license dates are written in. */
export function pacificDay(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** A Nevada legal holiday (NRS 236.015), as observed (a Sunday holiday on Monday, a Saturday one on Friday): county
 * offices are closed. */
export const nvHoliday = (t: Date): boolean => {
  const y = t.getFullYear(); const m = t.getMonth(); const day = t.getDate();
  const nth = (mo: number, wd: number, n: number) => { const f = new Date(y, mo, 1).getDay(); return 1 + ((wd - f + 7) % 7) + (n - 1) * 7; };
  const last = (mo: number, wd: number) => { const lastDay = new Date(y, mo + 1, 0); return lastDay.getDate() - ((lastDay.getDay() - wd + 7) % 7); };
  const fixed = [[y, 0, 1], [y + 1, 0, 1], [y, 5, 19], [y, 6, 4], [y, 10, 11], [y, 11, 25]].some(([yy, mo, dd]) => { const h = new Date(yy, mo, dd); const o = h.getDay() === 0 ? new Date(yy, mo, dd + 1) : h.getDay() === 6 ? new Date(yy, mo, dd - 1) : h; return o.getFullYear() === y && o.getMonth() === m && o.getDate() === day; });
  const thanks = nth(10, 4, 4);
  return fixed || (m === 0 && day === nth(0, 1, 3)) || (m === 1 && day === nth(1, 1, 3)) || (m === 4 && day === last(4, 1)) || (m === 8 && day === nth(8, 1, 1)) || (m === 9 && day === last(9, 5)) || (m === 10 && (day === thanks || day === thanks + 1));
};

// xs1 (E15): each state's own rule for a period whose last day falls on a weekend or a holiday. DeedOwl names the day the
// rule points to and asterisks it: whether that rule reaches a given redemption period is a legal question.
const nthDay = (y: number, mo: number, wd: number, n: number) => { const f = new Date(y, mo, 1).getDay(); return 1 + ((wd - f + 7) % 7) + (n - 1) * 7; };
const lastDay = (y: number, mo: number, wd: number) => { const l = new Date(y, mo + 1, 0); return l.getDate() - ((l.getDay() - wd + 7) % 7); };
const sameDay = (a: Date, y: number, mo: number, dd: number) => { const b = new Date(y, mo, dd); return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); };
/** An Arizona holiday (A.R.S. 1-301): every Sunday, and the listed weekday holidays, with a Sunday one observed the
 *  next Monday (1-301(B)) and a Saturday New Year's Day, Independence Day, Veterans' Day or Christmas the Friday before
 *  (1-301(C)). (The Sunday-observed days, 1-301(D) to (F), are Sundays already.) */
export const azHoliday = (t: Date): boolean => {
  if (t.getDay() === 0) return true;
  const y = t.getFullYear(); const m = t.getMonth(); const day = t.getDate();
  const fixed = [[y, 0, 1], [y + 1, 0, 1], [y, 6, 4], [y, 10, 11], [y, 11, 25]].some(([yy, mo, dd]) => { const h = new Date(yy, mo, dd); const o = h.getDay() === 0 ? new Date(yy, mo, dd + 1) : h.getDay() === 6 ? new Date(yy, mo, dd - 1) : h; return sameDay(t, o.getFullYear(), o.getMonth(), o.getDate()) || sameDay(t, yy, mo, dd); });
  return fixed || (m === 0 && day === nthDay(y, 0, 1, 3)) || (m === 1 && day === nthDay(y, 1, 1, 3)) || (m === 4 && day === lastDay(y, 4, 1)) || (m === 8 && day === nthDay(y, 8, 1, 1)) || (m === 9 && day === nthDay(y, 9, 1, 2)) || (m === 10 && day === nthDay(y, 10, 4, 4));
};
/** Easter Sunday (Gregorian), as [month0, day]. */
const easter = (y: number): [number, number] => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), dd = ((h + l - 7 * m + 114) % 31) + 1; return [mo - 1, dd]; };
/** A Utah legal holiday (Utah Code 63G-1-301(1), (2)): the fixed days (a Saturday one observed the Friday before, a Sunday
 *  one the Monday after), the Monday and Thursday holidays, Good Friday, Juneteenth as observed, and every Sunday.
 *  (X1e, TX4-F4: through 2026, Juneteenth on a Tuesday to Friday is observed the Monday before and on a weekend the Monday
 *  after (former 63G-1-301(2)(c), (d)); the version effective Jan 1, 2027 makes June 19 a fixed (1)(a) day, observed as the
 *  others: a Saturday on the Friday before, a Sunday on the Monday after.) */
export const utHoliday = (t: Date): boolean => {
  if (t.getDay() === 0) return true;
  const y = t.getFullYear(); const m = t.getMonth(); const day = t.getDate();
  const fixed = [[y, 0, 1], [y + 1, 0, 1], ...(y >= 2027 ? [[y, 5, 19]] : []), [y, 6, 4], [y, 6, 24], [y, 10, 11], [y, 11, 25]].some(([yy, mo, dd]) => { const h = new Date(yy, mo, dd); const o = h.getDay() === 0 ? new Date(yy, mo, dd + 1) : h.getDay() === 6 ? new Date(yy, mo, dd - 1) : h; return sameDay(t, o.getFullYear(), o.getMonth(), o.getDate()); });
  const j = new Date(y, 5, 19); const jw = j.getDay(); const june = y >= 2027 ? 0 : jw === 1 ? 19 : jw >= 2 && jw <= 5 ? 19 - (jw - 1) : jw === 6 ? 21 : 20;
  const [em, ed] = easter(y); const gf = new Date(y, em, ed - 2);
  return fixed || (m === 5 && day === june) || sameDay(t, gf.getFullYear(), gf.getMonth(), gf.getDate()) || (m === 0 && day === nthDay(y, 0, 1, 3)) || (m === 1 && day === nthDay(y, 1, 1, 3)) || (m === 4 && day === lastDay(y, 4, 1)) || (m === 8 && day === nthDay(y, 8, 1, 1)) || (m === 9 && day === nthDay(y, 9, 1, 2)) || (m === 10 && day === nthDay(y, 10, 4, 4));
};
/** A Texas legal holiday (Gov. Code 662.021): the national holidays of 662.003(a) and the state holidays of 662.003(b)(1)
 *  to (6), on their own dates (Texas law moves none of them). */
export const txHoliday = (t: Date): boolean => {
  const y = t.getFullYear(); const m = t.getMonth(); const day = t.getDate();
  const thanks = nthDay(y, 10, 4, 4);
  return [[0, 1], [6, 4], [10, 11], [11, 25], [0, 19], [2, 2], [3, 21], [5, 19], [7, 27]].some(([mo, dd]) => m === mo && day === dd) || (m === 0 && day === nthDay(y, 0, 1, 3)) || (m === 1 && day === nthDay(y, 1, 1, 3)) || (m === 4 && day === lastDay(y, 4, 1)) || (m === 8 && day === nthDay(y, 8, 1, 1)) || (m === 10 && (day === thanks || day === thanks + 1));
};
