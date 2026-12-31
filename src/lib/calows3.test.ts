import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { CA_BID_ROW, CA_INTENT_ROW, caRedemption, dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, packetSections, savePacket, syncCaCourtNoneRows, type PacketData } from './dealPacket';
import { DEED_AFTER_WAIT, dealNextTask, stageTasks } from './dealStage';
import { playbookByKey } from './playbooks';
import TaskActions from '../components/TaskActions';
import BidCalculator from '../components/BidCalculator';
import { CalcRegion } from '../components/calcRegion';
import { BeforeYouCommit } from '../components/CalculatorPage';
import OwnedTracker from '../components/OwnedTracker';

// California low-severity fixes, batch 3 (calows3): CA10 T10-F1/F2, C10-F1/F2 and CL10-1 to CL10-7.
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

describe('T10-F2: confirming “No redemption” keeps a redemption row the reader typed a Who on', () => {
  it('a blank Redemption row with Who “me” stays; the untouched blank Deed row still goes', () => {
    const rows = [...courtWon().slice(0, 3), row('Redemption period ends', '', false, 'me'), row(DEED_AFTER_WAIT), { ...row('Call the roofer', '', false, 'Me'), own: true }];
    seed({ id: 'a1', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('a1', 0, { pick: 'none' }));
    expect(confirm('a1', true)).toBe(true);
    const r = read('a1', DAY);
    expect(r.rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded', 'Redemption period ends', 'Call the roofer']);
    expect(r.p.dates.find((x) => x.what === 'Redemption period ends')!.who).toBe('me');
  });
  it('a Who on the Deed row keeps that row too; whitespace alone doesn’t count', () => {
    const rows = [...courtWon().slice(0, 3), row('Redemption period ends', '', false, '  '), row(DEED_AFTER_WAIT, '', false, 'Sheriff')];
    seed({ id: 'a2', kind: 'court', stage: 'contract' }, rows, '2026-12-05', numbers('a2', 0, { pick: 'none' }));
    confirm('a2', true);
    expect(read('a2', DAY).rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded', DEED_AFTER_WAIT]);
  });
  it('dated, ticked and own rows still stay; with no Who the blank rows still go, as before', () => {
    seed({ id: 'a3', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('a3', 0, { pick: 'none' }));
    confirm('a3', true);
    expect(read('a3', DAY).rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded']);
    const kept = [...courtWon().slice(0, 3), row('Redemption period ends', '2027-12-01'), row(DEED_AFTER_WAIT, '', true)];
    seed({ id: 'a4', kind: 'court', stage: 'contract' }, kept, '2026-12-05', numbers('a4', 0, { pick: 'none' }));
    confirm('a4', true);
    expect(read('a4', DAY).rows).toEqual(['Sale day', 'Payment deadline', 'Deed or certificate recorded', 'Redemption period ends', DEED_AFTER_WAIT]);
  });
  it('the sync still only acts on a California court sale', () => {
    const rows = [...courtWon().slice(0, 3), row('Redemption period ends', '', false, 'me'), row(DEED_AFTER_WAIT)];
    seed({ id: 'a5', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, rows, '2026-12-05', numbers('a5', 0, { pick: 'none', checked: true }, 'NV'));
    expect(syncCaCourtNoneRows({ id: 'a5', state: 'NV', kind: 'court' })).toBe(false);
  });
});

describe('C10-F1: an outbid bid on a 2026 sale: no deadline then, the 2027 rule’s reach unclear (asterisked), ask in writing', () => {
  const trustee = (sale: string): Row[] => [row('Sale day', sale, true), row('Payment deadline', sale, true), row(CA_INTENT_ROW), row(CA_BID_ROW), row('Deed recorded')];
  it('the 45-day row', () => {
    const g = dateGuide({ state: 'CA', kind: 'trustee' }).find((x) => x.what === CA_BID_ROW)!;
    expect(g.todo).toContain('for a sale from January 1, 2027 the trustee must return your bid within 30 days after the sale is final (Civil Code 2924m(e)).');
    expect(g.todo).toContain('For an earlier sale, the law in force when it was held set no deadline for returning it, and whether that 30-day rule also covers such a sale once it becomes final on or after January 1, 2027 is unclear*: ask the trustee in writing when you’ll get it back.');
    expect(g.todo).not.toContain('the law sets no deadline');
  });
  it('the 45-day step and the bid-back task for a December 2026 sale', () => {
    const n = press(seed({ id: 'b1', kind: 'trustee', stage: 'contract' }, trustee('2026-12-01'), '2026-12-10'), 'The trustee says an eligible bidder gave notice: mark it');
    expect(n.t.produces).toContain('If you’re outbid on a sale held before January 1, 2027, the law in force then set no deadline for returning your bid, and whether the 30-day rule that took effect that day (Civil Code 2924m(e)) covers a sale that becomes final on or after it is unclear*: ask the trustee in writing when you’ll get it back');
    const out = press(n, 'An eligible bidder outbid me: mark it passed');
    // (calows4, CL11-4: the 2026 deadline note moved out of “You’ll have” into the task’s lead, with the sale’s own date.)
    expect(out.t.label).toContain('ask the trustee in writing when you’ll get it. Your sale was held on Dec 1, 2026, before January 1, 2027, and the law in force then set no deadline for returning a losing bid. A 30-day deadline took effect on January 1, 2027 (Civil Code 2924m(e)), but whether it covers a sale held before then that becomes final on or after that date is unclear*.');
    expect(out.t.produces).toBe('your bid back from the trustee; keep its letter or receipt with the records, and ask an attorney if it doesn’t arrive');
  });
  it('a 2027 sale keeps the plain 30-day rule, no asterisk', () => {
    const n = press(seed({ id: 'b2', kind: 'trustee', stage: 'contract' }, trustee('2027-01-08'), '2027-01-12'), 'The trustee says an eligible bidder gave notice: mark it');
    expect(n.t.produces).toContain('If you’re outbid, the trustee returns your bid within 30 days after the sale is final');
    expect(n.t.produces).not.toContain('unclear');
    const out = press(n, 'An eligible bidder outbid me: mark it passed');
    expect(out.t.produces).toBe('your bid back from the trustee, which must return a losing bid within 30 days after the sale is final (Civil Code 2924m(e)); keep its letter or receipt with the records, and ask an attorney if it doesn’t arrive');
  });
  it('no Sale day: both versions, the 2026 one asterisked', () => {
    const r = seed({ id: 'b3', kind: 'trustee', stage: 'passed' }, [row('Sale day'), row('Outbid by an eligible bidder: get your bid money back from the trustee', '2026-12-20', false, 'The trustee')], '2026-12-22');
    const t = stageTasks(r.d, 'passed', r.p, r.now).find((x) => x.key === 'bid-back')!;
    // (calows4, CL11-4: the 2026 deadline note moved out of “You’ll have” into the task’s lead, with the sale’s own date.)
    expect(t.label).toContain('For a sale from January 1, 2027, the trustee must return a losing bid within 30 days after the sale is final (Civil Code 2924m(e)). For an earlier sale, the law in force then set no deadline, and whether that 30-day rule covers it once the sale becomes final on or after January 1, 2027 is unclear*.');
  });
});

describe('T10-F1: a dated certificate row kept on a confirmed “No redemption” is named as the deed of sale in the step', () => {
  it('the step says “deed of sale”, not “certificate of sale”', () => {
    seed({ id: 'c1', kind: 'court', stage: 'contract' }, courtWon(row('Certificate of sale recorded', '2026-12-04')), '2026-12-05', numbers('c1', 0, { pick: 'none' }));
    confirm('c1', true);
    const r = read('c1', '2026-12-06T19:00:00Z');
    expect(caRedemption(r.d)).toBe(false);
    expect(r.rows).toContain('Certificate of sale recorded');
    const all = [r.t.text, r.dl].join(' ');
    expect(all).toContain('as the recording date for 7 Elm St’s deed of sale. If that’s the date on the recorded deed of sale,');
    expect(all).not.toContain('7 Elm St’s certificate of sale');
  });
  it('subject to redemption (the question open): still the certificate of sale', () => {
    seed({ id: 'c2', kind: 'court', stage: 'contract' }, courtWon(row('Certificate of sale recorded', '2026-12-04')), '2026-12-05', numbers('c2', 12));
    const r = read('c2', '2026-12-06T19:00:00Z');
    expect(r.dl).not.toContain('7 Elm St’s deed of sale');
  });
  it('Nevada court: the certificate of sale, as before', () => {
    seed({ id: 'c3', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(row('Certificate of sale recorded', '2026-12-04')), '2026-12-05');
    const r = read('c3', '2026-12-06T19:00:00Z');
    expect(r.dl).not.toContain('deed of sale. If');
  });
});

describe('C10-F2, CL10-1 and CL10-2: the trustee guide, split by sale date, with the 2026 owner-occupant conditions listed', () => {
  const g = playbookByKey('caforeclosure')!;
  // (calows4, CL11-1: the 2026 owner-occupant conditions are now their own step, right after this one.)
  const step = g.steps.find((s) => s.title === 'Sales held through December 31, 2026: the live-in buyer exception')!.detail;
  it('the key facts: the general rule, then a row for each sale date', () => {
    const rows = g.glance.filter((x) => /1 to 4 unit/.test(x.label));
    expect(rows.map((x) => x.label)).toEqual(['1 to 4 unit homes', '1 to 4 units: sales from January 1, 2027', '1 to 4 units: sales through December 31, 2026']);
    expect(rows[0].value).not.toMatch(/2026|2027/);
    expect(rows[0].value).toContain('Title stays with the former owner until the sale is final (Civ 2924m).');
    expect(rows[1].value).toContain('first deed of trust or mortgage');
    expect(rows[1].value).toContain('There is no exception for a winning bidder who will live there');
    expect(rows[1].value).not.toContain('2026');
    expect(rows[2].value).toContain('People who will live in the home are eligible bidders too');
    expect(rows[2].value).not.toContain('2027');
    expect(new Set(g.glance.map((x) => x.label)).size).toBe(g.glance.length);
  });
  it('the step: the 2026 conditions as a numbered list, with the exclusions and the 5 p.m. deadline as its own sentence', () => {
    expect(step).toContain('the sale is final at once if the winning bidder meets all of these (Civ 2924m(a)(1), (c)(1) and 2924h(c), as in effect through 2026): (1) they are a person, not a company;');
    expect(step).toContain('(3) they are not the borrower (trustor), the borrower’s child, spouse or parent, or the grantor of a living trust named on the title when the notice of default was recorded;');
    expect(step).toContain('(4) they are not the borrower’s employee, officer or member, or an owner of a borrower that’s a company (unless it’s publicly traded);');
    expect(step).toContain('(5) they are not buying as someone else’s agent;');
    expect(step).toContain('Deadline for the affidavit: at the sale, or to the trustee by 5 p.m. on the next business day.');
    expect(step).toContain('ask the trustee in writing which version applies to your sale and whether the exception does.*');
  });
});

describe('CL10-3, CL10-5 and CL10-7: Before you commit (California only)', () => {
  const box = (kind: string, plan = 'flip', st = 'CA', dealId?: string) => { if (!dealId) fresh(st); return renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state: st as never, saleKind: kind, dealId })); };
  it('CL10-3 tax: who can challenge, the refund leaves out repairs, and many buyers wait', () => {
    const t = box('taxSale');
    expect(t).toContain('Anyone who claims the sale was invalid can still challenge it, though: a petition to the county board of supervisors within 1 year');
    expect(t).toContain('Then you get back only your price plus county interest, not what you spent on repairs (R&amp;T 3731). Many buyers hold off on repairs until at least 1 year after the tax collector’s deed is executed (signed), and until they can get title insurance.'); // (calows4, CL11-5)
  });
  it('CL10-7 trustee on Commercial: Months to lease it up, and a larger building isn’t covered', () => {
    expect(box('trustee', 'commercial')).toContain('If it’s a 1–4 unit home, add those weeks to Months to lease it up and keep that cash free for up to 45 days; a building of more than 4 units isn’t covered by this wait.');
    expect(box('trustee', 'rent')).toContain('Keep that cash free for up to 45 days, and expect rent to start later.');
    expect(box('trustee', 'flip')).toContain('Add those weeks (about half a month to 1½ months) to Months to fix and sell, not to Redemption wait.');
  });
  it('CL10-5 court: the notice-of-sale question while open; once confirmed “No redemption”, no redemption check', () => {
    expect(box('court')).toContain('Whether the notice of sale says the sale is subject to redemption</strong> (CCP 729.010)');
    seed({ id: 'd1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('d1', 0, { pick: 'none' }));
    confirm('d1', true);
    const t = box('court', 'flip', 'CA', 'd1');
    expect(t).toContain('Check these now that you won it');
    expect(t).toContain('you confirmed in Fix and sell that the notice of sale doesn’t say the sale is subject to redemption, so the levying officer gives you a deed of sale once you’ve paid (CCP 701.660). If that’s wrong, press “Undo”, under the redemption rule above.'); // (calows4, CL11-6; calows6, CL13-3; calows8, T16-F2: paid)
    expect(t).not.toContain('Any right to buy it back');
    expect(t).not.toContain('Whether the notice of sale says');
  });
  it('CL10-5 court answered in the packet: “Yes” names the right; “No” says how to change it', () => {
    const r = seed({ id: 'd2', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('d2', 12));
    press(r, 'It says the sale is subject to redemption: mark it');
    expect(box('court', 'flip', 'CA', 'd2')).toContain('you marked in the deal packet that the notice of sale says the sale is subject to redemption, so the former owner can redeem for 1 year, or 3 months'); // (calows4, CL11-6)
  });
  it('other states: unchanged', () => {
    expect(box('court', 'flip', 'NV')).toContain('The right to buy it back:</strong> the former owner (the judgment debtor)');
    expect(box('court', 'flip', 'AZ')).toContain('6 months after a sheriff’s sale, or 30 days if the judgment found the property abandoned'); // (xs1, E8)
    expect(box('trustee', 'commercial', 'NV')).not.toContain('Months to lease it up');
    expect(box('taxSale', 'flip', 'NV')).not.toContain('Anyone who claims the sale was invalid');
  });
});

describe('CL10-4: while the court question is open, the costs line and the date guide name either paper', () => {
  it('Ownership costs line and the guide row: “certificate of sale or deed of sale”', () => {
    const r = seed({ id: 'e1', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('e1', 12));
    expect(renderToStaticMarkup(createElement(OwnedTracker, { deal: r.d }))).toContain('the certificate of sale or deed of sale is recorded, tick its row');
    expect(dateGuide(r.d).find((x) => x.what === 'Certificate of sale recorded')!.when).toBe('After you pay the full price, if the notice of sale says the sale is subject to redemption; otherwise you get a deed of sale (see Your next action).');
  });
  it('answered “Yes”: the certificate alone', () => {
    const r = seed({ id: 'e2', kind: 'court', stage: 'contract' }, courtWon(), '2026-12-05', numbers('e2', 12));
    const y = press(r, 'It says the sale is subject to redemption: mark it');
    expect(renderToStaticMarkup(createElement(OwnedTracker, { deal: y.d }))).toContain('the certificate of sale is recorded, tick its row');
    expect(dateGuide(y.d).find((x) => x.what === 'Certificate of sale recorded')!.when).toBe('After you pay the full price.');
  });
  it('CA HOA and Nevada court: unchanged', () => {
    expect(dateGuide({ state: 'CA', kind: 'hoa', id: 'zz' }).find((x) => x.what === 'Certificate of sale recorded')!.when).toBe('After you pay the full price.');
    const nv = seed({ id: 'e3', kind: 'court', stage: 'contract', state: 'NV', county: 'Clark' }, courtWon(), '2026-12-05');
    expect(renderToStaticMarkup(createElement(OwnedTracker, { deal: nv.d }))).toContain('the certificate of sale is recorded, tick its row');
  });
});

describe('CL10-6: the California IRS Redemption wait help says nothing spent while waiting is repaid', () => {
  const help = (id: string, kind: Deal['kind'], st = 'CA', county = 'Los Angeles') => {
    seed({ id, kind, stage: 'offer', state: st as Deal['state'], county }, [], '2026-11-20', numbers(id, kind === 'irs' ? 6 : 12, {}, st, kind));
    localStorage.setItem('fsf.bid.mode.v1', 'detailed');
    return renderToStaticMarkup(createElement(CalcRegion.Provider, { value: { state: st as never, county } }, createElement(BidCalculator, { headingLevel: 2, saleKind: kind, saveAs: `analyzed-${id}` })));
  };
  it('CA IRS: the statute’s price plus 20%, then no “usually” and no asterisk', () => {
    const irs = help('h1', 'irs');
    expect(irs).toContain('(an IRS redemption doesn’t: it repays only your price plus 20% a year, 26 U.S.C. 6337(b)). So nothing you spend on it while you wait, remodeling included, is repaid: most buyers only secure, insure and maintain the property.');
    expect(irs).not.toContain('Optional remodeling usually isn’t repaid');
  });
  it('CA court keeps “usually isn’t repaid*”; a Nevada IRS sale says nothing is repaid (xs1, E9: federal law)', () => {
    expect(help('h2', 'court')).toContain('Optional remodeling usually isn’t repaid,* so most buyers');
    const nv = help('h3', 'irs', 'NV', 'Clark');
    expect(nv).toContain('(an IRS redemption doesn’t: it repays only your price plus 20% a year, 26 U.S.C. 6337(b)). So nothing you spend on it while you wait, remodeling included, is repaid');
  });
});
