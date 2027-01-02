import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import AnalyzePage from '../components/AnalyzePage';
import { CURRENT_KEY, loadDeals, saveDeals, type Deal } from './analyze';
import { calendarRows, dateRowComplete, dealPacketText, nextActionShown, overdueIntro, EMPTY_PACKET, loadPacket, savePacket, type PacketData } from './dealPacket';
import { taskHeadParts, azCourtPayDay, dealNextTask, forCalendar, stageHint, stageTasks, stepParas } from './dealStage';

vi.mock('./pressGuard', () => ({ pressGuard: () => () => true }));
vi.mock('../data/live', () => ({ useLiveFeed: () => ({ result: null }), useProperties: () => ({ properties: [], loading: false }) }));

class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  get length() { return this.m.size; }
}
type Row = PacketData['dates'][number];
const row = (what: string, when = '', resolved = false, who = ''): Row => ({ what, when, who, ...(resolved ? { resolved: true } : {}) });
const COUNTY: Record<string, string> = { NV: 'Clark', CA: 'Los Angeles', AZ: 'Maricopa', UT: 'Salt Lake', TX: 'Harris' };
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string, hour = 19) => {
  const clock = `${day}T${String(hour).padStart(2, '0')}:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {}, location: { hash: '', pathname: '/', search: '' } };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  const now = new Date(clock); const dd = loadDeals().find((x) => x.id === d.id)!; const p = loadPacket(`analyzed:${d.id}`);
  return { d: dd, p, now, t: dealNextTask(dd, p, now) };
};
type R = ReturnType<typeof seed>;
const analyze = (r: R) => { localStorage.setItem(CURRENT_KEY, JSON.stringify(r.d)); return parse(renderToStaticMarkup(createElement(AnalyzePage))).text.replace(/\u00a0/g, ' '); };
const home = (r: R) => nextActionShown(r.d, r.p, r.now);
const list = (r: R) => stageTasks(r.d, r.d.stage, r.p, r.now);
const dl = (r: R) => dealPacketText(r.d, r.p, r.now);
/** The stage list's pay task as My plan's “See all tasks” shows it while Your next action leads (PlanNext: listLabel, else label). */
// (X1x, CL23-3: PlanNext shows an open task's listLabel even while it leads.)
const listed = (r: R) => ((t) => (t && !t.done && t.listLabel ? t.listLabel : t?.label))(list(r).find((t) => t.key === 'ev-terms'));
const btns = (r: R) => [r.t.tick?.label, r.t.advance?.label, r.t.advance2?.label, r.t.redate?.label].filter(Boolean);
/** Every surface that shows Your next action: the packet step, Home/My plan/My deals, the stage list, the download. */
const everywhere = (r: R, want: string, listWant = want) => {
  expect(r.t.label).toBe(want);
  expect(home(r)).toContain(want);
  /* (X1x, CL23-3: the list's words are short for an Arizona sheriff's sale) */ expect(listed(r)).toBe(listWant);
  expect(dl(r)).toContain(`NEXT ACTION: ${want}`);
};

const AZC = { id: 'a', state: 'AZ' as const, kind: 'court' as const, stage: 'contract' as const };
const SALE = [row('Sale day', '2027-01-05', true)];
const PAY = (when: string, who = '') => row('Payment deadline', when, false, who);
const COUNTED = 'the 5th working day after the sale (A.R.S. 12-1624)*; confirm the day with the sheriff’s civil office*';
const LATER_IS = 'The 5th working day after the sale is Jan 12, 2027*; a later day applies only if the sheriff agreed to it in writing (A.R.S. 12-1624)*.'; // (X1x, CC23-2: asterisked)
const LATER_WAS = 'The 5th working day after the sale was Jan 12, 2027*; a later day applies only if the sheriff agreed to it in writing (A.R.S. 12-1624)*.'; // (X1x, CC23-2)
const NO_AGREE = 'If the sheriff didn’t agree to it in writing, contact the sheriff’s civil office and an attorney today.'; // (X1x, CC23-3)
const LIST_ROW = (row: string, c = 'is Jan 12, 2027') => `Pay for 7 Elm St by its payment deadline (${row}). The 5th working day after the sale ${c}*.`; // (X1x, CL23-3)
const LIST_ASK = (c = 'was Jan 12, 2027') => `Did you pay for 7 Elm St? The 5th working day after the sale ${c}*.`; // (X1x, CL23-3)
const EARLIER = 'The 5th working day after the sale is Jan 12, 2027*; confirm the day with the sheriff’s civil office*.';
const LATE = (due: string) => `Did you pay for 7 Elm St? The payment was due by ${due}*, the 5th working day after the sale: an Arizona sheriff’s sale is paid in full, with the statutory fees, by then, unless the sheriff agrees in writing to more time (A.R.S. 12-1624). If you haven’t paid, contact the sheriff’s civil office and an attorney today. If the sheriff agreed in writing to a later deadline, enter it as the Payment deadline in Key dates.`;
const RUNNING = 'The payment deadline is running: 5 working days after the sale (Jan 12, 2027*), unless the sheriff agrees in writing to more time (A.R.S. 12-1624). Then wait for the sheriff’s certificate of sale.';

// A.R.S. 12-1624: "If the purchaser at the sale under execution does not pay the full bid price and statutory fees within five
// working days after the sale, the officer shall immediately offer the property to the second highest bidder … The five day
// deadline set forth herein may be extended if agreed upon in writing by the officer conducting the sale."
// A.R.S. 1-243(A): the first day excluded, the last included, unless a holiday; 1-301: the holidays (Sunday among them).
describe('item 1 (CC22-1): “Enter <day> as the Payment deadline” saves a complete row', () => {
  it('who “Me”, as “I paid” writes; Key dates doesn’t ask to finish it; the count stays asterisked', () => {
    for (const day of ['2027-01-05', '2027-01-08', '2027-01-12']) {
      const r = seed(AZC, SALE, day);
      expect(r.t.redate).toEqual({ label: 'Enter Jan 12, 2027 as the Payment deadline', row: 'Payment deadline', when: '2027-01-12', who: 'Me' });
      const pressed = seed(AZC, [...SALE, PAY(r.t.redate!.when, r.t.redate!.who)], day);
      const pay = pressed.p.dates.find((x) => x.what === 'Payment deadline')!;
      expect(dateRowComplete(pay)).toBe(true);
      expect(calendarRows(forCalendar(pressed.d, pressed.p, 'contract'), 'contract').filter((x) => !dateRowComplete(x)).map((x) => x.what)).not.toContain('Payment deadline');
      expect(pressed.t.label).toContain(`(Jan 12, 2027), ${day === '2027-01-12' ? 'today' : day === '2027-01-05' ? 'in 7 days' : 'in 4 days'}. That’s ${COUNTED}.`);
      expect(stageHint('contract', pressed.d)).toBe(RUNNING);
      expect(analyze(pressed)).toContain(`by its payment deadline, Jan 12, 2027, ${COUNTED}, then mark it paid in its deal packet.`);
    }
  });
});

describe('item 2 (CC22-2, CL22-1, T22-1): a row later than the count names the count and the rule', () => {
  it('before the count passes: “is”; the stage line names the count', () => {
    const r = seed(AZC, [...SALE, PAY('2027-01-15')], '2027-01-06');
    everywhere(r, `Pay for 7 Elm St by its payment deadline (Jan 15, 2027), in 9 days. ${LATER_IS} Mark it paid once you have.`, LIST_ROW('Jan 15, 2027'));
    expect(stageHint('contract', r.d)).toBe(RUNNING);
    expect(analyze(r)).toContain(`by its payment deadline, Jan 15, 2027, then mark it paid in its deal packet. ${LATER_IS}`);
  });
  it('after the count passes, the row still open: “was”; the stage line says the row holds only with the sheriff’s written agreement', () => {
    const r = seed(AZC, [...SALE, PAY('2027-01-20')], '2027-01-14');
    everywhere(r, `Pay for 7 Elm St by its payment deadline (Jan 20, 2027), in 6 days. ${LATER_WAS} ${NO_AGREE} Mark it paid once you have.`, LIST_ROW('Jan 20, 2027', 'was Jan 12, 2027'));
    expect(stageHint('contract', r.d)).toBe('The 5th working day after the sale was Jan 12, 2027*; your later Payment deadline (Jan 20, 2027) holds only if the sheriff agreed to it in writing (A.R.S. 12-1624)*. Then wait for the sheriff’s certificate of sale.');
    /* (X1x, CC23-3: Analyze shows the packet note) */ expect(analyze(r)).toContain(`You won the bid, and your Payment deadline is Jan 20, 2027. ${LATER_WAS} ${NO_AGREE}`);
  });
  it('T22-1: a button row left on the old count after the Sale day was corrected earlier: the CURRENT Sale day’s count', () => {
    // Sale first entered as Jan 15 (count Jan 25, MLK Day Jan 18 skipped), then corrected to Jan 14 (count Jan 22).
    expect(azCourtPayDay('2027-01-15')).toBe('2027-01-25');
    expect(azCourtPayDay('2027-01-14')).toBe('2027-01-22');
    const r = seed(AZC, [row('Sale day', '2027-01-14', true), PAY('2027-01-25', 'Me')], '2027-01-23');
    everywhere(r, `Pay for 7 Elm St by its payment deadline (Jan 25, 2027), in 2 days. The 5th working day after the sale was Jan 22, 2027*; a later day applies only if the sheriff agreed to it in writing (A.R.S. 12-1624)*. ${NO_AGREE} Mark it paid once you have.`, LIST_ROW('Jan 25, 2027', 'was Jan 22, 2027'));
    const before = seed(AZC, [row('Sale day', '2027-01-14', true), PAY('2027-01-25', 'Me')], '2027-01-20');
    expect(before.t.label).toContain('The 5th working day after the sale is Jan 22, 2027*; a later day applies only if');
  });
  it('a later row once passed keeps its own day (the sheriff’s written later day) (X1x, CC23-3: and names the count*)', () => {
    const r = seed(AZC, [...SALE, PAY('2027-01-15')], '2027-01-16');
    expect(r.t.label).toBe('Did you pay for 7 Elm St? Your Payment deadline was Jan 15, 2027; the 5th working day after the sale was Jan 12, 2027*. If you haven’t paid, contact the sheriff’s civil office and an attorney today.');
    expect(stageHint('contract', r.d)).toBe('The payment deadline has passed.');
  });
});

describe('item 3 (CC22-3, CL22-1): a row earlier than the count', () => {
  it('before it passes: both days named', () => {
    const r = seed(AZC, [...SALE, PAY('2027-01-09')], '2027-01-06');
    everywhere(r, `Pay for 7 Elm St by its payment deadline (Jan 9, 2027), in 3 days. ${EARLIER} Mark it paid once you have.`, LIST_ROW('Jan 9, 2027'));
    expect(stageHint('contract', r.d)).toBe(RUNNING);
    expect(analyze(r)).toContain(`by its payment deadline, Jan 9, 2027, then mark it paid in its deal packet. ${EARLIER}`);
  });
  it('passed, the count not: the last day may be the count*; “mark it passed” kept, not the only route', () => {
    for (const [day, when] of [['2027-01-10', ''], ['2027-01-11', ', tomorrow'], ['2027-01-12', ', today']]) {
      const r = seed(AZC, [...SALE, PAY('2027-01-09')], day);
      const want = `Did you pay for 7 Elm St? Your Payment deadline was Jan 9, 2027, but the 5th working day after the sale is Jan 12, 2027*${when}, so the last day to pay may be then* (A.R.S. 12-1624). If you haven’t paid, ask the sheriff’s civil office today whether you can still pay by then, and pay if you can. If the sheriff says the time has passed, contact an attorney before you mark it passed.`;
      everywhere(r, want, LIST_ASK('is Jan 12, 2027')); // (X1x, CC23-1: “may be then*”)
      expect(btns(r)).toEqual(['I paid: mark it handled', 'I didn’t pay in time: mark it passed']);
      expect(stageHint('contract', r.d)).toBe('Your Payment deadline (Jan 9, 2027) has passed, but the 5th working day after the sale is Jan 12, 2027*: see Your next action.');
      const od = 'You won the bid, and your Payment deadline (Jan 9, 2027) has passed, but the 5th working day after the sale is Jan 12, 2027*: mark it handled in Key dates if you paid, or ask the sheriff’s civil office today whether you can still pay.';
      expect(overdueIntro(r.d)).toBe(od);
      expect(dl(r)).toContain(`NOW: ${od}`);
      expect(analyze(r)).toContain(od.replace('mark it handled in Key dates', 'mark it handled in its deal packet’s Key dates'));
      expect(stepParas(r.t.label, 'AZ')).toHaveLength(3);
    }
  });
  it('both passed: the count governs, as the no-row late step', () => {
    const r = seed(AZC, [...SALE, PAY('2027-01-09')], '2027-01-13');
    everywhere(r, LATE('Jan 12, 2027'), LIST_ASK());
  });
});

describe('item 4 (CL22-2, T22-2): a passed row equal to the count reads as the no-row late step', () => {
  it('the asterisk, the rule and the sheriff’s later day kept; Analyze, the download and the packet note too', () => {
    const none = seed(AZC, SALE, '2027-01-13');
    const btn = seed(AZC, [...SALE, PAY('2027-01-12', 'Me')], '2027-01-13');
    everywhere(none, LATE('Jan 12, 2027'), LIST_ASK());
    everywhere(btn, LATE('Jan 12, 2027'), LIST_ASK());
    expect(btns(btn)).toEqual(['I paid: mark it handled', 'I didn’t pay in time: mark it passed']);
    const od = 'You won the bid, and the payment deadline (Jan 12, 2027*, the 5th working day after the sale, unless the sheriff agreed in writing to more time, A.R.S. 12-1624) has passed: mark it handled in Key dates if you paid, or contact the sheriff’s civil office and an attorney now.';
    expect(overdueIntro(btn.d)).toBe(od);
    expect(dl(btn)).toContain(`NOW: ${od}`);
    expect(analyze(btn)).toContain(od.replace('mark it handled in Key dates', 'mark it handled in its deal packet’s Key dates'));
  });
  it('the Thanksgiving sale: Dec 1, 2026*, asterisked the day after', () => {
    expect(azCourtPayDay('2026-11-23')).toBe('2026-12-01');
    const r = seed(AZC, [row('Sale day', '2026-11-23', true), PAY('2026-12-01', 'Me')], '2026-12-02');
    everywhere(r, LATE('Dec 1, 2026'), LIST_ASK('was Dec 1, 2026'));
  });
});

describe('item 5 (CL22-3): the late step cites 12-1624 once, in short paragraphs; Analyze too', () => {
  it('3 paragraphs on the packet, and under the heading (Home, My plan, Learn)', () => {
    for (const r of [seed(AZC, SALE, '2027-01-13'), seed(AZC, [...SALE, PAY('2027-01-12', 'Me')], '2027-01-15')]) {
      expect(r.t.label.match(/A\.R\.S\. 12-1624/g)).toHaveLength(1);
      const paras = stepParas(r.t.label, 'AZ');
      expect(paras).toEqual([
        'Did you pay for 7 Elm St? The payment was due by Jan 12, 2027*, the 5th working day after the sale: an Arizona sheriff’s sale is paid in full, with the statutory fees, by then, unless the sheriff agrees in writing to more time (A.R.S. 12-1624).',
        'If you haven’t paid, contact the sheriff’s civil office and an attorney today.',
        'If the sheriff agreed in writing to a later deadline, enter it as the Payment deadline in Key dates.',
      ]);
      expect(paras.join(' ')).toBe(r.t.label);
      const [, rest] = taskHeadParts(r.t.label, r.d.name, r.d.state, r.t.headSplit);
      expect(stepParas(rest, 'AZ').length).toBe(3);
      expect(Math.max(...paras.map((x) => x.split(/\s+/).length))).toBeLessThanOrEqual(50);
    }
  });
  it('Analyze: the day and the rule once', () => {
    const t = analyze(seed(AZC, SALE, '2027-01-13'));
    const line = t.slice(t.indexOf('You won it, and nothing is marked paid.'), t.indexOf('These numbers are a check') + 30);
    expect(line).toContain('You won it, and nothing is marked paid. The payment was due by Jan 12, 2027*, the 5th working day after the sale: an Arizona sheriff’s sale is paid in full, with the statutory fees, by then, unless the sheriff agrees in writing to more time (A.R.S. 12-1624). If you haven’t paid, contact the sheriff’s civil office and an attorney today, and answer the payment question in its deal packet.');
    expect(line.match(/A\.R\.S\. 12-1624/g)).toHaveLength(1);
  });
  it('other steps keep their paragraphs: the in-window pay step 3, a later row’s late step 1, Utah unchanged', () => {
    expect(stepParas(seed(AZC, SALE, '2027-01-08').t.label, 'AZ')).toHaveLength(3);
    /* (X1x, CC23-3: it now names the count, in 2 paragraphs) */ expect(stepParas(seed(AZC, [...SALE, PAY('2027-01-15')], '2027-01-16').t.label, 'AZ')).toHaveLength(2);
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'contract' }, [...SALE, PAY('2027-01-09')], '2027-01-14');
    expect(u.t.label).toBe('Did you pay for 7 Elm St? Payment was due Jan 9, 2027. If you haven’t paid, contact the sheriff’s civil office and an attorney today; a bidder who refuses to pay is liable for the difference between the bid and the final sale price (URCP 69B(f)).');
  });
});

describe('item 6c (T22-3): the stage list’s pay task for a passed Payment deadline asks as Your next action does', () => {
  it('every state', () => {
    const cases: [Deal['state'], Deal['kind']][] = [['NV', 'trustee'], ['NV', 'hoa'], ['NV', 'court'], ['CA', 'trustee'], ['CA', 'taxSale'], ['UT', 'trustee'], ['UT', 'court'], ['TX', 'trustee'], ['TX', 'taxSale'], ['AZ', 'trustee'], ['AZ', 'irs']];
    for (const [state, kind] of cases) {
      const r = seed({ id: 's', state, kind, stage: 'contract' }, [...SALE, PAY('2027-01-09')], '2027-01-14');
      expect(listed(r), `${state} ${kind}`).toBe('Did you pay for 7 Elm St? Payment was due Jan 9, 2027.');
      expect(r.t.key, `${state} ${kind}`).toBe('date');
      expect(r.t.label, `${state} ${kind}`).toMatch(/Jan 9, 2027/);
    }
    // (the Arizona sheriff's sale's own late step, later row)
    /* (X1x, CL23-3) */ expect(listed(seed(AZC, [...SALE, PAY('2027-01-15')], '2027-01-16'))).toBe(LIST_ASK());
  });
  it('the pay task’s own words are unchanged (they show when it leads); a future row and the done task after “I paid” too', () => {
    const r0 = seed({ id: 's', state: 'CA', kind: 'trustee', stage: 'contract' }, [...SALE, PAY('2027-01-09')], '2027-01-14');
    expect(list(r0).find((t) => t.key === 'ev-terms')?.label).toBe('Pay for 7 Elm St as the sale requires.');
    const r = seed({ id: 's', state: 'CA', kind: 'trustee', stage: 'contract' }, [...SALE, PAY('2027-01-20')], '2027-01-14');
    expect(list(r).find((t) => t.key === 'ev-terms')?.label).toBe('Pay for 7 Elm St as the sale requires.');
    const paid = seed(AZC, [...SALE, row('Payment deadline', '', true, 'Me')], '2027-01-14');
    const done = list(paid).find((t) => t.key === 'ev-terms')!;
    expect(done.label).toBe('Pay for 7 Elm St as the sale requires.');
    expect(done.done).toBe(true);
  });
});
