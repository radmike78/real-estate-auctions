import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import { BeforeYouCommit } from '../components/CalculatorPage';
import AnalyzePage from '../components/AnalyzePage';
import { CURRENT_KEY, loadDeals, saveDeals, type Deal } from './analyze';
import { dealPacketText, nextActionShown, EMPTY_PACKET, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { taskHeadParts, azCourtPayDay, azutSkipped, certEndNote, dealNextTask, producesParas, stageHint, stageTasks, stepParas, unpaidAfterSale } from './dealStage';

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
const html = (state: Deal['state'], saleKind: string, plan: string, id = 's') => parse(renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state, saleKind, dealId: id })).replace(/&nbsp;|\u00a0/g, ' '));
const analyze = (r: ReturnType<typeof seed>) => { localStorage.setItem(CURRENT_KEY, JSON.stringify(r.d)); return parse(renderToStaticMarkup(createElement(AnalyzePage))).text.replace(/\u00a0/g, ' '); };

// A.R.S. 12-1624: "within five working days after the sale"; 1-243(A): the first day excluded; 1-301: Sundays and the listed holidays.
describe('item 1 (CL20-1, T20-1): an Arizona sheriff’s sale won, no Payment deadline row: the 5th working day', () => {
  it('counts 5 working days, skipping Saturdays, Sundays and Arizona holidays', () => {
    expect(azCourtPayDay('2027-01-05')).toBe('2027-01-12'); // Tue → Tue
    expect(azCourtPayDay('2027-03-01')).toBe('2027-03-08'); // Mon → Mon
    expect(azCourtPayDay('2027-01-12')).toBe('2027-01-20'); // MLK Day, Jan 18, skipped
    expect(azCourtPayDay('2026-12-24')).toBe('2027-01-04'); // Christmas and New Year's Day skipped
    expect(azCourtPayDay('2026-11-25')).toBe('2026-12-03'); // Thanksgiving skipped (the Friday after isn't a 1-301 holiday)
    expect(azCourtPayDay('2027-02-11')).toBe('2027-02-19'); // Presidents' Day, Feb 15, skipped
    expect(azCourtPayDay('')).toBe('');
  });
  const sale = [row('Sale day', '2027-01-05', true)];
  const lead = 'Pay for 7 Elm St by Jan 12, 2027*. An Arizona sheriff’s sale is paid in full, with the statutory fees, within 5 working days after the sale, unless the sheriff agrees in writing to more time (A.R.S. 12-1624). Counting the days after the sale on Jan 5, 2027, and skipping Saturdays, Sundays and Arizona legal holidays (A.R.S. 1-301), the 5th working day is Jan 12, 2027. ' + /* (X1v, CC21-1) */ 'A.R.S. 12-1624 doesn’t define “working day”, so confirm the day with the sheriff’s civil office*. Enter Jan 12, 2027, or a later day the sheriff agreed to in writing, as the Payment deadline in Key dates.';
  it('from the sale day through Jan 12: pay by that day, offered as the Payment deadline; no “today”, attorney or “didn’t pay in time”', () => {
    for (const day of ['2027-01-05', '2027-01-06', '2027-01-08', '2027-01-11']) {
      const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract' }, sale, day);
      expect(r.t.label).toBe(lead);
      expect(r.t.label).not.toMatch(/today|attorney|Did you pay/);
      expect(r.t.advance2).toBeUndefined();
      expect(r.t.redate).toEqual({ label: 'Enter Jan 12, 2027 as the Payment deadline', row: 'Payment deadline', when: '2027-01-12', who: /* (X1v, CC21-2: the reader's own entry) */ '' });
      expect(r.t.tick?.label).toBe('I paid: mark it handled');
      // (counted down only on the day before and the day itself; until then “You’ll have”, as on the sale day)
      expect(r.t.days).toBe(day === '2027-01-11' ? 1 : undefined);
      expect(nextActionShown(r.d, r.p, r.now).endsWith(' You’ll have the receipt, and the certificate of sale you’re owed, in its evidence log.')).toBe(day !== '2027-01-11');
      expect(unpaidAfterSale(r.d, r.now)).toBe('');
      expect(stageHint('contract', r.d)).toBe('The payment deadline is running: 5 working days after the sale (Jan 12, 2027*), unless the sheriff agrees in writing to more time (A.R.S. 12-1624). Then wait for the sheriff’s certificate of sale.');
      expect(kd(r)).toContain('Next: the payment, by Jan 12, 2027* (see Your next action).');
      const dl = dealPacketText(r.d, r.p, r.now);
      expect(dl).toContain(`NEXT ACTION: ${lead}`);
      expect(dl).toContain('Next: the payment, by Jan 12, 2027* (see NEXT ACTION above).');
    }
  });
  it('on Jan 12 itself: “by Jan 12, 2027*, today”', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract' }, sale, '2027-01-12');
    expect(r.t.label).toMatch(/^Pay for 7 Elm St by Jan 12, 2027\*, today\. An Arizona sheriff’s sale/);
    expect(r.t.advance2).toBeUndefined();
    expect(r.t.days).toBe(0);
  });
  it('after Jan 12: the late wording and “I didn’t pay in time”, as before', () => {
    for (const day of ['2027-01-13', '2027-01-20']) {
      const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract' }, sale, day);
      expect(r.t.label).toBe(/* (X1v, CL21-6: the day that passed is named) */ 'Did you pay for 7 Elm St? The payment was due by Jan 12, 2027*, the 5th working day after the sale (A.R.S. 12-1624). An Arizona sheriff’s sale is paid in full, with the statutory fees, within 5 working days after the sale, unless the sheriff agrees in writing to more time (A.R.S. 12-1624). If you haven’t paid, contact the sheriff’s civil office and an attorney today. If the sheriff agreed in writing to a later deadline, enter it as the Payment deadline in Key dates.');
      expect(r.t.advance2?.label).toBe('I didn’t pay in time: mark it passed');
      expect(r.t.redate).toBeUndefined();
      expect(unpaidAfterSale(r.d, r.now)).toBe('state');
      expect(stageHint('contract', r.d)).toBe('Nothing is marked paid yet: see Your next action about the payment.');
      expect(kd(r)).toContain('Next: the payment, until you mark it paid (see Your next action).');
    }
  });
  it('a holiday in the window is named (Jan 12 sale: MLK Day)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-12', true)], '2027-01-14');
    expect(r.t.label).toContain(/* (X1v, CC21-3: the day named as X1u's item 7 names one, in its own sentence) */ '(A.R.S. 1-301), the 5th working day is Jan 20, 2027. Monday, Jan 18, 2027, is an Arizona legal holiday.');
    expect(r.t.label).toMatch(/^Pay for 7 Elm St by Jan 20, 2027\*\./);
  });
  it('a blank Payment deadline row counts as none; a dated one keeps its own step', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract' }, [...sale, row('Payment deadline')], '2027-01-06');
    expect(r.t.label).toBe(lead);
    const t = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract' }, [...sale, row('Payment deadline', '2027-01-12', false, 'The sheriff')], '2027-01-06');
    expect(t.t.label).toBe(/* (X1v, T21-1: a dated row's pay step names its day; this one is the site's count, so it stays asterisked) */ 'Pay for 7 Elm St by its payment deadline (Jan 12, 2027), in 6 days. That’s the 5th working day after the sale (A.R.S. 12-1624)*; confirm the day with the sheriff’s civil office*. Mark it paid once you have.');
  });
  it('Analyze says the same day', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract' }, sale, '2027-01-06');
    const t = analyze(r);
    expect(t).toContain('You won it. An Arizona sheriff’s sale is paid in full, with the statutory fees, within 5 working days after the sale, unless the sheriff agrees in writing to more time (A.R.S. 12-1624): pay by Jan 12, 2027*, ' + /* (X1v, CL21-5, CC21-1) */ 'the 5th working day after the Jan 5, 2027 sale. A.R.S. 12-1624 doesn’t define “working day”, so confirm the day with the sheriff’s civil office*; enter that day, or a later day the sheriff agreed to in writing, as the Payment deadline in its deal packet’s Key dates, and mark it paid there.');
    expect(t).not.toContain('an attorney today');
    const late = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract' }, sale, '2027-01-13');
    expect(analyze(late)).toContain(/* (X1v, CL21-6) */ 'You won it, and nothing is marked paid. The payment was due by Jan 12, 2027*, the 5th working day after the sale (A.R.S. 12-1624). An Arizona sheriff’s sale is paid in full, with the statutory fees, within 5 working days after the sale, unless the sheriff agrees in writing to more time (A.R.S. 12-1624): if you haven’t paid, contact the sheriff’s civil office and an attorney today');
  });
  it('other states and kinds: unchanged', () => {
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-05', true)], '2027-01-06');
    expect(u.t.label).toMatch(/^Did you pay for 7 Elm St\? The seller sets the payment deadline, usually in the sale notice\*/);
    const h = seed({ id: 'h', state: 'AZ', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true)], '2027-01-07');
    expect(h.t.label).toMatch(/^Did you pay for 7 Elm St\? Arizona trustee sales are paid by 5:00 p\.m\./);
  });
});

describe('item 2 (CC20-1): unpaid-win record boxes: “the buy-back price”, and “If you paid” once', () => {
  const box = (deal: Partial<Deal> & { state: Deal['state']; kind: Deal['kind'] }, dates: Row[] = [row('Sale day', '2026-11-01', true)]) => { seed({ id: 's', stage: 'passed', passedOn: '2027-01-15', ...deal }, dates, '2027-01-20'); return html(deal.state, deal.kind, 'rent').text; };
  const won = { passedFrom: 'won' as const };
  it('NV court, NV HOA and IRS', () => {
    const nv = box({ state: 'NV', kind: 'court', ...won });
    expect(nv).toContain('had 1 year after the sheriff’s sale. If you paid, you got a certificate of sale first, and the buy-back price was your price plus 1% a month, plus taxes, assessments and earlier liens you paid (NRS 21.200, 21.210).');
    expect(nv.match(/If you paid,/g)?.length).toBe(1);
    expect(box({ state: 'NV', kind: 'hoa', ...won })).toContain('had 60 days after the HOA sale. If you paid, you got a certificate of sale first, and the buy-back price was your price plus 1% a month, plus the taxes, assessments, payments on liens from before the sale and needed upkeep you paid (NRS 116.31166(3)). If the sale wiped out');
    expect(box({ state: 'AZ', kind: 'irs', ...won })).toContain('had 180 days after the IRS sale. If you paid, you got a certificate of sale first, and the buy-back price was your price plus 20% a year, compounded daily (26 U.S.C. 6337(b), 6622).');
  });
  it('AZ and UT court, TX tax', () => {
    const az = box({ state: 'AZ', kind: 'court', ...won });
    expect(az).toContain('in a 5-day turn each. If you paid, you got a certificate of sale first, and the buy-back price was your price plus 8%, plus the taxes and assessments you paid, with interest (A.R.S. 12-1282, 12-1285), and rents you collected meanwhile were yours, credited against that price;');
    expect(az).toContain('(12-1288). The sheriff’s deed could come only after every period (12-1286).');
    expect(az.match(/If you paid,/g)?.length).toBe(1);
    const ut = box({ state: 'UT', kind: 'court', ...won });
    expect(ut).toContain('had 180 days after the sheriff’s sale. If you paid, you got a certificate of sale first, and the buy-back price was your price plus 6%, plus the taxes, assessments, insurance, upkeep and repairs you paid, plus 6%, but only those you recorded notice of with the county recorder (URCP 69C(d), (e)), and rents you collected');
    expect(ut).toContain('until 21 days after the order in any suit for one (69C(i)(2)).');
    expect(ut.match(/If you paid,/g)?.length).toBe(1);
    const tx = box({ state: 'TX', kind: 'taxSale', ...won });
    expect(tx).toContain('counted from the day the purchaser’s deed was recorded. If you paid, you got the deed first, and the buy-back price was your price plus the recording fee and the taxes and costs you paid, plus 25% in the first year or 50% in the second (at most 25% on the 180-day kind) (Tax Code 34.21).');
    expect(tx.match(/If you paid,/g)?.length).toBe(1);
  });
  it('NV tax SID bullet', () => {
    expect(box({ state: 'NV', kind: 'taxSale', ...won })).toContain('certificate of sale, then, if you paid the price, you also had to pay the city, town or county what was owed within 20 days after the sale, or the sale was void and the Treasurer could keep up to 10% of what you paid (NRS 361.595(6)).');
  });
  it('a paid win and an owned deal keep their words', () => {
    const paid = [row('Sale day', '2026-11-01', true), row('Payment deadline', '2026-11-01', true)];
    expect(box({ state: 'AZ', kind: 'court', ...won }, paid)).toContain('. The price was your price plus 8%, plus the taxes and assessments you paid, with interest (A.R.S. 12-1282, 12-1285). Rents you collected meanwhile were yours, credited against that price; a written demand');
    expect(box({ state: 'AZ', kind: 'court', ...won }, paid)).toContain('(12-1288). You got a certificate of sale first, and the sheriff’s deed could come only after every period (12-1286).');
    expect(box({ state: 'NV', kind: 'court', passedFrom: 'owned' })).toContain('had 1 year after the sheriff’s sale, at your price plus 1% a month, plus taxes, assessments and earlier liens you paid (NRS 21.200, 21.210). You got a certificate of sale first.');
    expect(box({ state: 'TX', kind: 'taxSale', passedFrom: 'owned' })).toContain('(Tax Code 34.21). You got the deed first.');
    expect(box({ state: 'NV', kind: 'taxSale', passedFrom: 'owned' })).toContain('certificate of sale, you had to pay the city, town or county');
  });
});

describe('item 3 (CC20-2): “No one redeemed” marked on the day the period may still run: Analyze says so', () => {
  const marked = row('Redemption period ends', '', true, 'Me');
  it('AZ, Nov 2, 2026 (last day Sun Nov 1)', () => {
    const r = seed({ id: 's', state: 'AZ', kind: 'court', stage: 'closed' }, CT('2026-05-01', '2026-05-05', marked), '2026-11-02');
    const t = html('AZ', 'court', 'flip').text;
    expect(t).toContain('The right to buy it back: the owner’s redemption period’s last day, Nov 1, 2026, was a Sunday, a holiday under Arizona law, so it may run to Nov 2, 2026, today*; then');
    expect(t).toContain('You marked it handled in Key dates already.');
    expect(t).not.toContain('every redemption period is over');
    expect(certEndNote(r.d, r.now)).toContain('so it may run to Nov 2, 2026, today*');
  });
  it('UT, Nov 2, 2026 (last day Sun Nov 1)', () => {
    seed({ id: 's', state: 'UT', kind: 'court', stage: 'closed' }, CT('2026-05-05', '2026-05-08', marked), '2026-11-02');
    const t = html('UT', 'court', 'flip').text;
    expect(t).toContain('The right to buy it back: the redemption period’s last day, Nov 1, 2026, was a Sunday, so it may run to Nov 2, 2026, today*: after that day, confirm in writing that no one redeemed before you spend on repairs. You marked it handled in Key dates already.');
  });
  it('after that day: “is over”, as before', () => {
    seed({ id: 's', state: 'UT', kind: 'court', stage: 'closed' }, CT('2026-05-05', '2026-05-08', marked), '2026-11-04');
    expect(html('UT', 'court', 'flip').text).toContain('The right to buy it back: the redemption period is over, and you marked it (or the deed) handled in Key dates.');
    seed({ id: 's', state: 'AZ', kind: 'court', stage: 'closed' }, CT('2026-05-01', '2026-05-05', marked), '2026-11-04');
    expect(html('AZ', 'court', 'flip').text).toContain('every redemption period is over, the later lien creditors’ 5-day turns included, and you marked it (or the deed) handled in Key dates.');
  });
});

describe('item 4 (CL20-2): “See all tasks in this stage” after the safe day says ended', () => {
  const wait = (r: ReturnType<typeof seed>) => stageTasks(r.d, r.d.stage, r.p, r.now).find((t) => t.key === 'redemption-wait')?.label;
  it('AZ and UT Sunday ends, Nov 4', () => {
    expect(wait(seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, CT('2026-05-01', '2026-05-05'), '2026-11-04'))).toBe('Wait out 7 Elm St’s redemption period (ended Nov 2, 2026, to be safe*; its last day was Nov 1, 2026)');
    expect(wait(seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, CT('2026-05-05', '2026-05-08'), '2026-11-04'))).toBe('Wait out 7 Elm St’s redemption period (ended Nov 2, 2026, to be safe*; its last day was Nov 1, 2026)');
    expect(wait(seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, CT('2026-05-04', '2026-05-08'), '2026-11-04'))).toBe('Wait out 7 Elm St’s redemption period (ended Nov 2, 2026, to be safe*; its last day was Oct 31, 2026)');
  });
  it('a past weekday end says ended; a future one ends', () => {
    expect(wait(seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, CT('2026-05-07', '2026-05-09'), '2026-11-05'))).toBe('Wait out 7 Elm St’s redemption period (ended Nov 3, 2026, 180 days after the sale; confirm with whoever ran the sale)');
    expect(wait(seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, CT('2026-05-07', '2026-05-09'), '2026-10-30'))).toBe('Wait out 7 Elm St’s redemption period (ends Nov 3, 2026, 180 days after the sale; confirm with whoever ran the sale)');
  });
});

describe('item 5 (CL20-3): a weekday end already past: the certificate note says ended', () => {
  it('UT, sale May 7, 2026 (end Tue Nov 3), Nov 4', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'owned' }, CT('2026-05-07', '2026-05-09'), '2026-11-04');
    expect(certEndNote(r.d, r.now)).toBe(' (the redemption period ended Nov 3, 2026)');
    expect(certEndNote(seed({ id: 'u', state: 'UT', kind: 'court', stage: 'owned' }, CT('2026-05-07', '2026-05-09'), '2026-11-03').d, new Date('2026-11-03T19:00:00Z'))).toBe(' (the redemption period ends Nov 3, 2026)');
  });
  it('the other states’ note too (NV court)', () => {
    const n = seed({ id: 'n', state: 'NV', kind: 'court', stage: 'owned' }, CT('2025-11-01', '2025-11-03'), '2026-11-04');
    expect(certEndNote(n.d, n.now)).toBe(' (the redemption period ended Nov 1, 2026)');
  });
});

describe('item 6 (CL20-4): short paragraphs and a short Utah button', () => {
  it('UT “Wait until after today” and “ended” steps split as Arizona’s, every word kept', () => {
    const may = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, CT('2026-05-05', '2026-05-08'), '2026-11-02');
    const p = stepParas(may.t.label, 'UT');
    expect(p.length).toBe(4);
    expect(p.join(' ')).toBe(may.t.label);
    expect(p[1]).toMatch(/^After that day, ask the sheriff/);
    expect(p[2]).toMatch(/^If someone served you a written request for an accounting/);
    expect(p[3]).toBe('If no one redeemed, mark it handled and ask for the deed.');
    const ended = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, CT('2026-05-05', '2026-05-08'), '2026-11-04');
    const q = stepParas(ended.t.label, 'UT');
    expect(q.length).toBe(3);
    expect(q.join(' ')).toBe(ended.t.label);
    // (Home's and My plan's body under the heading: 78 words, split too)
    const rest = taskHeadParts(ended.t.label, ended.d.name, 'UT', ended.t.headSplit)[1];
    expect(stepParas(rest, 'UT').map((x) => x.split(/\s+/).length)).toEqual([66, 12]);
  });
  it('the “Wait out” step’s “You’ll have” splits into its parts (AZ and UT), every word kept', () => {
    const az = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned' }, CT('2026-05-01', '2026-05-05'), '2026-10-30');
    const a = producesParas(az.t.produces, 'AZ');
    expect(a.length).toBe(5);
    expect(a.join(' ')).toBe(az.t.produces);
    const ut = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'owned' }, CT('2026-05-05', '2026-05-08'), '2026-10-30');
    const u = producesParas(ut.t.produces, 'UT');
    expect(u.length).toBe(4);
    expect(u.join(' ')).toBe(ut.t.produces);
    expect(ut.t.produces).toContain('the period then runs until 7 days after you serve it. If you don’t serve it within 30 days after the request, they can sue');
    expect(producesParas(ut.t.produces, 'NV')).toEqual([ut.t.produces]);
  });
  it('the UT last-day button is short; the date note (asterisk kept) is in the step', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, CT('2026-05-05', '2026-05-08'), '2026-11-01');
    expect(r.t.advance2?.label).toBe('Someone redeemed it: collect the payoff');
    expect(r.t.label).toContain('The redemption period runs until Nov 1, 2026, a Sunday, or the next business day, Nov 2, 2026, if Utah Code 68-3-7(2) applies*.');
  });
});

describe('item 7 (CL20-5): a Sunday last day followed by a Monday holiday: the holiday is named', () => {
  const AZ = (end?: Row) => CT('2026-08-14', '2026-08-17', end);
  it('AZ, Feb 15, 2027 (Presidents’ Day): the stage line, the note and the step', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned' }, AZ(), '2027-02-15');
    const w = 'was a Sunday, a holiday under Arizona law, and Monday, Feb 15, 2027, is an Arizona legal holiday, so it may run to';
    expect(stageHint('owned', r.d)).toContain(`The owner’s redemption period’s last day, Feb 14, 2027, ${w} Feb 16, 2027*`);
    expect(certEndNote(r.d, r.now)).toContain(`last day, Feb 14, 2027, ${w} Feb 16, 2027*`);
    expect(r.t.label).toContain(`${w} the next business day, Feb 16, 2027`);
  });
  it('AZ before it: “the next business day, Feb 16, 2027 (Monday, Feb 15, 2027, is an Arizona legal holiday)”', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned' }, AZ(), '2027-02-12');
    expect(certEndNote(r.d, r.now)).toContain('or the next business day, Feb 16, 2027 (Monday, Feb 15, 2027, is an Arizona legal holiday), if A.R.S. 1-303 applies*');
  });
  it('Analyze', () => {
    seed({ id: 's', state: 'AZ', kind: 'court', stage: 'owned' }, AZ(), '2027-02-15');
    expect(html('AZ', 'court', 'flip').text).toContain('Feb 14, 2027, was a Sunday, a holiday under Arizona law, and Monday, Feb 15, 2027, is an Arizona legal holiday, so it may run to Feb 16, 2027*');
  });
  it('UT (MLK Day), and a plain Sunday end with no holiday after it: unchanged', () => {
    expect(azutSkipped('UT', '2027-01-17', '2027-01-19')).toBe('Monday, Jan 18, 2027, is a Utah legal holiday');
    expect(azutSkipped('AZ', '2026-11-01', '2026-11-02')).toBe('');
    expect(azutSkipped('AZ', '2027-01-01', '2027-01-04')).toBe('');
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, CT('2026-05-01', '2026-05-05'), '2026-11-02');
    expect(certEndNote(r.d, r.now)).toContain('was a Sunday, a holiday under Arizona law, so it may run to Nov 2, 2026, today*');
  });
});
