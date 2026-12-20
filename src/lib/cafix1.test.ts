import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checklistFor, loadDeals, saveDeals, type Deal } from './analyze';
import { CA_BID_ROW, CA_COURT_RED_YES, CA_INTENT_ROW, CA_NOTICE_ROW, CA_OUTBID_ROW, caWindowEnd, dateGuide, dealPacketText, EMPTY_PACKET, loadPacket, missingUsualDates, packetSections, rentWaitNote, savePacket, suggestedDates, windowEnded, withCaWindows, type PacketData } from './dealPacket';
import { certificateFirst, dealNextTask, redemptionEnd, sellerName, sellerShort, stageTasks } from './dealStage';
import { transferTaxFor } from './stateCosts';
import { CA_STATEWIDE_PAGES, countyOfficeCards, STATE_SALES } from './findDeals';
import { COUNTY_OFFICES } from './countyOffices';
import { roadmapFor } from './roadmap';
import TaskActions from '../components/TaskActions';
import BusinessAssetsPage from '../components/BusinessAssetsPage';
import NoListingsYet from '../components/NoListingsYet';

// California fixes from the first California review (cafix1): HOA and court redemption in the deal steps (F1), the trustee
// sale's eligible-bidder windows under Civil Code 2924m (F2), the tax collector's wording (F3), the City of Los Angeles
// transfer tax (F4), Find Deals (F5), the commercial guide link (F6) and the California-only escrow line. Nevada and the
// other states keep what they had (each block pins that too).
vi.mock('./pressGuard', () => ({ pressGuard: () => () => true }));

class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  get length() { return this.m.size; }
}
type Row = PacketData['dates'][number];
const row = (what: string, when = '', resolved = false): Row => ({ what, when, who: '', ...(resolved ? { resolved: true } : {}) });

const read = (id: string, clock: string) => {
  const now = new Date(clock);
  const d = loadDeals().find((x) => x.id === id)!;
  const p = loadPacket(`analyzed:${d.id}`);
  const t = dealNextTask(d, p, now);
  const lines = packetSections(d, p, now).find((x) => x.key === 'dates')!.lines;
  return { d, p, now, clock, t, words: t.text ?? t.label, lines, next: lines.find((x) => /^Next:/.test(x)) ?? '', dl: dealPacketText(d, p, now) };
};
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', deal.state ?? 'CA');
  const d = { name: '7 Elm St', state: 'CA', county: 'Los Angeles', plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  return read(d.id, clock);
};
/** Presses one of a step's buttons as the packet page does (the real TaskActions handler), then reads the deal again. */
const press = (r: ReturnType<typeof seed>, label: string, day = r.clock.slice(0, 10)) => {
  const tree = TaskActions({ task: r.t, dealId: r.d.id, edit: (f) => savePacket(`analyzed:${r.d.id}`, f(loadPacket(`analyzed:${r.d.id}`))), after: () => {} }) as ReactElement<{ children: unknown }>;
  const buttons = (Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]).filter((x): x is ReactElement<{ children: string; onClick: (e: unknown) => void }> => !!x && typeof x === 'object');
  const b = buttons.find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${buttons.map((x) => x.props.children).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  return read(r.d.id, clock);
};
const buttons = (t: ReturnType<typeof dealNextTask>) => [t.tick, t.record, t.advance, t.advance2, t.redate, t.undo].filter(Boolean).map((b) => b!.label);
/** Fix and sell's saved numbers with a redemption rule picked from its menu (what Analyze uses). */
const pick = (id: string, state: string, kind: string, rule: 'caJudicialPaid' | 'none') => ({
  [`fsf.bid.analyzed-${id}.v1`]: { minimumBid: 240000, exitValue: 340000, repairs: 35000, redemptionMonths: rule === 'caJudicialPaid' ? 3 : 0, redemptionRatePct: rule === 'caJudicialPaid' ? 10 : 0, redemptionChecked: rule === 'none' ? 1 : 0 },
  [`fsf.bid.analyzed-${id}.v1.typed.v1`]: [`rulePick_${state}_${kind}_${rule}`],
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
});
afterEach(() => { vi.useRealTimers(); });

const won = (more: Row[] = []): Row[] => [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row('Certificate of sale recorded', '2026-12-18', true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)'), ...more];

describe('F1: a California HOA or court sale counts its redemption period like an IRS sale', () => {
  it('HOA: 90 days from the sale day (Civil Code 5715(b)), with its guide row, Next line, redemption button and download', () => {
    const r = seed({ id: 'h1', kind: 'hoa', stage: 'contract' }, won(), '2026-12-20');
    expect(certificateFirst(r.d)).toBe(true);
    expect(redemptionEnd(r.d, r.p)).toBe('2027-03-01');
    expect(r.t.key).toBe('record');
    expect(buttons(r.t)).toContain('Someone redeemed it: collect the payoff (the redemption period runs until Mar 1, 2027)');
    expect(r.t.produces).toContain('90 days after the sale');
    const g = dateGuide(r.d).find((x) => x.what === 'Redemption period ends')!;
    expect(g.when).toBe('90 days after the sale.');
    expect(g.why).toBe('Civil Code 5715(b); CCP 729.035');
    expect(dateGuide(r.d).find((x) => x.what === 'Deed delivered (if no one redeemed)')!.why).toBe('CCP 729.080(a)');
    expect(r.lines).toContain('Mar 1, 2027: Redemption period ends (worked out from the sale day; confirm it) — open');
    expect(r.dl).toMatch(/Mar 1, 2027: Redemption period ends/);
  });

  it('HOA, after the certificate: the first week waits on the redemption period, never moving in or remodeling first', () => {
    const r = seed({ id: 'h2', kind: 'hoa', stage: 'closed' }, won(), '2027-01-10');
    expect(r.t.key).toBe('first-week');
    expect(r.t.produces).toContain('while the redemption period runs');
    expect(r.t.produces).not.toMatch(/locks changed and utilities in your name/);
    expect(r.next).toBe('Next: Redemption period ends, in 50 days');
    const tasks = stageTasks(r.d, 'closed', r.p, r.now);
    expect(tasks.find((t) => t.key === 'redemption-wait')!.label).toContain('ends Mar 1, 2027, 90 days after the sale');
    expect(tasks.find((t) => t.key === 'repairs')!.label).toBe('Get repair bids for 7 Elm St, and start the work once you have the deed');
  });

  it('court: 1 year by default, as Analyze starts; 3 months with “debt paid” picked; none with “No redemption”', () => {
    // (cafix2: once the reader says the notice of sale makes it subject to redemption; until then the step asks.)
    const r = seed({ id: 'c1', kind: 'court', stage: 'closed' }, won([row(CA_COURT_RED_YES, '2026-12-05', true)]), '2027-01-10');
    expect(redemptionEnd(r.d, r.p)).toBe('2027-12-01');
    expect(dateGuide(r.d).find((x) => x.what === 'Redemption period ends')!.when).toMatch(/^1 year after the sale, or 3 months if/);
    expect(buttons(r.t)).toContain('Someone redeemed it: collect the payoff (the redemption period runs until Dec 1, 2027)');
    const paid = seed({ id: 'c2', kind: 'court', stage: 'closed' }, won([row(CA_COURT_RED_YES, '2026-12-05', true)]), '2027-03-10', pick('c2', 'CA', 'court', 'caJudicialPaid'));
    expect(redemptionEnd(paid.d, paid.p)).toBe('2027-03-01');
    expect(paid.t.label).toBe('The redemption period ended 9 days ago (Mar 1, 2027): ask the sheriff’s civil office in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed.');
    const none = seed({ id: 'c3', kind: 'court', stage: 'closed' }, won(), '2027-01-10', pick('c3', 'CA', 'court', 'none'));
    expect(certificateFirst(none.d)).toBe(false);
    expect(suggestedDates(none.d)).not.toContain('Redemption period ends');
    expect(rentWaitNote('CA', 'court', 'c3')).toBeNull();
  });

  it('a redemption: the payoff the Code of Civil Procedure sets, paid through the levying officer', () => {
    const r = seed({ id: 'c4', kind: 'court', stage: 'closed' }, won([row('Redemption money collected')]), '2027-01-10');
    expect(r.t.key).toBe('payoff');
    expect(r.t.produces).toContain('CCP 729.060');
    expect(r.t.produces).toContain('levying officer (usually the sheriff)');
    expect(r.t.produces).not.toMatch(/NRS/);
  });

  it('the rent-wait note and the Analyze line agree on California’s periods', () => {
    expect(rentWaitNote('CA', 'hoa')).toMatch(/redeem for 90 days/);
    expect(rentWaitNote('CA', 'court')).toMatch(/1 year, or 3 months/);
    const hoa = checklistFor({ state: 'CA', county: 'Los Angeles', kind: 'hoa', plan: 'flip' }).flatMap((g) => g.items).find((x) => x.id === 'ca-hoa')!;
    expect(hoa.text).toMatch(/redeemed for 90 days \(Civil Code 5715\)/);
  });

  it('Nevada keeps its own periods (60 days after an HOA sale, 1 year after a sheriff’s sale)', () => {
    const h = seed({ id: 'n1', state: 'NV', county: 'Clark', kind: 'hoa', stage: 'closed' }, won(), '2027-01-10');
    expect(redemptionEnd(h.d, h.p)).toBe('2027-01-30');
    expect(dateGuide(h.d).find((x) => x.what === 'Redemption period ends')!.why).toBe('NRS 116.31166(2) and (3)');
    const c = seed({ id: 'n2', state: 'NV', county: 'Clark', kind: 'court', stage: 'closed' }, won(), '2027-01-10', pick('n2', 'NV', 'court', 'caJudicialPaid'));
    expect(redemptionEnd(c.d, c.p)).toBe('2027-12-01');
    // (Arizona, Utah and Texas HOA sales and a Texas court sale stay outside the certificate-first path; xs1, E1: an Arizona or
    //  Utah court sale gives a certificate of sale first, A.R.S. 12-1286(A), URCP 69B(i).)
    for (const st of ['AZ', 'UT', 'TX'] as const) for (const kind of ['hoa', 'court'] as const) expect(certificateFirst({ state: st, kind }), `${st} ${kind}`).toBe(kind === 'court' && st !== 'TX');
  });
});

const trustee = (more: Row[] = []): Row[] => [row('Bidder registration (if required)'), row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true), row(CA_INTENT_ROW), row(CA_BID_ROW), row('Deed recorded'), ...more];

describe('F2: a California trustee sale’s eligible-bidder windows (Civil Code 2924m)', () => {
  it('dates the 15-day window from the sale day and leads with “isn’t final yet”, in Your next action and the download', () => {
    const r = seed({ id: 't1', kind: 'trustee', stage: 'contract' }, trustee(), '2026-12-05');
    expect(r.t.key).toBe('ca-2924m');
    expect(r.t.label).toContain('your win isn’t final yet');
    expect(r.t.label).toContain('until 5 p.m. on Dec 16, 2026, 15 days after the sale (Civil Code 2924m)');
    expect(buttons(r.t)).toEqual(['It isn’t a home of 1–4 units: this doesn’t apply', 'The trustee says an eligible bidder gave notice: mark it', 'An eligible bidder outbid me: mark it passed']);
    expect(r.next).toBe('Next: Intent-to-bid window ends, in 11 days');
    expect(r.lines).toContain('Dec 16, 2026: Intent-to-bid window ends (worked out from the sale day; confirm it with the trustee) — open');
    // (Without a notice of intent, the 45-day row has no date: it's never a deadline.)
    expect(r.lines.some((x) => /Eligible bid deadline/.test(x))).toBe(false);
    expect(r.dl).toMatch(/NEXT ACTION: If 7 Elm St is a home of 1–4 units, your win isn’t final yet/);
  });

  it('once the 15 days pass it asks for the trustee’s answer: never “overdue”, never “Done (or it no longer applies)”', () => {
    const r = seed({ id: 't2', kind: 'trustee', stage: 'contract' }, trustee(), '2026-12-17');
    expect(r.t.label).toBe('The eligible bidders’ 15-day window for 7 Elm St ended Dec 16, 2026: ask the trustee in writing whether any eligible bidder sent a bid or a notice of intent to bid. If none did, your win stands');
    expect(r.next).toBe('Next: the eligible bidders’ 15-day window ended 1 day ago (Dec 16, 2026): see Your next action.');
    expect(`${r.words} ${r.lines.join(' ')} ${r.dl}`).not.toMatch(/[Oo]verdue|Done \(or it no longer applies\)|the deadline met/);
    // No notice: the win stands, and the steps go on (insurance next).
    const after = press(r, 'No eligible bidder gave notice in time: mark it handled');
    expect(after.t.key).not.toBe('ca-2924m');
    expect(after.p.dates.find((x) => x.what === CA_INTENT_ROW)!.resolved).toBe(true);
    expect(after.p.dates.some((x) => x.what === CA_BID_ROW)).toBe(false);
    // (No notice means no 45-day window: "Add the usual dates that are missing" doesn't offer it back.)
    expect(missingUsualDates(after.d, after.p)).not.toContain(CA_BID_ROW);
    // (A date the reader typed earlier than the law's end counts from the law's end.)
    const typed = seed({ id: 't2b', kind: 'trustee', stage: 'contract' }, trustee().map((x) => (x.what === CA_INTENT_ROW ? { ...x, when: '2026-12-10' } : x)), '2026-12-12');
    expect(typed.next).toBe('Next: Intent-to-bid window ends, in 4 days');
  });

  it('a notice of intent: the 45-day window is dated, then answered, and an outbid win goes to Passed with the bid to get back', () => {
    const r = seed({ id: 't3', kind: 'trustee', stage: 'contract' }, trustee(), '2026-12-10');
    const n = press(r, 'The trustee says an eligible bidder gave notice: mark it', '2026-12-20');
    expect(n.p.dates.some((x) => x.what === CA_NOTICE_ROW && x.resolved)).toBe(true);
    expect(n.t.label).toBe('An eligible bidder gave notice for 7 Elm St, so your win isn’t final until 5 p.m. on Jan 15, 2027, 45 days after the sale: until then that bidder can outbid you (Civil Code 2924m)');
    expect(n.next).toBe('Next: Eligible bid deadline (45 days), in 26 days');
    const out = press(n, 'An eligible bidder outbid me: mark it passed');
    expect(out.d.stage).toBe('passed');
    expect(out.t.key).toBe('bid-back');
    // (calows2, CA9 CC F1: this Dec 2026 sale is under the 2025–2026 text, which sets no return deadline; 2924m(e)'s 30 days start with 2027 sales.)
    // (calows3, C10-F1: whether 2924m(e) reaches a 2026 sale that becomes final in 2027 is unclear, so that part is asterisked.)
    // (calows4, CL11-4: the 2026 deadline note moved out of “You’ll have” into the task’s lead, with the sale’s own date.)
    expect(out.t.label).toContain('ask the trustee in writing when you’ll get it. Your sale was held on Dec 1, 2026, before January 1, 2027, and the law in force then set no deadline for returning a losing bid. A 30-day deadline took effect on January 1, 2027 (Civil Code 2924m(e)), but whether it covers a sale held before then that becomes final on or after that date is unclear*.');
    expect(out.t.produces).toBe('your bid back from the trustee; keep its letter or receipt with the records, and ask an attorney if it doesn’t arrive');
    const back = press(out, 'I got it back: mark it handled');
    expect(back.p.dates.find((x) => x.what === CA_OUTBID_ROW)!.resolved).toBe(true);
    expect(back.t.key).not.toBe('bid-back');
  });

  it('a 45-day date typed without a notice isn’t a deadline; the windows skip a weekend; other states never read these rows', () => {
    const p = { ...EMPTY_PACKET, dates: trustee().map((x) => (x.what === CA_BID_ROW ? { ...x, when: '2026-12-08' } : x)) };
    expect(withCaWindows({ state: 'CA', kind: 'trustee' }, p, 'contract').dates.find((x) => x.what === CA_BID_ROW)!.when).toBe('');
    // (Dec 5, 2026 is a Saturday: 15 days later is Sunday Dec 20, so the window runs to Monday Dec 21.)
    expect(caWindowEnd({ ...EMPTY_PACKET, dates: [row('Sale day', '2026-12-05', true)] }, 15)).toBe('2026-12-21');
    expect(withCaWindows({ state: 'NV', kind: 'trustee' }, p, 'contract')).toBe(p);
    expect(windowEnded(CA_INTENT_ROW, 2, 'trustee', 'NV')).toBeNull();
    expect(windowEnded(CA_INTENT_ROW, 2, 'trustee', 'CA')!.short).toBe('ended 2 days ago');
  });

  it('after the deed: a typed window that passed is never a date task or overdue (cafix2 F3); a 45-day date without a notice is cleared', () => {
    const rows = [row('Sale day', '2026-11-01', true), row('Payment deadline', '2026-11-01', true), row('Deed recorded', '2026-11-20', true), row(CA_INTENT_ROW, '2026-12-08'), row(CA_BID_ROW, '2026-12-16')];
    const r = seed({ id: 't6', kind: 'trustee', stage: 'closed' }, rows, '2026-12-10');
    expect(r.t.key).toBe('first-week');
    expect(r.words).not.toMatch(/eligible bidders’ 15-day window|Intent-to-bid/);
    expect(`${r.words} ${r.lines.join(' ')}`).not.toMatch(/[Oo]verdue|deadline met/);
    expect(r.lines.some((x) => /Eligible bid deadline/.test(x))).toBe(false);
  });

  it('the paid calendar step names the windows', () => {
    const r = seed({ id: 't5', kind: 'trustee', stage: 'contract' }, trustee(), '2026-12-05');
    expect(stageTasks(r.d, 'contract', r.p, r.now).find((t) => t.key === 'dates')!.produces).toContain('the eligible bidders’ windows (15 days after the sale, and 45 if one gave notice) come first');
  });
});

describe('F3: a California tax sale’s seller is the county tax collector', () => {
  it('names the tax collector and its deed, and the owner’s last day to redeem (R&T 3707)', () => {
    expect(sellerName('taxSale', 'CA')).toBe('the county tax collector');
    expect(sellerShort('taxSale', 'CA')).toBe('the county tax collector');
    expect(sellerName('taxSale', 'NV')).toBe('the Treasurer');
    expect(sellerShort('taxSale')).toBe('the Treasurer');
    const d = { state: 'CA', kind: 'taxSale' } as Deal;
    expect(suggestedDates(d)).toEqual(['Bidder registration deadline', 'Sale day', 'Payment deadline', 'Deed or certificate recorded']);
    const sale = dateGuide(d).find((x) => x.what === 'Sale day')!;
    expect(sale.when).toContain('until the close of business on the last business day before the sale starts');
    expect(sale.why).toBe('Revenue and Taxation Code 3707');
    expect(dateGuide(d).find((x) => x.what === 'Deed or certificate recorded')!.when).toContain('the tax collector’s deed');
    const items = checklistFor({ state: 'CA', county: 'Los Angeles', kind: 'taxSale', plan: 'flip' }).flatMap((g) => g.items);
    expect(items.find((x) => x.id === 'ca-tax')!.text).toContain('until the close of business on the last business day before the sale starts (Revenue and Taxation Code 3707)');
    expect(items.find((x) => x.id === 'occupants')!.text).toContain('Ask the county tax collector and your attorney');
    const r = seed({ id: 'x1', kind: 'taxSale', stage: 'contract' }, [row('Sale day', '2026-12-01', true), row('Payment deadline')], '2026-12-01');
    expect(stageTasks(r.d, 'contract', r.p, r.now).find((t) => t.key === 'ev-terms')!.produces).toContain('the tax deed (the tax collector’s deed)');
  });
});

describe('F4: the City of Los Angeles transfer tax', () => {
  it('flags the city’s $2.25 per $500 and measure ULA, only with the area set to the city', () => {
    const la = transferTaxFor('CA', 'Los Angeles', 'Los Angeles');
    expect(la.per500).toBe(0.55);
    expect(la.hint).toContain('enter $2.80 per $500');
    expect(la.hint).toContain('over $5,400,000');
    expect(la.hint).toContain('5.5% at $10,900,000 or more');
    expect(transferTaxFor('CA', 'Los Angeles', null).hint).toBe('County tax: $0.55 per $500. Some cities add their own.');
    expect(transferTaxFor('CA', 'Los Angeles', 'Pasadena').hint).toBe('County tax: $0.55 per $500. Some cities add their own.');
  });
});

describe('F5 and F6: Find Deals and the commercial guide in California', () => {
  it('Fresno’s card doesn’t call its link a tax sale page; California gets HOA, sheriff and IRS lines and its own guides band', () => {
    const fresno = countyOfficeCards('CA', COUNTY_OFFICES['CA/Fresno'])[0];
    expect(fresno.what).not.toContain('The county’s tax sale page');
    expect(fresno.what).toContain('No tax-sale page of its own');
    expect(STATE_SALES.CA.map((x) => x.split(':')[0])).toEqual(['Tax sales', 'Foreclosures', 'HOA sales', 'Sheriff’s (court) sales', 'IRS sales']);
    expect(CA_STATEWIDE_PAGES.map((x) => x.url)).toEqual(['#/playbooks?state=CA', '#/bank-owned', '#/playbooks/cashort']);
    // (A county elsewhere keeps its card as it was.)
    expect(countyOfficeCards('TX', COUNTY_OFFICES['TX/Andrews'])[0].what).toMatch(/^Where the county lists its tax sales/);
  });

  it('with California chosen, the commercial guide link opens California’s guide', () => {
    localStorage.setItem('deedowl.state.v1', 'CA');
    expect(renderToStaticMarkup(createElement(BusinessAssetsPage, {}))).toContain('href="#/playbooks/cacommercial"');
    expect(renderToStaticMarkup(createElement(NoListingsYet, {}))).toContain('href="#/playbooks/cacommercial"');
    localStorage.setItem('deedowl.state.v1', 'NV');
    expect(renderToStaticMarkup(createElement(BusinessAssetsPage, {}))).toContain('href="#/playbooks/commercial"');
    expect(renderToStaticMarkup(createElement(NoListingsYet, {}))).toContain('href="#/playbooks/commercial"');
  });
});

describe('item 7: California’s escrow withholding line', () => {
  it('shows for California, or before a state is chosen, but not in another state', () => {
    const line = (st: 'CA' | 'NV' | 'AZ' | null) => roadmapFor('auction', st).find((s) => s.id === 'exit-sell')!.steps.some((x) => /^In California, escrow may hold back/.test(x));
    expect(line('CA')).toBe(true);
    expect(line(null)).toBe(true);
    expect(line('NV')).toBe(false);
    expect(line('AZ')).toBe(false);
  });
});

describe('round CA-6: 2924m wording and the trustee drill', () => {
  it('the trustee drill names no owner-occupant exception', async () => {
    const { drillById } = await import('../practice/drills');
    const text = JSON.stringify(drillById('trustee-sale-ca'));
    expect(text).not.toMatch(/owner-occupant/);
    expect(text).toMatch(/first deed of trust/);
  });

  it('names the first-lien limit only for a sale from January 1, 2027', () => {
    const y27 = trustee().map((x) => (x.what === 'Sale day' || x.what === 'Payment deadline' ? { ...x, when: '2027-01-08' } : x));
    const r = seed({ id: 't27', kind: 'trustee', stage: 'contract' }, y27, '2027-01-12');
    expect(r.t.label).toMatch(/^If 7 Elm St is a home of 1–4 units sold under a first deed of trust or mortgage, your win isn’t final yet/);
    expect(buttons(r.t)).toContain('It isn’t a 1–4 unit home sold under a first deed of trust or mortgage: this doesn’t apply');
    const r26 = seed({ id: 't26', kind: 'trustee', stage: 'contract' }, trustee(), '2026-12-05');
    expect(r26.t.label).not.toMatch(/first deed of trust/);
    expect(buttons(r26.t)).toContain('It isn’t a home of 1–4 units: this doesn’t apply');
  });
});
