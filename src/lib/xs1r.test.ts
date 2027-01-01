import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import { BeforeYouCommit } from '../components/CalculatorPage';
import { planStepHref, stepHasActions } from '../components/stepFocus';
import appSource from '../App.tsx?raw';
import toolkitSource from '../components/ToolkitPage.tsx?raw';
import learnSource from '../components/LearnPage.tsx?raw';
import dealsSource from '../components/DealsPage.tsx?raw';
import dealPacketSource from '../components/DealPacketPage.tsx?raw';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { AZ_RESCINDED_ROW, EMPTY_PACKET, caRedemption, dealPacketText, loadPacket, nextActionShown, producesLinked, savePacket, type PacketData } from './dealPacket';
import { AZ_LATER, AZ_TURNS, LEARN_HEAD_WORDS, azAnalyzeEnded, certEndNote, dealNextTask, stageHint, stageOf, stageTasks, taskHeadParts, withoutAlso, wonIntro, type PlanTask } from './dealStage';
import { toolkitConfig } from './narrow';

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
const row = (what: string, when = '', resolved = false, who = ''): Row => ({ what, when, who, ...(resolved ? { resolved: true } : {}) });
const COUNTY: Record<string, string> = { NV: 'Clark', CA: 'Los Angeles', AZ: 'Maricopa', UT: 'Salt Lake', TX: 'Harris' };
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string, more: Partial<PacketData> = {}, extra: Record<string, unknown> = {}) => {
  const clock = `${day}T19:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates, ...more });
  const now = new Date(clock); const dd = loadDeals().find((x) => x.id === d.id)!; const p = loadPacket(`analyzed:${d.id}`);
  return { d: dd, p, now, t: dealNextTask(dd, p, now) };
};
// (Vitest empties CSS imports, so the stylesheet is read from disk; node's types aren't in this project's tsconfig.)
const NODE_FS = 'node:fs';
const fsMod = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (u: URL, e: string) => string };
const stylesSource = fsMod.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const html = (state: Deal['state'], saleKind: string, plan: string, id = 's') => parse(renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state, saleKind, dealId: id })).replace(/&nbsp;|\u00a0/g, ' '));
const box = (deal: Partial<Deal> & { state: Deal['state']; kind: Deal['kind'] }, plan: string, dates: Row[] = [], extra: Record<string, unknown> = {}) => { seed({ id: 's', stage: 'passed', ...deal }, dates, '2027-01-08', {}, extra); return html(deal.state, deal.kind, plan); };
const AZ_CT = (sale: string, rec: string, end?: Row) => [row('Sale day', sale, true), row('Payment deadline', sale, true), row('Certificate of sale recorded', rec, true), end ?? row('Redemption period ends')];

// X1r: the XS-17 lows: TOOLS (T17-1, T17-2), CONTENT (CC17-1 … CC17-5) and CLARITY (CL17-1 … CL17-6).
describe('item 1 (T17-2, CC17-3): the offer record box matches what the deal record shows', () => {
  it('passed after owning, with no rescission row: the completed purchase’s papers, not “ended the purchase” (X1r, T17-2)', () => {
    const h = box({ state: 'NV', kind: 'listing', passedFrom: 'owned' }, 'rent', [row('Offer accepted (Day 0)', '2026-10-01', true), row('Closing', '2026-11-01', true)]);
    expect(h.querySelector('h3')?.text).toBe('Check these for the record');
    expect(h.text).toContain('The papers from the completed purchase: the settlement statement and the deed, and, if the sale was later rescinded or set aside, the papers that undid it and any refund of the price.');
    expect(h.text).not.toContain('The papers that ended the purchase');
    expect(stageHint('passed', loadDeals()[0])).toContain('Passed after the purchase was completed.');
  });
  it('passed after owning, with the AZ rescission row: the papers that undid it (X1r, CC17-3)', () => {
    const h = box({ state: 'AZ', kind: 'reo', passedFrom: 'owned' }, 'rent', [row('Offer accepted (Day 0)', '2026-10-01', true), row('Closing', '2026-11-01', true), row(AZ_RESCINDED_ROW, '2026-11-20', true, 'Me')]);
    expect(h.text).toContain('The papers that undid the purchase after it reached its closing: the rescission or settlement, and any refund of the price.');
    expect(stageHint('passed', loadDeals()[0])).toContain('the purchase was undone after it reached its closing');
  });
  it('passed from Under contract: the papers that ended the purchase (X1r, T17-2)', () => {
    const h = box({ state: 'TX', kind: 'listing', passedFrom: 'won' }, 'flip');
    expect(h.text).toContain('The papers that ended the purchase: the cancellation, rescission or settlement, and any refund of the earnest money or price.');
  });
});

describe('item 2 (CC17-1): a California court deal passed after a win, with “No redemption” confirmed', () => {
  it('no Undo, no “before you bid”, no “once you’ve won and paid”: the deed of sale as the record (X1r, CC17-1)', () => {
    const h = box({ state: 'CA', kind: 'court', passedFrom: 'won', plan: 'rent' }, 'rent', [row('Sale day', '2026-12-01', true)], { 'fsf.bid.analyzed-s.v1': { redemptionMonths: 0, redemptionRatePct: 0, redemptionChecked: 1 } });
    expect(caRedemption({ state: 'CA', kind: 'court', id: 's' })).toBe(false);
    expect(h.text).toContain('No owner buy-back: you confirmed in Fix and sell that the notice of sale didn’t say the sale was subject to redemption, so the levying officer gave a deed of sale once the price was paid (CCP 701.660).');
    expect(h.text).not.toMatch(/undo the confirmation|before you bid|once you’ve won and paid|If that’s wrong/);
    expect(h.querySelectorAll('button').length).toBe(0);
  });
});

describe('item 3 (CC17-2, CL17-6): the record boxes speak of the rule that applied, about the deal, with no to-dos', () => {
  /* (X1s, CL18-4: “Rents you collected” is the record's past tense; the live box's present tense stays out) */ const LIVE = /\bYou get (a certificate|the deed)|you must pay|or the sale is void|Rents you collect\b|your money is tied up|you don’t get the deed|from a title search\.|Keep these with its records|keeps the rest/;
  const cases: [string, Partial<Deal> & { state: Deal['state']; kind: Deal['kind'] }, string, string[]][] = [
    ['NV tax sale', { state: 'NV', kind: 'taxSale', passedFrom: 'won' }, 'flip', [/* (X1s, CL18-4: “you”; X1u, CC20-1: “if you paid the price, you also”) */ 'if you paid the price, you also had to pay the city, town or county what was owed within 20 days after the sale, or the sale was void and the Treasurer could keep up to 10% of what you paid (NRS 361.595(6)).']],
    ['NV court', { state: 'NV', kind: 'court', passedFrom: 'owned' }, 'rent', [/* (X1s, CL18-4) */ 'had 1 year after the sheriff’s sale, at your price plus 1% a month', 'You got a certificate of sale first.']],
    ['NV HOA', { state: 'NV', kind: 'hoa', passedFrom: 'won' }, 'flip', [/* (X1s, CC18-2: passed from Won, not marked paid; X1u, CC20-1: with the buy-back price, “If you paid” once) */ 'If you paid, you got a certificate of sale first, and the buy-back price was your price plus 1% a month', 'the United States could redeem for 120 days after the sale, longer than the owner’s 60 days (26 U.S.C. 7425(d)).']],
    ['UT IRS', { state: 'UT', kind: 'irs', passedFrom: 'won' }, 'flip', [/* (X1s, CC18-2, CL18-4; X1t, CL19-1: with no payment on record, the price only “if you paid”) */ /* (X1u, CC20-1) */ 'had 180 days after the IRS sale. If you paid, you got a certificate of sale first, and the buy-back price was your price plus 20% a year, compounded daily (26 U.S.C. 6337(b), 6622).']],
    ['TX tax sale', { state: 'TX', kind: 'taxSale', passedFrom: 'won' }, 'flip', [/* (X1s, CC18-2, CL18-4; X1t, CC19-1: with no payment on record, the purchaser’s deed) */ 'counted from the day the purchaser’s deed was recorded', /* (X1u, CC20-1) */ 'If you paid, you got the deed first, and the buy-back price was']],
    ['TX HOA', { state: 'TX', kind: 'hoa', passedFrom: 'owned' }, 'rent', [/* (X1s, CL18-4) */ 'You got the deed first, but until the period ended you could sell it to no one but a redeeming owner (209.011(c), 82.113(g)).']],
    ['CA trustee', { state: 'CA', kind: 'trustee', passedFrom: 'owned' }, 'rent', ['the sale wasn’t final for 15 days, or up to 45 days if an eligible bidder gave notice of intent to bid, and you didn’t get the deed until then (Civil Code 2924m).' /* (X1s, CL18-4) */]],
    ['AZ court', { state: 'AZ', kind: 'court', passedFrom: 'won' }, 'flip', [`then ${AZ_LATER} could redeem, one after another, in a 5-day turn each.`, /* (X1s, CL18-4, CC18-2; X1t, CL19-1: with no payment on record, inside “If you paid, …”) */ /* (X1u, CC20-1: “If you paid” once, with the buy-back price) */ 'If you paid, you got a certificate of sale first, and the buy-back price was your price plus 8%', 'and rents you collected meanwhile were yours, credited against that price', 'The sheriff’s deed could come only after every period (12-1286).']],
    ['UT court', { state: 'UT', kind: 'court', passedFrom: 'owned' }, 'rent', [/* (X1s, CL18-4) */ 'Rents you collected meanwhile were yours, credited against that price (69C(i))', 'You got a certificate of sale first.']],
    ['CA tax sale', { state: 'CA', kind: 'taxSale', passedFrom: 'won' }, 'flip', ['the owner could redeem only until the close of business on the last business day before the sale started (R&T 3707).']],
  ];
  for (const [name, deal, plan, want] of cases) it(`${name}: past tense, about the deal and its buyer (X1r, CC17-2)`, () => {
    const h = box(deal, plan, [row('Sale day', '2026-12-01', true)]);
    expect(h.querySelector('h3')?.text).toBe('Check these for the record');
    for (const w of want) expect(h.text).toContain(w);
    expect(h.text).not.toMatch(LIVE);
    expect(h.text).toContain('Liens and taxes that survived the sale, from the title search, if one was done.');
  });
  it('“Your records” and the note name the property, with a link to its deal packet (X1r, CL17-6)', () => {
    const h = box({ state: 'AZ', kind: 'lien', plan: 'lien', passedFrom: 'won' }, 'lien');
    expect(h.text).toContain('Your records. Keep these papers with 7 Elm St’s records, and ask your own attorney or tax advisor whether any of them still matters for you.');
    expect(h.text).toContain('These are for the record. 7 Elm St’s deal packet keeps its dates, notes and evidence log: Open 7 Elm St’s deal packet →');
    expect(h.querySelector('p.muted a')?.getAttribute('href')).toBe('#/deals/packet/s');
  });
  it('a deal passed from Researching is unchanged: “Before you commit” and its checks (X1r)', () => {
    const h = box({ state: 'NV', kind: 'taxSale' }, 'flip');
    expect(h.querySelector('h3')?.text).toBe('Before you commit, check these');
    expect(h.text).toContain('Liens and taxes that survive this sale, from a title search.');
    expect(h.text).toContain('you must pay the city, town or county what’s owed within 20 days after the sale, or the sale is void');
  });
});

describe('item 4 (T17-1, CC17-4): Arizona court lines name every period', () => {
  it('the Won stage line, before and after the certificate (X1r, T17-1, CC17-4(a))', () => {
    const a = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract', plan: 'flip' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-05', true), row('Certificate of sale recorded', '2027-01-07', true)], '2027-01-08');
    expect(stageHint('contract', a.d)).toBe('Paid, and the certificate of sale is recorded: the deed comes once every redemption period has ended, if no one redeems: the owner’s, then each later lien creditor’s 5-day turn (A.R.S. 12-1282(C), 12-1286(A)).');
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'contract', plan: 'flip' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-05', true), row('Certificate of sale recorded', '2027-01-07', true)], '2027-01-08');
    expect(stageHint('contract', u.d)).toBe('Paid, and the certificate of sale is recorded: the deed comes once the redemption period ends, if no one redeems.');
  });
  it('the packet note: the owner’s period, ahead or past, and after the press (X1r, CC17-4(b))', () => {
    const before = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned', plan: 'rent' }, AZ_CT('2026-05-04', '2026-05-06'), '2026-08-01');
    expect(certEndNote(before.d, before.now)).toBe(' (the owner’s redemption period ends Nov 4, 2026, then each later lien creditor may redeem in a 5-day turn, A.R.S. 12-1282(C))');
    const after = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned', plan: 'rent' }, AZ_CT('2026-05-04', '2026-05-06'), '2026-12-01');
    expect(certEndNote(after.d, after.now)).toContain('(the owner’s redemption period ended Nov 4, 2026; then each later lien creditor may redeem in a 5-day turn');
    const pressed = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'owned', plan: 'rent' }, AZ_CT('2026-05-04', '2026-05-06', row('Redemption period ends', '2026-11-04', true, 'Me')), '2026-11-12');
    expect(certEndNote(pressed.d, pressed.now)).toBe(' (the owner’s redemption period ended Nov 4, 2026, and you marked that no one redeemed and no later lien creditor still can: the sheriff gives the deed once every redemption period has ended, A.R.S. 12-1286(A))');
    const ut = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'owned', plan: 'rent' }, AZ_CT('2026-05-04', '2026-05-06'), '2026-08-01');
    /* (X1t, Utah owner note: this sale's 180th day, Sat Oct 31, 2026, is a closed day under Utah Code 68-3-7(2)*) */ expect(certEndNote(ut.d, ut.now)).toBe(' (the redemption period runs until Oct 31, 2026, a Saturday, or the next business day, Nov 2, 2026, if Utah Code 68-3-7(2) applies*)');
    expect(dealPacketSource).toContain('You hold a certificate of sale, not the deed yet{/* (X1r, CC17-4(b)) */ certEndNote(deal)}.');
    expect(dealPacketSource).not.toContain('` (the redemption period ends ${prettyDay(beforeDeed(deal))})`');
  });
  it('the packet intro: the sheriff records the certificate, A.R.S. 12-1626(D) (X1r, T17-1)', () => {
    const a = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract' }, [], '2027-01-08');
    expect(wonIntro(a.d)).toBe('You won the bid: pay on time. The sheriff gives you the certificate of sale and records a duplicate of it (A.R.S. 12-1626(C), (D)).');
    const n = seed({ id: 'n', state: 'NV', kind: 'court', stage: 'contract' }, [], '2027-01-08');
    expect(wonIntro(n.d)).toBe('You won the bid: pay and record it on time.');
  });
  it('Analyze after the owner’s end: the owner’s period and the creditors’ turns (X1r, CC17-4(c))', () => {
    expect(azAnalyzeEnded({ state: 'AZ', kind: 'court' }, 'the redemption period ended on Nov 4, 2026: confirm in writing that no one redeemed before you spend on repairs.')).toBe(`the owner’s redemption period ended on Nov 4, 2026; then ${AZ_LATER} may redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)), and the sheriff gives the deed only once every period has ended (12-1286(A)): confirm in writing that no one redeemed and no later lien creditor still can before you spend on repairs.`);
    expect(azAnalyzeEnded({ state: 'UT', kind: 'court' }, 'the redemption period ended on Nov 4, 2026: confirm in writing that no one redeemed before you spend on repairs.')).toBe('the redemption period ended on Nov 4, 2026: confirm in writing that no one redeemed before you spend on repairs.');
    seed({ id: 's', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_CT('2026-05-04', '2026-05-06'), '2026-12-01');
    const h = html('AZ', 'court', 'flip');
    expect(h.text).toContain('the owner’s redemption period ended on Nov 4, 2026; then each later lien creditor');
    expect(h.text).not.toContain('The right to buy it back: the redemption period ended');
  });
});

describe('item 5 (CC17-5): the Arizona deed: the reader holds the duplicate original; the original is recorded (A.R.S. 12-1286(B))', () => {
  it('the date comes from the county recorder’s record, and the stage line says what the reader holds (X1r, CC17-5)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_CT('2026-05-01', '2026-05-05', row('Redemption period ends', '2026-11-02', true, 'Me')), '2026-11-12');
    expect(r.t.key).toBe('deed');
    expect(r.t.produces).toContain('(its date is set to today: change it to the date the original was recorded, from the county recorder’s record or a recorded copy, if different)');
    expect(r.t.produces).not.toContain('recording date on the deed');
    const after = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, [...AZ_CT('2026-05-01', '2026-05-05', row('Redemption period ends', '2026-11-02', true, 'Me')), row('Deed delivered (if no one redeemed)', '2026-11-12', true, 'The sheriff')], '2026-11-12');
    expect(stageHint(stageOf(after.d), after.d)).toMatch(/^You have the deed \(the sheriff’s duplicate original\), and the original is recorded: secure and insure it/);
    const ut = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed', plan: 'flip' }, [...AZ_CT('2025-05-01', '2025-05-05', row('Redemption period ends', '2025-11-02', true, 'Me')), row('Deed delivered (if no one redeemed)', '2026-11-12', true, 'The sheriff')], '2026-11-12');
    expect(stageHint(stageOf(ut.d), ut.d)).toMatch(/^You have the recorded deed:/);
  });
});

describe('item 6 (CL17-1): “Open its step” and “Continue” land on the step’s own button', () => {
  it('the /next sections exist and focus the step’s button (X1r, CL17-1)', () => {
    expect(appSource).toContain('roadmap|backup|next))?$/');
    expect(appSource).toContain('owned|sale-day|next))?$/');
    /* (X1s, CL18-1, CL18-2: a question, or a step with no button of its own, lands on the step's words: My plan's h3, the packet's step paragraph) */
    expect(toolkitSource).toContain("focusStepButton(document.querySelector('.plan-now-plan .plan-now-actions'), now.task, document.querySelector<HTMLElement>('.plan-now-plan .plan-now-task h3') ?? document.getElementById('plan-now-head-plan'))");
    expect(dealPacketSource).toContain("focusStepButton(document.querySelector('.packet-next-actions'), dealNextTask(deal), document.getElementById('packet-next-step'))");
    expect(dealsSource).toContain("stepHasActions(t) ? planStepHref(t.href) : t.href}>Open its step in My plan");
    expect(dealsSource).toContain("stepHasActions(t) ? `#/deals/packet/${d.id}/next` : `#/deals/packet/${d.id}`");
    expect(learnSource).toContain('deal ? stepLinkHref(t) : t.href'); // (X1s, CL18-1: stepLinkHref keeps openDeal and the step's own link)
  });
  it('planStepHref keeps only the property, and stepHasActions reads the step’s buttons (X1r, CL17-1)', () => {
    expect(planStepHref('#/toolkit/roadmap?deal=analyzed%3Ad1&step=a-pay')).toBe('#/toolkit/next?deal=analyzed%3Ad1');
    expect(planStepHref('#/toolkit/roadmap')).toBe('#/toolkit/next');
    expect(planStepHref('#/deals/packet/d1/dates')).toBe('#/toolkit/next');
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Certificate of sale recorded', '2027-01-07', true)], '2027-01-08');
    expect(r.t.key).toBe('record');
    expect(stepHasActions(r.t)).toBe(true);
    expect(stepHasActions({ key: 'x', label: 'Read', produces: '', href: '#/learn', support: [], done: false } as unknown as PlanTask)).toBe(false);
  });
});

describe('item 7 (CL17-2): one name for the Arizona lien creditors, and one hand-over for the deed', () => {
  it('the step texts, Key dates and the download use “later lien creditor” and “5-day turn” (X1r, CL17-2)', () => {
    expect(AZ_TURNS).toBe('each later lien creditor (a creditor whose lien came after the judgment) may then redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C))');
    const days = ['2026-08-01', '2026-11-05', '2026-11-12'];
    for (const day of days) for (const stage of ['closed', 'owned'] as const) {
      const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage, plan: 'flip' }, AZ_CT('2026-05-04', '2026-05-06'), day);
      const all = [stageHint(stage, r.d), ...stageTasks(r.d, stage, r.p, r.now).flatMap((t) => [t.label, t.text ?? '', t.produces]), dealPacketText(r.d, r.p, r.now)].join('\n');
      expect(all).not.toMatch(/junior lien creditor|creditors with junior liens|junior creditors|creditor with a lien later than the judgment|5 days each|5-day periods/);
    }
  });
  it('the deed’s “You’ll have”: hand in the certificate; the sheriff signs, records the original and gives a duplicate (X1r, CL17-2)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_CT('2026-05-01', '2026-05-05', row('Redemption period ends', '2026-11-02', true, 'Me')), '2026-11-12');
    expect(r.t.produces).toMatch(/^the sheriff’s deed\. Once every redemption period has ended, the later lien creditors’ 5-day turns included, you hand the sheriff your original certificate of sale, and the sheriff signs the deed \(A\.R\.S\. 12-1286\(A\)\); within 30 days after signing it, the sheriff records the original with the county recorder and gives you a duplicate original \(A\.R\.S\. 12-1286\(B\)\)\. Keep the duplicate, check the county recorder’s record that the original is recorded, then mark/);
    expect(r.t.produces).not.toContain('The sheriff gives it');
  });
});

describe('item 8 (CL17-3): the certificate step: the press now, then the deed months away', () => {
  for (const [st, kind] of [['AZ', 'court'], ['UT', 'court'], ['NV', 'hoa'], ['NV', 'court']] as const) it(`${st} ${kind}: “Now press …” comes before “The deed comes …” (X1r, CL17-3)`, () => {
    const r = seed({ id: 'c', state: st, kind, stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Certificate of sale recorded', '2027-01-07', true)], '2027-01-08');
    expect(r.t.key).toBe('record');
    const p = r.t.produces;
    expect(p).toMatch(/^the recorded certificate of sale\. Now press “The certificate of sale is recorded: mark it” \(the certificate’s date stays Jan 7, 2027\), and the tasks for the wait appear here\. The deed comes /);
    expect(p).not.toMatch(/\.$/);
    expect(producesLinked(r.t)).toContain('Now, on its step, press “The certificate of sale is recorded: mark it” (the certificate’s date stays Jan 7, 2027), and the tasks for the wait appear there. The deed comes ');
    expect(nextActionShown(r.d, r.p, r.now)).not.toMatch(/\.\./);
  });
  it('not yet ticked: “Then mark the certificate recorded …”, before the deed too (X1r, CL17-3)', () => {
    const r = seed({ id: 'c', state: 'AZ', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-05', true)], '2027-01-08');
    const rec = stageTasks(r.d, 'contract', r.p, r.now).find((t) => t.key === 'record')!;
    expect(rec.produces).toMatch(/^the recorded certificate of sale\. Then mark the certificate recorded \(its date is set to today: change it to the date on the certificate if different\), and the tasks for the wait appear here\. The deed comes once every redemption period has ended/);
  });
});

describe('item 9 (CL17-4): guided Learn: a short heading, and the step’s head under it', () => {
  it('h2 “Your next step”, then the head as an h3 at about body size (X1r, CL17-4)', () => {
    expect(learnSource).toContain('<h2 id="learn-next">Your next step</h2>\n        <h3 className="learn-next-head">{head}</h3>');
    expect(learnSource).not.toContain('Your next step: {head}');
    expect(stylesSource).toContain('.learn-path > h3.learn-next-head { margin: 4px 0 2px; font-size: 1.1rem; line-height: 1.35; }');
    expect(stylesSource).toContain('@media (max-width: 600px) { .learn-path > h3.learn-next-head { font-size: 1rem; } }');
  });
  it('a long head splits shorter on Learn, at its first “: ” outside a parenthesis; nothing is dropped (X1r, CL17-4)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_CT('2026-05-01', '2026-05-05'), '2026-11-04');
    const label = withoutAlso(r.t, r.t.label);
    const [h0] = taskHeadParts(label, r.d.name, r.d.state, r.t.headSplit);
    const [head, rest] = taskHeadParts(label, r.d.name, r.d.state, r.t.headSplit, LEARN_HEAD_WORDS);
    expect(h0).toMatch(/^The owner’s redemption period ended 2 days ago \(Nov 2, 2026, to be safe\*; its last day was Nov 1, 2026\): ask the sheriff’s civil office in writing whether anyone redeemed\.$/);
    expect(head).toBe('The owner’s redemption period ended 2 days ago (Nov 2, 2026, to be safe*; its last day was Nov 1, 2026)');
    expect(rest.startsWith('Ask the sheriff’s civil office in writing whether anyone redeemed.')).toBe(true);
    expect(`${head}: ${rest}`.replace(/: Ask/, ': ask').replace(/\s+/g, ' ')).toBe(label.replace(/\s+/g, ' ').replace(/([^.?!])$/, '$1.'));
    expect(taskHeadParts(label, r.d.name, r.d.state, r.t.headSplit)).toEqual(taskHeadParts(label, r.d.name, r.d.state, r.t.headSplit, 30));
    expect(learnSource).toContain('taskHeadParts(label, deal?.name, deal?.state, t.headSplit, /* (X1r, CL17-4) */ LEARN_HEAD_WORDS)');
  });
});

describe('item 10 (CL17-5): My plan’s “Not sure where to start?” with a property under way', () => {
  const next = { label: 'Tomorrow: Payment deadline for 7 Elm St (who: Me).', href: '#/deals/packet/d1/dates', deal: '7 Elm St' };
  it('its own answer first, suggested for “I’m not sure”, with a reason that fits (X1r, CL17-5)', () => {
    const c = toolkitConfig(next);
    expect(c.questions[0].options[0]).toEqual({ value: 'deal', label: 'Working on 7 Elm St', hint: 'Its next step, from its deal packet' });
    expect(c.questions[0].suggest({})).toEqual({ value: 'deal', why: 'You have 7 Elm St under way, so its own next step comes before general planning.' });
    const r = c.result({ stage: 'deal' });
    expect(r[0]).toEqual({ label: 'Your next step: Tomorrow: Payment deadline for 7 Elm St (who: Me).', href: '#/deals/packet/d1/dates', why: 'The same next step as “Your next step” on this page, for 7 Elm St.' });
    expect(r.length).toBe(3);
  });
  it('“Just starting” keeps the beginner’s places to start, without the property’s step (X1r, CL17-5)', () => {
    const r = toolkitConfig(next).result({ stage: 'start' });
    expect(r.map((x) => x.label)).toEqual(['Your investable cash', 'Your buy box', 'Your investing roadmap']);
    expect(r.some((x) => /site’s order/.test(x.why))).toBe(false);
  });
  it('with no property, as before: “Just starting” leads with the next step in the site’s order (X1r, CL17-5)', () => {
    const c = toolkitConfig({ label: 'Decide what to buy', href: '#/decide' });
    expect(c.questions[0].options.map((o) => o.value)).toEqual(['start', 'looking', 'offer', 'bought']);
    expect(c.questions[0].suggest({}).value).toBe('start');
    expect(c.result({ stage: 'start' })[0]).toEqual({ label: 'Your next step: Decide what to buy', href: '#/decide', why: 'The same next step as “Your next step” on this page, in the site’s order: decide, learn, practice, then line up your team.' });
  });
  it('My plan passes the property’s name, never for a practice analysis (X1r, CL17-5)', () => {
    expect(toolkitSource).toContain("deal: now.deal && !now.deal.practice ? (now.deal.name?.trim() || 'your property') : undefined");
  });
});
