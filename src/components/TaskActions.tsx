import { clearsOnPostpone, loadPacket, RECORDED_ROWS, renameMerged, sameDate, sidPayee, sidSamePayee, sidTail, SID_NOTE, sidUntidy, type PacketData } from '../lib/dealPacket';
import { dayOf, DEED_AFTER_WAIT, DEED_ROWS, prettyDay, REDEEMED_ROW, savedStageOf, setDealStage, type PlanTask, withRow } from '../lib/dealStage';
import { loadDeals } from '../lib/analyze';
import { markDealStepDone } from '../lib/roadmapState';
import { pressGuard } from '../lib/pressGuard';

/**
 * A task's answer buttons (the packet and My plan): mark a date row handled, or move the deal on ("I won", "It was
 * redeemed"). `edit` changes the deal's packet; `after` puts the cursor on what comes next.
 */
// (Today in the deal's state, so a date recorded from Tokyo is still Nevada's day.)
const todayFor = (dealId: string) => dayOf(loadDeals().find((x) => x.id === dealId), new Date());
// (One guard for the packet and My plan: a double-click answers one step, not the next one that takes its place.)
const press = pressGuard();

export default function TaskActions({ task, dealId, edit, after, big = false }: { task: PlanTask; dealId: string; edit: (f: (p: PacketData) => PacketData) => void; after: (el: HTMLElement, finished?: boolean) => void; big?: boolean }) {
  // The answer that moves the deal on is the main button when the task is a question.
  const main = `btn${big ? ' big' : ''}`;
  const tick = task.tick;
  const add = task.advance2?.addRow;
  const step = `${dealId}|${task.key}|${task.label}`;
  // (calows18, CL26-1: an answer whose outcome the step names last comes after the other answers.)
  const recordBtnOf = (r0: PlanTask['record']) => r0 && (
    <button type="button" className={task.answer && !task.advance && !task.tick && !task.wait ? main : 'btn btn-secondary'} onClick={(e) => { if (!press(step)) return; const el = e.currentTarget; const r = r0; /* (each SID payoff is its own payment: the answer marks the open one due first) */ const oneSid = (p: PacketData) => p.dates.reduce((b, x, k) => (sameDate(x, 'SID certificate payoff') && !x.resolved && (b < 0 || (x.when || '9999') < (p.dates[b].when || '9999')) ? k : b), -1); edit((p) => { const rows = r.replace ? [...p.dates.filter((x) => !sameDate(x, r.row.what)), { ...r.row }] : p.dates.some((x) => sameDate(x, r.row.what)) ? p.dates.map((x, j) => (/* (X1i, TX8-F4: a settled note opened again, as when first pressed) */ r.reopen && !x.own && !!x.resolved && sameDate(x, r.row.what) ? { ...x, resolved: false, when: r.row.when } : sameDate(x, r.row.what) && r.row.resolved && (!sameDate(r.row.what, 'SID certificate payoff') || j === oneSid(p)) ? { ...x, when: x.when || r.row.when, /* (a Who that names no payee, like "Me", takes the answer's payee) */ who: sameDate(x, 'SID certificate payoff') && r.row.who && !sidPayee(x) ? r.row.who : x.who || r.row.who, resolved: true } : x)) : [...p.dates, { ...r.row }]; /* (calows19, T27-F1: more answer rows, each marked handled if it's there, else added) */ const rows2 = (r.also ?? []).reduce((acc, a) => (acc.some((x) => sameDate(x, a.what)) ? acc.map((x) => (sameDate(x, a.what) && !x.own ? { ...x, when: x.when || a.when, who: x.who || a.who, resolved: true } : x)) : [...acc, { ...a }]), rows); const closed = r.closes ? rows2.map((x) => (x.what === r.closes ? { ...x, resolved: true, /* (a worked-out date the step showed, kept on the row it settles) */ when: /* (X1h: a note settled on the day it came) */ r.closesAt || x.when || r.closesWhen || '' } : x)) : rows2; /* (open rows the answer makes moot go; a renamed row keeps one of its kind) */ const dropped0 = r.drops ? closed.filter((x) => x.own || x.resolved || !r.drops!.some((n) => sameDate(x, n))) : closed; /* (calows16: rows moot only while blank, as tick.dropsBlank) */ const dropped = r.dropsBlank ? dropped0.filter((x) => x.own || x.resolved || !!x.when || !!(x.who ?? '').trim() || !r.dropsBlank!.some((n) => sameDate(x, n))) : dropped0; return { ...p, dates: r.renames ? renameMerged(dropped, r.renames.from, r.renames.to) : dropped }; }); if (r.step) markDealStepDone(`analyzed:${dealId}`, r.step); after(el); }}>{r0.label}</button>
  );
  const recordBtn = recordBtnOf(task.record);
  // (X1k, CL10-2: the same button for advanceEnd, a closing-week stage move shown after the step's own answers.)
  const advanceBtnOf = (a: NonNullable<PlanTask['advance']>, cls: string) => (
    <button type="button" className={cls} onClick={(e) => { if (!press(step)) return; const el = e.currentTarget; const ticks = a.ticks; const who = a.tickWho ?? ''; const on = a.tickWhen ?? todayFor(dealId); /* (A recording row already dated as expected: the windows count from the real recording day, so ask which it is.) */ const dk = loadDeals().find((x) => x.id === dealId); const deedNames = dk?.state === 'NV' && dk.kind === 'trustee' ? DEED_ROWS.trustee : dk?.state === 'NV' && dk.kind === 'taxSale' ? DEED_ROWS.tax : ['Certificate of sale recorded', 'Certificate of sale received']; const pk0 = loadPacket(`analyzed:${dealId}`); /* (A row of this kind already marked handled with its date: that's the recording; other dates are left alone.) */ const doneOn = ticks?.length ? pk0.dates.find((x) => ticks.some((n) => sameDate(x, n)) && x.resolved && !!x.when)?.when : undefined; const expOk = (x: PacketData['dates'][number]) => ticks!.some((n) => sameDate(x, n)) && deedNames.some((r) => sameDate(x, r)) && !!x.when && !x.resolved && x.when !== on; /* (a date already past first, the reader's own before the site's; then a future one) */ const past = (x: PacketData['dates'][number]) => x.when < on; /* (A row of this kind dated today, the reader's first: recorded today, no question.) */ const todayRow = ticks?.length && !doneOn ? pk0.dates.find((x) => ticks.some((n) => sameDate(x, n)) && !x.resolved && x.when === on && !!x.own) : undefined; const exp = ticks?.length && !doneOn && !todayRow ? pk0.dates.find((x) => expOk(x) && past(x) && !!x.own) ?? pk0.dates.find((x) => expOk(x) && past(x)) ?? pk0.dates.find((x) => expOk(x) && !!x.own) ?? pk0.dates.find(expOk) : undefined; const later = !!exp && exp.when > on; const got = !!exp && /received/i.test(exp.what); const rec = got ? 'received' : 'recorded'; /* (the step already named this row's date and asked whether it's the recording date: don't ask twice) */ const asked = !!exp && !later && !!a.confirmed && a.confirmed.what === exp.what && a.confirmed.when === exp.when; if (exp && !asked && !window.confirm(later ? `The date in Key dates for “${exp.what}” (${prettyDay(exp.when)}) is after today. If it was ${rec} today (${prettyDay(on)}), choose OK. If it isn’t ${rec} yet, choose Cancel and mark it once it is.` : `Was it ${rec} on ${prettyDay(exp.when)}, the date in Key dates for “${exp.what}”? ${dk?.state === 'NV' && dk.kind === 'trustee' ? 'The 30-day challenge window counts from the recording day.' : dk?.state === 'NV' && dk.kind === 'taxSale' ? 'The 2-year recovery-suit window’s earliest end is worked out from the recording day.' : dk?.state === 'NV' && dk.kind === 'hoa' ? 'The 60-day redemption period counts from the sale day, not this date (NRS 116.31166(3)); Key dates keeps it for your records.' : dk?.state === 'NV' && dk.kind === 'court' ? 'The 1-year redemption period counts from the sale day, not this date (NRS 21.210); Key dates keeps it for your records.' : dk?.kind === 'irs' ? 'The 180-day redemption period counts from the sale day, not this date (26 U.S.C. 6337(b)); Key dates keeps it for your records.' : `Key dates keeps the day it was ${rec}.`} Choose OK if so, or Cancel to enter the actual ${got ? 'date you received it' : 'recording date'} in Key dates first.`)) return; if (ticks?.length) edit((p) => { const has = p.dates.some((x) => sameDate(x, ticks[0])); const today = todayFor(dealId); const isExp = (x: PacketData['dates'][number]) => !!exp && x.what === exp.what && x.when === exp.when && !x.resolved; /* (Dates already marked handled are kept; a future date changes to today only on the row the reader just confirmed; another future one stays open.) */ const rows = p.dates.map((x) => (ticks.some((n) => sameDate(x, n)) && !(x.resolved) && !(doneOn && !!x.when && x.when !== doneOn) && !(exp && !!x.when && x.when !== exp.when) && !(todayRow && !!x.when && x.when !== on) && !(!!x.when && x.when > today && !(later && isExp(x))) ? { ...x, resolved: true, when: later && isExp(x) ? on : x.when || (exp && !later ? exp.when : on), who: x.who || who } : x)); return { ...p, dates: has ? rows : [...rows, { what: ticks[0], when: on, who, resolved: true }] }; }); setDealStage(dealId, a.stage); after(el, a.stage === 'passed'); }}>{a.label}</button>
  );
  return (
    <>
      {task.redate && (
        <button type="button" className="btn btn-secondary" onClick={(e) => { if (!press(step)) return; const el = e.currentTarget; const r = task.redate!; edit((p) => {
          /* (the reader's own SID payoff row is this payment: it becomes the sale's row, in the placeholder if there is one, keeping its date, payee and tick) */
          const k = r.moveOwn ? p.dates.findIndex((x) => !!x.own && x.what === r.moveOwn!.what && x.when === r.moveOwn!.when && (x.who ?? '') === r.moveOwn!.who) : -1;
          if (k >= 0) { const mine = p.dates[k]; const { own: _o, as: _a, asAuto: _b, notAs: _c, ...rest } = mine; /* (only a placeholder that names no payee, or this one: never another payee's row) */ const payee = (r.moveOwn!.payee || mine.who || '').trim(); const tgt = p.dates.findIndex((x) => sameDate(x, r.row) && !x.resolved && !x.when && (!sidPayee(x) || sidSamePayee({ when: '', what: '', who: x.who ?? '' }, { when: '', what: '', who: payee }) || /* (a reminder whose name is the placeholder's payee, like “SID payoff Henderson”: the whole rest of the name, so “North Las Vegas” isn't “Las Vegas”) */ (!payee && !!sidTail(mine.what) && sidSamePayee({ when: '', what: '', who: x.who ?? '' }, { when: '', what: '', who: sidTail(mine.what) })))); return tgt >= 0 ? { ...p, dates: p.dates.flatMap((x, j) => (j === k ? [] : j === tgt ? [{ ...x, what: r.as ?? x.what, when: mine.when || r.when, who: r.moveOwn!.payee || mine.who || x.who || sidTail(mine.what) || r.who || '', resolved: !!mine.resolved && !!mine.when && mine.when <= todayFor(dealId) }] : [x])) } : { ...p, dates: p.dates.map((x, j) => (j === k ? { ...rest, what: r.as ?? r.row, when: mine.when || r.when, who: r.moveOwn!.payee || rest.who, resolved: !!rest.resolved && !!mine.when && mine.when <= todayFor(dealId) } : x)) }; }
          /* (re-date only open rows when there are any, and only the payee the answer names: a payoff already marked paid keeps its date) */
          const pick = (x: PacketData['dates'][number]) => sameDate(x, r.row) && !x.resolved && !x.when && (r.onlyWho === undefined || (x.who ?? '').trim() === r.onlyWho.trim());
          const open = p.dates.some(pick);
          /* (one “Yes” answers one SID payoff: the open undated row that names no payee, else the first; other payees' rows keep their own question) */ const one = sameDate(r.row, 'SID certificate payoff') ? ((k) => (k >= 0 ? k : p.dates.findIndex(pick)))(p.dates.findIndex((x) => pick(x) && !sidPayee(x))) : -1;
          /* (X1f, CLX5-3: a row the answer settles, marked handled on the answer's day) */ const settle = (ds: PacketData['dates']) => (r.closes ? ds.map((x) => (sameDate(x, r.closes!) && !x.resolved ? { ...x, resolved: true, when: r.when } : x)) : ds);
          return ({ ...p, dates: settle(p.dates.some((x) => sameDate(x, r.row)) ? p.dates.map((x, j) => (sameDate(x, r.row) && (open ? pick(x) && (one < 0 || j === one) : r.onlyWho === undefined) ? { ...x, /* (a row the reader typed keeps their words) */ what: SID_NOTE.test(x.what) ? x.what : r.as ?? x.what, /* (an SID payoff day the reader already typed, on or before the deadline, is kept; any other row moves to the new date) */ when: sameDate(r.row, 'SID certificate payoff') && x.when && x.when <= r.when ? x.when : r.when, who: x.who || r.who || '', resolved: false } : x)) : [...p.dates, { what: r.as ?? r.row, when: r.when, who: r.who ?? '' }]) }); }); after(el); }}>{task.redate.label}</button>
      )}
      {tick && (
        <button type="button" className={/* (calows25, CL34-1: a step that says to wait first has no filled main answer) */ task.answer && !task.record2 && !task.wait ? main : 'btn btn-secondary'} onClick={(e) => { if (!press(step)) return;
          const el = e.currentTarget;
          // (calows19, T27-F2: "I have the deed" on a row dated after today: the date the reader typed is kept unless they
          //  say they have it now; then it's dated today, so the row is never marked handled on a day still to come.)
          const tday = todayFor(dealId);
          const typedAhead = tick.keepWhen ? loadPacket(`analyzed:${dealId}`).dates.find((x) => !x.own && !x.resolved && !!x.when && x.when > tday && sameDate(x, tick.row)) : undefined;
          if (typedAhead && !window.confirm(`The date in Key dates for “${typedAhead.what}” (${prettyDay(typedAhead.when)}) is after today. If you have it now, choose OK to date it today (${prettyDay(tday)}). If not, choose Cancel: your date stays, and you can mark it once you have it.`)) return;
          const nowWhen = typedAhead ? tday : '';
          edit((p) => {
            /* (a payoff ticked for a day still to come, with no open row: it's paid now, so it takes today's date) */ const ahead = tick.ahead ? p.dates.findIndex((x) => x.what === tick.ahead!.what && x.when === tick.ahead!.when && (x.who ?? '') === tick.ahead!.who && !!x.resolved && !x.own) : -1;
            if (ahead >= 0) return { ...p, dates: p.dates.map((x, j) => (j === ahead ? { ...x, when: todayFor(dealId) } : x)) };
            // (The row the reminder named, exactly; else the first open row of that kind.)
            // (The site's own row first; a reader's own row of the same name only when there's no site row.)
            const named = (x: PacketData['dates'][number]) => x.what.trim().toLowerCase() === tick.row.trim().toLowerCase() && !x.resolved;
            const own = (x: PacketData['dates'][number]) => !!x.own && !x.as;
            const mine = (x: PacketData['dates'][number]) => !!x.own && !x.as && !!x.notAs;
            // ("Done" on a reader's reminder ticks that reminder, not a site row of the same name.)
            const self = tick.asIs && tick.at !== undefined ? p.dates.findIndex((x) => named(x) && x.when === tick.at && !!x.own === !!tick.ownRow) : -1;
            // (Every open row that counts as this date — the site's, and a reader's that counts as it — a dated one first.)
            const counts = (x: PacketData['dates'][number]) => !x.resolved && !x.own && named(x);
            /* (the row the step names: the earliest dated one) */ const dated = p.dates.reduce((b, x, k) => (counts(x) && !!x.when && (b < 0 || x.when < p.dates[b].when) ? k : b), -1);
            const exact = self >= 0 ? self : tick.asIs ? p.dates.findIndex(named) : dated >= 0 ? dated : p.dates.findIndex(counts);
            const kind = exact >= 0 ? -1 : p.dates.findIndex((x) => sameDate(x, tick.row) && !x.resolved);
            const i = exact >= 0 ? exact : kind >= 0 ? kind : p.dates.findIndex((x) => named(x) && (tick.asIs || !x.own)); /* (with no site row, the step adds one rather than ticking the reader's reminder) */
            const adopt = false; // (a reader's own row is never counted as the sale's date)
            // (A twin on another past date is a different answer: left open, not ticked on its own date. A second SID
            //  payoff to a different payee is a different payment.)
            const otherPast = (x: PacketData['dates'][number]) => exact >= 0 && [...RECORDED_ROWS, DEED_AFTER_WAIT].some((r) => sameDate(tick.row, r)) && !!x.when && x.when <= todayFor(dealId) && !!p.dates[exact].when && x.when !== p.dates[exact].when;
            const otherPayee = (x: PacketData['dates'][number]) => exact >= 0 && sameDate(tick.row, 'SID certificate payoff') && p.dates.indexOf(x) !== exact; /* (each SID payoff is its own payment: only the one the step names is ticked) */
            // (A recording or deed date after today becomes today: it's recorded now. A payment deadline keeps its date: it was met. Blank twins take the same day.)
            const whenOf = (x: PacketData['dates'][number]) => tick.setWhen || (nowWhen && x.when > nowWhen ? nowWhen : '') || (/* (calows18, T26-F3: a date the reader typed stays) */ !tick.keepWhen && x.when && x.when > todayFor(dealId) && [...RECORDED_ROWS, DEED_AFTER_WAIT].some((r) => sameDate(x, r)) ? todayFor(dealId) : '') || x.when;
            // (An event with no date yet, such as the payoff, is dated today.)
            const rows = i < 0 ? (p.dates.some((x) => sameDate(x, tick.row)) ? p.dates : [...p.dates, { what: tick.row, when: tick.when ?? (tick.noDate ? '' : todayFor(dealId)), who: tick.who ?? '', resolved: true }]) : p.dates.map((x, j) => (j === i || (!tick.asIs && exact >= 0 && counts(x) && !otherPast(x) && !otherPayee(x)) || (adopt && j !== i && own(x) && !mine(x) && named(x) && !sameDate(tick.row, 'SID certificate payoff')) ? { ...x, ...(own(x) && !mine(x) && adopt ? { as: tick.row } : {}), resolved: true, when: (j !== i && (!x.when || x.when > todayFor(dealId)) ? whenOf(p.dates[i]) : whenOf(x)) || tick.when || (tick.noDate ? '' : todayFor(dealId)), who: x.who || tick.who || '' } : x));
            /* (an undated SID row the reader typed goes back to being their own reminder, words kept, instead of being removed) */ const kept = tick.drops ? rows.flatMap((x) => (sameDate(x, tick.drops!) && !x.when ? (SID_NOTE.test(x.what) ? [sidUntidy(x)] : []) : [x])) : rows;
            /* (the inspection row this press ticks carries the step's marker, as My plan's own tick does, so setting the step back unticks it; once per deal, and never on a row ticked before) */
            const marked = tick.step === 'inspect' && !p.dates.some((x) => x.step === tick.step || x.step === `~${tick.step}`) ? (i >= 0 ? i : rows.length > p.dates.length ? rows.length - 1 : -1) : -1;
            const kept2 = marked >= 0 && rows[marked]?.resolved && !p.dates[marked]?.resolved ? kept.map((x) => (x === rows[marked] ? { ...x, step: tick.step } : x)) : kept;
            const kept3 = tick.closes ? kept2.map((x) => (sameDate(x, tick.closes!) ? { ...x, resolved: true, /* (X1f, CLX5-3) */ ...(tick.closesWhen ? { when: tick.closesWhen } : {}) } : x)) : kept2;
            /* (an answer that makes other rows moot: open rows of these names are removed, and a row is renamed, its date and tick kept) */
            const kept4 = tick.dropsAll ? kept3.filter((x) => x.own || x.resolved || !tick.dropsAll!.some((r) => sameDate(x, r))) : kept3;
            /* (rows the answer makes moot, but only while blank: a date, a Who or a tick the reader gave one makes it theirs, and it stays) */
            const kept5 = tick.dropsBlank ? kept4.filter((x) => x.own || x.resolved || !!x.when || !!(x.who ?? '').trim() || !tick.dropsBlank!.some((r) => sameDate(x, r))) : kept4;
            /* (a follow-up's answer rows this answer makes moot go, ticked or not; one the reader added, or typed their own Who on, stays) */
            const kept6 = tick.dropsAnswers ? kept5.filter((x) => x.own || !tick.dropsAnswers!.some((r) => sameDate(x, r.row) && (!(x.who ?? '').trim() || (x.who ?? '').trim() === r.who))) : kept5;
            return { ...p, dates: tick.renames ? renameMerged(kept6, tick.renames.from, tick.renames.to) : kept6 };
          });
          if (tick.step) markDealStepDone(`analyzed:${dealId}`, tick.step);
          if (tick.then) setDealStage(dealId, tick.then);
          after(el, tick.then === 'passed');
        }}>{tick.label}</button>
      )}
      {/* (calows20, CL28-1: the "debt paid" pick window's two period answers side by side, 3 months then 1 year, as the
          step's text names them, with the same weight; "Someone redeemed it" follows them.) */}
      {recordBtnOf(task.record2)}
      {task.advance && advanceBtnOf(task.advance, task.answer && !task.wait ? main : 'btn btn-secondary')}
      {!task.recordLast && recordBtn}
      {task.advance2 && (
        <button type="button" className="btn btn-secondary" onClick={(e) => { if (!press(step)) return;
          const el = e.currentTarget;
          // (xs1, T35-F2: the redemption row remembers the stage the deal had, so its Undo can put it back there.)
          if (add) { const from = add.what === REDEEMED_ROW ? savedStageOf(dealId) : ''; edit((p) => ({ ...p, dates: withRow(p.dates, add).map((x) => (from && !x.own && x.what === add.what && !x.from ? { ...x, from } : x)) })); }
          setDealStage(dealId, task.advance2!.stage);
          after(el, task.advance2!.stage === 'passed');
        }}>{task.advance2.label}</button>
      )}
      {task.recordLast && recordBtn}
      {/* (X1k, CL10-2: another task's buttons, after every answer to the step's own question) */}
      {recordBtnOf(task.recordEnd && { ...task.recordEnd })}
      {task.advanceEnd && advanceBtnOf(task.advanceEnd, 'btn btn-secondary')}
      {task.postpone && (
        <button type="button" className="btn btn-secondary" onClick={(e) => { if (!press(step)) return; const el = e.currentTarget; edit((p) => { const was = p.dates.find((x) => sameDate(x, 'Sale day') && x.when); return { ...p, postponedSale: true, calendarReviewedFor: undefined, dates: [...p.dates.map((x) => (clearsOnPostpone(x) ? { ...x, when: '', resolved: undefined } : x)), ...p.dates.filter((x) => /^Sealed bid and full payment due/i.test(x.what) && x.resolved).map((x) => ({ when: x.when, what: 'Sealed bid sent (before the sale was postponed)', who: x.who || 'You', resolved: true })), ...(was ? [{ when: was.when, what: (() => { const k = p.dates.filter((x) => /^Sale postponed/.test(x.what)).length; return k === 0 ? 'Sale postponed (the original sale day)' : `Sale postponed (${k + 1}${k === 1 ? 'nd' : k === 2 ? 'rd' : 'th'} time)`; })(), who: was.who || 'Whoever runs the sale', resolved: true }] : [])] }; }); after(el); }}>{task.postpone.label}</button>
      )}
      {task.undo && (
        <button type="button" className="btn btn-secondary" onClick={(e) => { if (!press(step)) return; const el = e.currentTarget; const u = task.undo!; edit((p) => { const kept = p.dates.filter((x) => !(sameDate(x, u.removeRow) && (u.removeWho === undefined || ((!x.resolved || (!!u.aheadToo && !x.own && !!x.when && x.when > todayFor(dealId))) && (x.who ?? '').trim() === u.removeWho.trim())) && !(u.undatedOnly && x.when) && !(u.removeWhen !== undefined && x.when !== u.removeWhen))); /* (another payee's SID payoff still there: no “no affidavit” row) */ const otherSid = u.removeWho !== undefined && kept.some((x) => sameDate(x, u.removeRow)); return { ...p, dates: [...kept, ...(u.addRow && !otherSid && !kept.some((x) => sameDate(x, u.addRow!.what)) ? [{ ...u.addRow }] : [])] }; }); if (u.then) setDealStage(dealId, u.then); after(el); }}>{task.undo.label}</button>
      )}
    </>
  );
}
