import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import AnalyzePage from '../components/AnalyzePage';
import { CURRENT_KEY, loadDeals, saveDeals, type Deal } from './analyze';
import { dealPacketText, nextActionShown, EMPTY_PACKET, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { taskHeadParts, azCourtPayDay, azHolidayWords, azCourtPayRow, dealNextTask, producesParas, stageHint, stageTasks, stepParas, unpaidAfterSale } from './dealStage';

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
const kd = (r: ReturnType<typeof seed>) => (packetSections(r.d, r.p, r.now).find((x) => x.key === 'dates')?.lines ?? []).join('\n');
const CT = (sale: string, rec: string, end?: Row) => [row('Sale day', sale, true), row('Payment deadline', sale, true), row('Certificate of sale recorded', rec, true), end ?? row('Redemption period ends')];
const analyze = (r: ReturnType<typeof seed>) => { localStorage.setItem(CURRENT_KEY, JSON.stringify(r.d)); return parse(renderToStaticMarkup(createElement(AnalyzePage))).text.replace(/\u00a0/g, ' '); };

const AZC = { id: 'a', state: 'AZ' as const, kind: 'court' as const, stage: 'contract' as const };
const SALE = [row('Sale day', '2027-01-05', true)];
const home = (r: ReturnType<typeof seed>) => nextActionShown(r.d, r.p, r.now);
const list = (r: ReturnType<typeof seed>) => stageTasks(r.d, r.d.stage, r.p, r.now);
const NODEF = 'A.R.S. 12-1624 doesn’t define “working day”, so confirm the day with the sheriff’s civil office*.';
const COUNTED = 'the 5th working day after the sale (A.R.S. 12-1624)*; confirm the day with the sheriff’s civil office*';

// A.R.S. 40-360.21(27) (underground facilities, "In this article"): "“Working day” means every day excluding Saturday of each
// week, the fourth Friday in November, Sunday of each week and other legal holidays as prescribed in section 1-301."
// A.R.S. 12-1624: "within five working days after the sale" (no definition).
describe('item 1 (CC21-1, MED): “A.R.S. 12-1624 doesn’t define “working day””, never “No statute defines”', () => {
  it('the packet step, Home/My plan/My deals, the download and Analyze', () => {
    for (const day of ['2027-01-05', '2027-01-08', '2027-01-12']) {
      const r = seed(AZC, SALE, day);
      for (const t of [r.t.label, home(r), dealPacketText(r.d, r.p, r.now), analyze(r)]) {
        expect(t).not.toContain('No statute defines');
      }
      expect(r.t.label).toContain(`the 5th working day is Jan 12, 2027. ${NODEF} Enter Jan 12, 2027,`);
      expect(home(r)).toContain(NODEF);
      expect(dealPacketText(r.d, r.p, r.now)).toContain(NODEF);
      expect(analyze(r)).toContain('A.R.S. 12-1624 doesn’t define “working day”, so confirm the day with the sheriff’s civil office*; enter that day');
      // (the computed day keeps its asterisk)
      expect(r.t.label).toMatch(/^Pay for 7 Elm St by Jan 12, 2027\*/);
    }
  });
});

describe('item 2 (CC21-2, T21-1): “Enter <day> as the Payment deadline”: the reader’s own entry; the count stays asterisked', () => {
  it('the button saves no “The sheriff”', () => {
    const r = seed(AZC, SALE, '2027-01-08');
    expect(r.t.redate).toEqual({ label: 'Enter Jan 12, 2027 as the Payment deadline', row: 'Payment deadline', when: '2027-01-12', who: /* (X1w, CC22-1: who “Me”) */ 'Me' });
  });
  it('after the press, at any distance: “Pay for <name> by its payment deadline (<day>)…”, the count asterisked', () => {
    // (the row the button writes: the day, no who, open)
    const cases: [string, string, string, string][] = [
      ['2027-01-05', '2027-01-12', '2027-01-08', 'in 4 days'],
      ['2027-01-05', '2027-01-12', '2027-01-11', 'tomorrow'],
      ['2027-01-05', '2027-01-12', '2027-01-12', 'today'],
      ['2026-12-24', '2027-01-04', '2026-12-24', 'in 11 days'], // (T21-1: more than 7 days out)
      ['2026-11-25', '2026-12-03', '2026-11-25', 'in 8 days'],
    ];
    for (const [sale, due, day, when] of cases) {
      const r = seed(AZC, [row('Sale day', sale, true), row('Payment deadline', due)], day);
      const D = `${new Date(`${due}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
      const want = `Pay for 7 Elm St by its payment deadline (${D}), ${when}. That’s ${COUNTED}. Mark it paid once you have.`;
      expect(r.t.label, `${sale} ${day}`).toBe(want);
      expect(home(r)).toContain(want);
      expect(dealPacketText(r.d, r.p, r.now)).toContain(`NEXT ACTION: ${want}`);
      expect(r.t.label).not.toMatch(/as the sale requires|who: The sheriff/);
      expect(stageHint('contract', r.d)).toBe(`The payment deadline is running: 5 working days after the sale (${D}*), unless the sheriff agrees in writing to more time (A.R.S. 12-1624). Then wait for the sheriff’s certificate of sale.`);
      expect(azCourtPayRow(r.d, r.p, r.now)).toEqual({ when: due, counted: true });
      // (Key dates: the reader's row, no “(The sheriff)”)
      expect(kd(r)).toContain(`${D}: Payment deadline — open`);
      expect(kd(r)).not.toContain('The sheriff');
      // (Analyze: not a confirmed day)
      expect(analyze(r)).toContain(`by its payment deadline, ${D}, ${COUNTED}, then mark it paid in its deal packet.`);
    }
  });
  it('a later day the sheriff agreed to (typed): named, not asterisked as the count', () => {
    const r = seed(AZC, [...SALE, row('Payment deadline', '2027-01-20', false, 'The sheriff')], '2027-01-08');
    expect(r.t.label).toBe(/* (X1w, CC22-2: the count and the rule named too) */ 'Pay for 7 Elm St by its payment deadline (Jan 20, 2027), in 12 days. The 5th working day after the sale is Jan 12, 2027*; a later day applies only if the sheriff agreed to it in writing (A.R.S. 12-1624)*. Mark it paid once you have.'); // (X1x, CC23-2: asterisked)
    expect(stageHint('contract', r.d)).toBe(/* (X1w, CL22-1: the count named while it runs) */ 'The payment deadline is running: 5 working days after the sale (Jan 12, 2027*), unless the sheriff agrees in writing to more time (A.R.S. 12-1624). Then wait for the sheriff’s certificate of sale.');
    expect(analyze(r)).toContain('by its payment deadline, Jan 20, 2027, then mark it paid in its deal packet.');
    const near = seed(AZC, [...SALE, row('Payment deadline', '2027-01-14', false, 'The sheriff')], '2027-01-10');
    expect(near.t.label).toBe(/* (X1w, CC22-2) */ 'Pay for 7 Elm St by its payment deadline (Jan 14, 2027), in 4 days. The 5th working day after the sale is Jan 12, 2027*; a later day applies only if the sheriff agreed to it in writing (A.R.S. 12-1624)*. Mark it paid once you have.'); // (X1x, CC23-2: asterisked)
  });
  it('a passed dated row still asks “Did you pay…?”; other states unchanged', () => {
    const r = seed(AZC, [...SALE, row('Payment deadline', '2027-01-12')], '2027-01-13');
    expect(r.t.label).toMatch(/^Did you pay for 7 Elm St\?/);
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'contract' }, [...SALE, row('Payment deadline', '2027-01-12')], '2027-01-08');
    expect(u.t.label).toBe('In 4 days: Payment deadline for 7 Elm St.');
  });
});

// A.R.S. 1-301(B): a Sunday holiday observed the Monday after; (C): a Saturday New Year's Day, Independence Day, Veterans' Day or
// Christmas the Friday before.
describe('item 3 (CC21-3): skipped holidays named as X1u’s item 7 names them; an observed day as observed', () => {
  it('the words', () => {
    expect(azHolidayWords(['2027-01-18'])).toBe('Monday, Jan 18, 2027, is an Arizona legal holiday');
    expect(azHolidayWords(['2026-12-25', '2027-01-01'])).toBe('Friday, Dec 25, 2026, and Friday, Jan 1, 2027, are Arizona legal holidays');
    expect(azHolidayWords(['2026-07-03'])).toBe('Friday, Jul 3, 2026, is observed as Independence Day, an Arizona legal holiday (A.R.S. 1-301(C))');
    expect(azHolidayWords(['2027-12-31'])).toBe('Friday, Dec 31, 2027, is observed as New Year’s Day, an Arizona legal holiday (A.R.S. 1-301(C))');
    expect(azHolidayWords(['2022-12-26'])).toBe('Monday, Dec 26, 2022, is observed as Christmas Day, an Arizona legal holiday (A.R.S. 1-301(B))');
    expect(azHolidayWords(['2026-11-26'])).toBe('Thursday, Nov 26, 2026, is an Arizona legal holiday');
    expect(azHolidayWords([])).toBe('');
  });
  it('in the step', () => {
    const j = seed(AZC, [row('Sale day', '2026-07-02', true)], '2026-07-02');
    expect(j.t.label).toContain('the 5th working day is Jul 10, 2026. Friday, Jul 3, 2026, is observed as Independence Day, an Arizona legal holiday (A.R.S. 1-301(C)). A.R.S. 12-1624');
    const x = seed(AZC, [row('Sale day', '2026-12-24', true)], '2026-12-28');
    expect(x.t.label).toContain('(A.R.S. 1-301), the 5th working day is Jan 4, 2027. Friday, Dec 25, 2026, and Friday, Jan 1, 2027, are Arizona legal holidays. A.R.S. 12-1624');
    const m = seed(AZC, [row('Sale day', '2027-01-12', true)], '2027-01-14');
    expect(m.t.label).toContain('the 5th working day is Jan 20, 2027. Monday, Jan 18, 2027, is an Arizona legal holiday. A.R.S. 12-1624');
    for (const r of [j, x, m]) expect(r.t.label).not.toMatch(/is a legal holiday|are legal holidays\)/);
  });
});

// URCP 69C(i)(2): "If the purchaser fails to serve the accounting within 30 days after the request, the redemptioner may, within
// 60 days after the request, bring an action to compel an accounting. The period for redemption is extended to 21 days after the court’s order."
describe('item 4 (CC21-4, CL21-4): Utah’s remodeling caution is its own sentence', () => {
  it('Utah: its own sentence, in the “Once it has passed” paragraph; every fact kept', () => {
    const ut = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'owned' }, CT('2026-07-21', '2026-07-23'), '2027-01-15', 18);
    const w = list(ut).find((t) => t.key === 'redemption-wait')!;
    expect(w.produces).toContain('the period then runs until 21 days after the court’s order (69C(i)(2)). Remodeling before the redemption period ends puts that money at risk if someone redeems. Once it has passed, mark “Redemption period ends” handled in its dates');
    expect(w.produces).not.toContain('and know that remodeling');
    const u = producesParas(w.produces, 'UT');
    expect(u.length).toBe(4);
    expect(u.join(' ')).toBe(w.produces);
    expect(u[2]).toMatch(/^If you don’t serve it within 30 days after the request, .*\(69C\(i\)\(2\)\)\.$/);
    expect(u[3]).toBe('Remodeling before the redemption period ends puts that money at risk if someone redeems. Once it has passed, mark “Redemption period ends” handled in its dates');
  });
  it('Arizona and the other kinds keep “, and know that remodeling before it ends…”', () => {
    const az = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned' }, CT('2026-05-01', '2026-05-05'), '2026-10-30');
    const w = list(az).find((t) => t.key === 'redemption-wait')!;
    expect(w.produces).toContain('ask the sheriff’s civil office when that will be, and know that remodeling before it ends puts that money at risk if someone redeems. Once it has passed');
    expect(producesParas(w.produces, 'AZ').length).toBe(5);
  });
});

describe('item 5 (CL21-1): the AZ pay step in three short paragraphs, every word kept', () => {
  it('packet, and Home/My plan’s body under the heading', () => {
    for (const [sale, day] of [['2027-01-05', '2027-01-06'], ['2027-01-12', '2027-01-14'], ['2026-07-02', '2026-07-02'], ['2027-01-05', '2027-01-12']]) {
      const r = seed(AZC, [row('Sale day', sale, true)], day);
      const p = stepParas(r.t.label, 'AZ');
      expect(p.length).toBe(3);
      expect(p.join(' ')).toBe(r.t.label);
      expect(p[0]).toMatch(/^Pay for 7 Elm St by .*\(A\.R\.S\. 12-1624\)\.$/);
      expect(p[1]).toMatch(/^Counting the days after the sale on .*sheriff’s civil office\*\.$/);
      expect(p[2]).toMatch(/^Enter .*, or a later day the sheriff agreed to in writing, as the Payment deadline in Key dates\.$/);
      const rest = taskHeadParts(r.t.label, r.d.name, 'AZ', r.t.headSplit)[1];
      const q = stepParas(rest, 'AZ');
      expect(q.length).toBe(3);
      expect(q.join(' ')).toBe(rest);
      // (My deals: the step with its “You’ll have”)
      expect(stepParas(home(r), 'AZ').length).toBe(3);
    }
  });
});

describe('item 6 (CL21-2): a paid AZ sheriff’s-sale task is done in neutral words', () => {
  it('“I paid” inside the window, and after it', () => {
    for (const day of ['2027-01-06', '2027-01-11', '2027-01-12', '2027-01-14']) {
      const r = seed(AZC, [...SALE, row('Payment deadline', '', true, 'Me')], day);
      const pay = list(r).find((t) => t.key === 'ev-terms')!;
      expect(pay.done).toBe(true);
      expect(pay.label).toBe('Pay for 7 Elm St as the sale requires.');
      expect(pay.label).not.toMatch(/attorney|Did you pay/);
    }
    // (unpaid after the window: still the question)
    const late = seed(AZC, SALE, '2027-01-14');
    expect(list(late).find((t) => t.key === 'ev-terms')!.label).toMatch(/^Did you pay for 7 Elm St\?.*an attorney today/);
  });
});

describe('item 7 (CL21-3): a closed last day’s note rides only on the step that leads (and the “Wait out” step names the day)', () => {
  const ends: [Deal['state'], string, string, string, string][] = [
    ['UT', '2026-05-05', '2026-05-07', '2026-11-01', 'The redemption period runs until Nov 1, 2026, a Sunday, or the next business day, Nov 2, 2026, if Utah Code 68-3-7(2) applies*.'],
    ['AZ', '2026-05-01', '2026-05-04', '2026-11-01', 'The owner’s redemption period runs until Nov 1, 2026, a Sunday (a holiday under Arizona law), or the next business day, Nov 2, 2026, if A.R.S. 1-303 applies*.'],
  ];
  it('AZ and UT', () => {
    for (const [st, sale, cert, day, note] of ends) {
      const r = seed({ id: 'c', state: st, kind: 'court', stage: 'closed' }, CT(sale, cert), day, 18);
      expect(r.t.label).toBe(`Your first week with 7 Elm St. ${note}`);
      expect(home(r)).toContain(note);
      const L = list(r);
      expect(L.filter((t) => t.label.includes(note)).length).toBe(1);
      expect(L.find((t) => t.label.startsWith('No bid is saved'))!.label).toBe('No bid is saved for 7 Elm St yet: enter your winning bid in Analyze');
      expect(L.find((t) => t.label.startsWith('Check redemption'))!.label).toBe('Check redemption, possession and title for 7 Elm St before you remodel');
      expect(L.find((t) => t.key === 'redemption-wait')!.label).toContain('Nov 1, 2026, a Sunday');
      // (every task that leads the wait keeps the button)
      expect(r.t.advance2?.label).toBe('Someone redeemed it: collect the payoff');
    }
  });
  it('with the first week done, the next task that leads carries it', () => {
    const [st, sale, cert, day, note] = ends[0];
    const r = seed({ id: 'c', state: st, kind: 'court', stage: 'closed', done: ['first-week'] }, CT(sale, cert), day, 18);
    const L = list(r).filter((t) => !t.done);
    expect(L[0].label.endsWith(note)).toBe(L[0].key !== 'redemption-wait');
    expect(L.filter((t) => t.label.includes(note)).length).toBeLessThanOrEqual(1);
  });
});

describe('item 8 (CL21-5): Analyze names the sale day', () => {
  it('in the window, and on the day itself', () => {
    expect(analyze(seed(AZC, SALE, '2027-01-06'))).toContain('(A.R.S. 12-1624): pay by Jan 12, 2027*, the 5th working day after the Jan 5, 2027 sale. A.R.S. 12-1624 doesn’t define');
    expect(analyze(seed(AZC, SALE, '2027-01-12'))).toContain('(A.R.S. 12-1624): pay by Jan 12, 2027* (today), the 5th working day after the Jan 5, 2027 sale. A.R.S. 12-1624 doesn’t define');
    expect(analyze(seed(AZC, SALE, '2027-01-12'))).not.toContain('after it.');
  });
});

describe('item 9 (CL21-6): after the day, the late step names it', () => {
  it('Sale day in, no dated Payment deadline', () => {
    for (const day of ['2027-01-13', '2027-01-20']) {
      const r = seed(AZC, SALE, day);
      const want = /* (X1w, CL22-3: 12-1624 once) */ 'Did you pay for 7 Elm St? The payment was due by Jan 12, 2027*, the 5th working day after the sale: an Arizona sheriff’s sale is paid in full, with the statutory fees, by then, unless the sheriff agrees in writing to more time (A.R.S. 12-1624). If you haven’t paid, contact the sheriff’s civil office and an attorney today. If the sheriff agreed in writing to a later deadline, enter it as the Payment deadline in Key dates.';
      expect(r.t.label).toBe(want);
      expect(home(r)).toContain(want);
      expect(dealPacketText(r.d, r.p, r.now)).toContain(`NEXT ACTION: ${want}`);
      expect(analyze(r)).toContain(/* (X1w, CL22-3) */ 'You won it, and nothing is marked paid. The payment was due by Jan 12, 2027*, the 5th working day after the sale: an Arizona sheriff’s sale');
      expect(unpaidAfterSale(r.d, r.now)).toBe('state');
    }
    // (the MLK Day sale: its own day)
    expect(seed(AZC, [row('Sale day', '2027-01-12', true)], '2027-01-21').t.label).toContain('The payment was due by Jan 20, 2027*, the 5th working day after the sale');
    expect(azCourtPayDay('2027-01-12')).toBe('2027-01-20');
  });
});
