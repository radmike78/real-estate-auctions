import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_COURT_RED_NO, CA_COURT_RED_YES, CA_INTENT_ROW, CA_BID_ROW, CA_NOTICE_ROW, caCourtKeptRowNote, caRedemption, dealPacketText, EMPTY_PACKET, loadPacket, packetSections, savePacket, syncCaCourtNoneRows, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask, stageTasks } from './dealStage';
import dealPacketPageSource from '../components/DealPacketPage.tsx?raw';
import { playbookByKey } from './playbooks';
import TaskActions from '../components/TaskActions';
import { BeforeYouCommit } from '../components/CalculatorPage';

// California low-severity fixes, batch 4 (calows4): CA11 T11-F1/F2 and CL11-1 to CL11-6.
vi.mock('./pressGuard', () => ({ pressGuard: () => () => true }));
vi.mock('../data/live', async (orig) => ({ ...(await orig<typeof import('../data/live')>()), useLiveFeed: () => ({ result: { ok: false, reason: 'MISSING' } }), useProperties: () => ({ properties: [], loading: false, known: () => false }) }));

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
const fresh = (state = 'CA') => {
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', state);
};
const read = (id: string, clock: string) => {
  const now = new Date(clock);
  const d = loadDeals().find((x) => x.id === id)!;
  const p = loadPacket(`analyzed:${d.id}`);
  const t = dealNextTask(d, p, now);
  const lines = packetSections(d, p, now).find((x) => x.key === 'dates')!.lines;
  return { d, p, now, clock, t, lines, dl: dealPacketText(d, p, now), rows: p.dates.map((x) => x.what) };
};
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  fresh(deal.state ?? 'CA');
  const d = { name: '7 Elm St', state: 'CA', county: 'Los Angeles', plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  return read(d.id, clock);
};
const press = (r: ReturnType<typeof seed>, label: string) => {
  const tree = TaskActions({ task: r.t, dealId: r.d.id, edit: (f) => savePacket(`analyzed:${r.d.id}`, f(loadPacket(`analyzed:${r.d.id}`))), after: () => {} }) as ReactElement<{ children: unknown }>;
  const buttons = (Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]).filter((x): x is ReactElement<{ children: string; onClick: (e: unknown) => void }> => !!x && typeof x === 'object');
  const b = buttons.find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${buttons.map((x) => x.props.children).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  return read(r.d.id, r.clock);
};
const BID = { minimumBid: 240000, exitValue: 340000, repairs: 35000, holdingMonths: 6, monthlyCarry: 1200, sellingCostPct: 8, targetProfitPct: 15, contingencyPct: 15, titleLegal: 2500, transferTaxPer500: 0.55 };
const CALC = (id: string) => `fsf.bid.analyzed-${id}.v1`;
const numbers = (id: string, months: number, opts: { pick?: string; checked?: boolean } = {}, state = 'CA', kind = 'court') => ({
  [CALC(id)]: { ...BID, redemptionMonths: months, redemptionRatePct: months ? 10 : 0, redemptionDaily: 0, redemptionFlat: 0, redemptionFlat2Pct: 0, redemptionChecked: opts.checked ? 1 : 0 },
  [`${CALC(id)}.typed.v1`]: ['exitValue', 'repairs', ...(opts.pick ? [`rulePick_${state}_${kind}_${opts.pick}`] : [])],
});
const confirm = (id: string, on: boolean) => {
  localStorage.setItem(CALC(id), JSON.stringify({ ...JSON.parse(localStorage.getItem(CALC(id))!), redemptionChecked: on ? 1 : 0 }));
  return syncCaCourtNoneRows({ id, state: 'CA', kind: 'court' });
};
const courtWon = (cert: Row = row('Certificate of sale recorded')): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), cert, row('Redemption period ends'), row(DEED_AFTER_WAIT)];
const DAY = '2026-12-05T19:00:00Z';

const NO = 'It doesn’t say so, or I got a deed of sale: mark it';
const RED = 'Redemption period ends';

describe('CL11-2: the packet’s “No” answer keeps a redemption row the reader dated, noted or ticked, and says why', () => {
  it('Who-noted rows stay, with their notes; blank site rows still go', () => {
    const rows = [...courtWon().slice(0, 3), row(RED, '', false, 'me'), row(DEED_AFTER_WAIT, '', false, 'my attorney')];
    const n = press(seed({ id: 'n1', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('n1', 12)), NO);
    expect(n.rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded', RED, DEED_AFTER_WAIT, CA_COURT_RED_NO]);
    expect(n.p.dates.find((x) => x.what === RED)!.who).toBe('me');
    expect(n.p.dates.find((x) => x.what === DEED_AFTER_WAIT)!.who).toBe('my attorney');
    expect(caRedemption(n.d)).toBe(false);
    const b = press(seed({ id: 'n2', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('n2', 12)), NO);
    expect(b.rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded', CA_COURT_RED_NO]);
    const ws = press(seed({ id: 'n3', kind: 'court', stage: 'contract' }, [...courtWon().slice(0, 3), row(RED, '', false, '   '), row(DEED_AFTER_WAIT)], '2026-12-05', numbers('n3', 12)), NO);
    expect(ws.rows).not.toContain(RED);
  });
  it('dated and own rows stay too; an open (taken back) “Yes” answer row still goes', () => {
    const rows = [...courtWon().slice(0, 3), row(RED, '2027-12-01'), row(DEED_AFTER_WAIT, '2027-12-02'), { ...row(RED, '', false, ''), own: true }, row(CA_COURT_RED_YES, '2026-12-04', false, 'The notice of sale')];
    const n = press(seed({ id: 'n4', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('n4', 12)), NO);
    expect(n.rows.filter((x) => x === RED).length).toBe(2);
    expect(n.rows).toContain(DEED_AFTER_WAIT);
    expect(n.rows).not.toContain(CA_COURT_RED_YES);
  });
  it('the row’s note says why it stays, on both “no redemption” paths, and only then', () => {
    const rows = [...courtWon().slice(0, 3), row(RED, '', false, 'me'), row(DEED_AFTER_WAIT, '2027-01-04')];
    const n = press(seed({ id: 'n5', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('n5', 12)), NO);
    const red = n.p.dates.find((x) => x.what === RED)!;
    // (calows5 CL12-3: “you filled in who handles it”, not “you added a note to it”.)
    expect(caCourtKeptRowNote(n.d, red)).toBe('There’s no redemption period on this sale, so this row no longer applies to it. It’s kept because you filled in who handles it (“me”); remove it if you no longer need it.');
    // (calows5 CL12-2: the deed row points to the deed of sale's recording row.)
    expect(caCourtKeptRowNote(n.d, n.p.dates.find((x) => x.what === DEED_AFTER_WAIT)!)).toContain('This row is kept because you entered a date for it: move the date to the “Deed or certificate recorded” row');
    expect(caCourtKeptRowNote(n.d, n.p.dates.find((x) => x.what === 'Sale day')!)).toBe('');
    // (Fix and sell's confirmed “No redemption”: the same line.)
    seed({ id: 'n6', kind: 'court', stage: 'contract' }, [...courtWon().slice(0, 3), row(RED, '', false, 'me'), row(DEED_AFTER_WAIT)], '2026-12-05', numbers('n6', 0, { pick: 'none' }));
    confirm('n6', true);
    const c = read('n6', DAY);
    expect(caCourtKeptRowNote(c.d, c.p.dates.find((x) => x.what === RED)!)).toContain('It’s kept because you filled in who handles it (“me”)'); // (calows5 CL12-3)
    // (Subject to redemption, the question still open, CA HOA and Nevada: no line.)
    const open = seed({ id: 'n7', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('n7', 12));
    expect(caCourtKeptRowNote(open.d, open.p.dates.find((x) => x.what === RED)!)).toBe('');
    expect(caCourtKeptRowNote({ id: 'n7', state: 'CA', kind: 'hoa' }, red)).toBe('');
    expect(caCourtKeptRowNote({ id: 'n7', state: 'NV', kind: 'court' }, red)).toBe('');
    expect(dealPacketPageSource).toContain('caCourtKeptRowNote(deal, x)');
  });
  it('Nevada court: no notice-of-sale question, rows untouched', () => {
    const rows = [...courtWon().slice(0, 3), row(RED, '', false, 'me'), row(DEED_AFTER_WAIT)];
    const r = seed({ id: 'n8', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, rows, '2026-12-05');
    expect(stageTasks(r.d, 'contract', r.p, r.now).some((t) => t.key === 'ca-court-redemption')).toBe(false);
    expect(r.rows).toEqual(['Sale day', 'Payment deadline', 'Certificate of sale recorded', RED, DEED_AFTER_WAIT]);
  });
});

describe('T11-F1: Undo puts each restored redemption row back in its usual place', () => {
  it('a kept Who-noted “Redemption period ends”: Deed delivered comes back below it', () => {
    seed({ id: 'u1', kind: 'court', stage: 'contract' }, [...courtWon().slice(0, 3), row(RED, '', false, 'me'), row(DEED_AFTER_WAIT)], '2026-12-05', numbers('u1', 0, { pick: 'none' }));
    confirm('u1', true);
    expect(read('u1', DAY).rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded', RED]);
    expect(confirm('u1', false)).toBe(true);
    expect(read('u1', DAY).rows).toEqual(['Sale day', 'Payment deadline', 'Certificate of sale recorded', RED, DEED_AFTER_WAIT]);
    expect(read('u1', DAY).p.dates.find((x) => x.what === RED)!.who).toBe('me');
  });
  it('a kept Who-noted Deed row: Redemption comes back above it; neither kept: both after the certificate, as before', () => {
    seed({ id: 'u2', kind: 'court', stage: 'contract' }, [...courtWon().slice(0, 3), row(RED), row(DEED_AFTER_WAIT, '', false, 'Sheriff'), { ...row('Call the roofer'), own: true }], '2026-12-05', numbers('u2', 0, { pick: 'none' }));
    confirm('u2', true);
    confirm('u2', false);
    expect(read('u2', DAY).rows).toEqual(['Sale day', 'Payment deadline', 'Certificate of sale recorded', RED, DEED_AFTER_WAIT, 'Call the roofer']);
    seed({ id: 'u3', kind: 'court', stage: 'contract' }, [...courtWon(), { ...row('Call the roofer'), own: true }], '2026-12-05', numbers('u3', 0, { pick: 'none' }));
    confirm('u3', true);
    expect(read('u3', DAY).rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded', 'Call the roofer']);
    confirm('u3', false);
    expect(read('u3', DAY).rows).toEqual(['Sale day', 'Payment deadline', 'Certificate of sale recorded', RED, DEED_AFTER_WAIT, 'Call the roofer']);
  });
});

describe('T11-F2, CL11-5 and CL11-6: Before you commit (California only)', () => {
  const box = (kind: string, plan = 'flip', st = 'CA', dealId?: string) => { if (!dealId) fresh(st); return renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state: st as never, saleKind: kind, dealId })); };
  it('T11-F2 CA HOA: the 90-day right of redemption and the trustee’s deed after it, no asterisk', () => {
    for (const plan of ['flip', 'rent']) {
      const t = box('hoa', plan);
      expect(t).toContain('<strong>The right to buy it back:</strong> after an HOA’s nonjudicial foreclosure sale for unpaid assessments, the former owner (or a successor in interest) can redeem for 90 days after the sale (Civil Code 5715(b); CCP 729.035). The trustee’s deed comes after that period, if no one redeemed (CCP 729.080(a)).');
      expect(t).not.toContain('Any right to buy it back');
    }
  });
  it('T11-F2 other states’ HOA lines: unchanged', () => {
    expect(box('hoa', 'flip', 'NV')).toContain('has 60 days after an HOA sale');
    // (xs1, E8: Texas names its own rule; Arizona and Utah don't offer HOA sales.)
    for (const st of ['AZ', 'UT']) expect(box('hoa', 'flip', st)).toContain('Any right to buy it back (redemption)</strong> and how long it lasts for this kind of sale in your state.*');
    expect(box('hoa', 'flip', 'TX')).toContain('180 days after the HOA mails its notice of the sale');
  });
  it('CL11-5 CA tax: the year is counted from the tax collector’s deed, in R&T 3725’s words', () => {
    const t = box('taxSale');
    expect(t).toContain('Many buyers hold off on repairs until at least 1 year after the tax collector’s deed is executed (signed), and until they can get title insurance.');
    expect(t).not.toContain('that year passes');
    expect(box('taxSale', 'flip', 'NV')).not.toContain('tax collector’s deed is executed');
  });
  it('CL11-6 court, confirmed in Fix and sell: names the Undo and where it is', () => {
    seed({ id: 'b1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('b1', 0, { pick: 'none' }));
    confirm('b1', true);
    expect(box('court', 'flip', 'CA', 'b1')).toContain('(CCP 701.660). If that’s wrong, press “Undo”, under the redemption rule above.'); // (calows6, CL13-3)
    // (calows5 T12-F1: on a rent plan, Fix and sell isn't shown, so the Undo is right here.)
    expect(box('court', 'rent', 'CA', 'b1')).toContain('(CCP 701.660). If that’s wrong, <button type="button" class="linkish">undo the confirmation</button>; the deal packet then asks what the notice of sale says.');
    expect(box('court', 'flip', 'CA', 'b1')).not.toContain('Undo it there');
  });
  it('CL11-6 court, answered in the packet: “No” names its row; “Yes” says where it was marked', () => {
    press(seed({ id: 'b2', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('b2', 12)), NO);
    expect(box('court', 'flip', 'CA', 'b2').replace(/<\/?(a|span)\b[^>]*>/g, '')).toContain('If that’s wrong, remove the “Notice of sale: no redemption (deed of sale)” row in the deal packet’s Key dates; the notice-of-sale question then comes back in Your next action, at the top of the deal packet.'); // (calows13, T21-F2)
    press(seed({ id: 'b3', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('b3', 12)), 'It says the sale is subject to redemption: mark it');
    expect(box('court', 'flip', 'CA', 'b3')).toContain('<strong>The right to buy it back:</strong> you marked in the deal packet that the notice of sale says the sale is subject to redemption');
  });
  it('Nevada court: unchanged', () => {
    expect(box('court', 'flip', 'NV')).toContain('The right to buy it back:</strong> the former owner (the judgment debtor)');
  });
});

describe('CL11-1: the trustee guide leads with the investor’s wait; the 2026 owner-occupant rules are their own step', () => {
  const g = playbookByKey('caforeclosure')!;
  const titles = g.steps.map((s) => s.title);
  const wait = g.steps.find((s) => s.title === 'For 1 to 4 unit homes, wait for finality')!.detail;
  const occ = g.steps.find((s) => s.title === 'Sales held through December 31, 2026: the live-in buyer exception')!.detail;
  it('the steps, in order', () => {
    const i = titles.indexOf('For 1 to 4 unit homes, wait for finality');
    expect(titles[i + 1]).toBe('Sales held through December 31, 2026: the live-in buyer exception');
    expect(titles[i + 2]).toBe('Get and record the trustee’s deed');
  });
  it('the wait step: the general rule, then the rent-or-resell line, then the windows', () => {
    expect(wait.indexOf('the sale is not final for at least 15 days (Civ 2924m).')).toBe(wait.indexOf('the sale is not final'));
    expect(wait).toContain('the sale is not final for at least 15 days (Civ 2924m). If you’re buying to rent or resell, plan on waiting 15 to 45 days for the sale to become final. During that time,');
    expect(wait).toContain('your bid until 45 days after the sale (Civ 2924m).');
    expect(wait).toContain('Title stays with the former owner until the sale is final (Civ 2924m(f))');
    expect(wait).toContain('the sale counts as complete from 8 a.m. on the sale day (Civ 2924h(c)).');
    expect(wait).toContain('even if you’ll live in one unit: the law has no exception for that (Civ 2924m(a)).');
    expect(wait).toContain('A sale held through December 31, 2026 falls under the earlier version of 2924m: see the next step.');
    expect(wait).not.toContain('(1) they are a person');
  });
  it('the 2026 step keeps every condition, the deadline and the asterisked closing line', () => {
    expect(occ).toContain('Under the earlier version of 2924m, the sale is final at once if the winning bidder meets all of these (Civ 2924m(a)(1), (c)(1) and 2924h(c), as in effect through 2026): (1) they are a person, not a company;');
    for (const k of ['(2) they will move in as their primary residence within 60 days', '(3) they are not the borrower (trustor)', '(4) they are not the borrower’s employee', '(5) they are not buying as someone else’s agent;', '(6) they give the trustee their own affidavit or declaration saying so.', 'Deadline for the affidavit: at the sale, or to the trustee by 5 p.m. on the next business day.', 'if you’re buying to rent or resell, plan on the 15 to 45 days.', 'ask the trustee in writing which version applies to your sale and whether the exception does.*']) expect(occ).toContain(k);
  });
  it('the key-facts row points to the new step', () => {
    expect(g.glance.find((x) => x.label === '1 to 4 units: sales through December 31, 2026')!.value).toMatch(/see “Sales held through December 31, 2026: the live-in buyer exception” in Step by step\.$/);
  });
});

describe('CL11-3: before a dated certificate row’s day, a no-redemption court sale names the deed of sale', () => {
  it('Fix and sell confirmed: “the deed of sale … is due to be recorded”, with the “deed is recorded” button', () => {
    seed({ id: 'c1', kind: 'court', stage: 'contract' }, courtWon(row('Certificate of sale recorded', '2026-12-08')), '2026-12-05', numbers('c1', 0, { pick: 'none' }));
    confirm('c1', true);
    const r = read('c1', DAY);
    expect(r.t.text).toBe('In 3 days: the deed of sale for 7 Elm St is due to be recorded (your “Certificate of sale recorded” date).');
    expect(r.t.advance?.label).toMatch(/deed is recorded/);
    expect(read('c1', '2026-12-08T19:00:00Z').t.text).toMatch(/^Today: the deed of sale for 7 Elm St is due to be recorded/);
  });
  it('a Who on the row is kept in the line', () => {
    seed({ id: 'c2', kind: 'court', stage: 'contract' }, courtWon(row('Certificate of sale recorded', '2026-12-08', false, 'Sheriff')), '2026-12-05', numbers('c2', 0, { pick: 'none' }));
    confirm('c2', true);
    expect(read('c2', DAY).t.text).toBe('In 3 days: the deed of sale for 7 Elm St is due to be recorded (your “Certificate of sale recorded” date; who: Sheriff).');
  });
  it('subject to redemption, the question open and Nevada: the certificate line as before', () => {
    const y = press(seed({ id: 'c3', kind: 'court', stage: 'contract' }, courtWon(row('Certificate of sale recorded', '2026-12-08')), '2026-12-05', numbers('c3', 12)), 'It says the sale is subject to redemption: mark it');
    expect(y.t.text).toBe('In 3 days: Certificate of sale recorded for 7 Elm St.');
    const nv = seed({ id: 'c4', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(row('Certificate of sale recorded', '2026-12-08')), '2026-12-05');
    expect(nv.t.text).toBe('In 3 days: Certificate of sale recorded for 7 Elm St.');
  });
});

describe('CL11-4: the 2026 bid-back task leads with the question and real dates; “You’ll have” is just the money back', () => {
  const trustee = (sale: string): Row[] => [row('Sale day', sale, true), row('Payment deadline', sale, true), row(CA_INTENT_ROW), row(CA_BID_ROW), row('Deed recorded')];
  const OUT = 'An eligible bidder outbid me: mark it passed';
  const NOTICE = 'The trustee says an eligible bidder gave notice: mark it';
  const PLAIN = 'your bid back from the trustee; keep its letter or receipt with the records, and ask an attorney if it doesn’t arrive';
  it('a December 2026 sale with notice given: the sale day and the 45-day window end are named', () => {
    const out = press(press(seed({ id: 'g1', kind: 'trustee', stage: 'contract' }, trustee('2026-12-01'), '2026-12-10'), NOTICE), OUT);
    expect(out.rows).toContain(CA_NOTICE_ROW);
    expect(out.t.label).toBe('Get your bid money for 7 Elm St back from the trustee: ask the trustee in writing when you’ll get it. Your sale was held on Dec 1, 2026, before January 1, 2027, and the law in force then set no deadline for returning a losing bid. A 30-day deadline took effect on January 1, 2027 (Civil Code 2924m(e)), but whether it covers a sale held before then that becomes final on or after that date is unclear*. Your sale’s 45-day window for eligible bids ends Jan 15, 2027.');
    expect(out.t.produces).toBe(PLAIN);
    expect(out.dl).toContain('Your sale was held on Dec 1, 2026');
  });
  it('outbid with no notice row: no window date', () => {
    const out = press(seed({ id: 'g2', kind: 'trustee', stage: 'contract' }, trustee('2026-12-01'), '2026-12-10'), OUT);
    expect(out.t.label).toMatch(/is unclear\*\.$/);
    expect(out.t.produces).toBe(PLAIN);
  });
  it('a 2027 sale: unchanged', () => {
    const out = press(press(seed({ id: 'g3', kind: 'trustee', stage: 'contract' }, trustee('2027-01-08'), '2027-01-12'), NOTICE), OUT);
    expect(out.t.label).toBe('Get your bid money for 7 Elm St back from the trustee');
    expect(out.t.produces).toBe('your bid back from the trustee, which must return a losing bid within 30 days after the sale is final (Civil Code 2924m(e)); keep its letter or receipt with the records, and ask an attorney if it doesn’t arrive');
  });
  it('no Sale day: both versions in the lead, the 2026 one asterisked', () => {
    const r = seed({ id: 'g4', kind: 'trustee', stage: 'passed' }, [row('Sale day'), row('Outbid by an eligible bidder: get your bid money back from the trustee', '2026-12-20', false, 'The trustee')], '2026-12-22');
    const t = stageTasks(r.d, 'passed', r.p, r.now).find((x) => x.key === 'bid-back')!;
    expect(t.label).toContain('For a sale from January 1, 2027, the trustee must return a losing bid within 30 days after the sale is final (Civil Code 2924m(e)). For an earlier sale, the law in force then set no deadline, and whether that 30-day rule covers it once the sale becomes final on or after January 1, 2027 is unclear*.');
    expect(t.produces).toBe(PLAIN);
  });
});
