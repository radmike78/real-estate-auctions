import { describe, expect, it, vi } from 'vitest';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import TaskActions from '../components/TaskActions';
import DealPacketPage from '../components/DealPacketPage';
import { BeforeYouCommit } from '../components/CalculatorPage';
import planNextSource from '../components/PlanNext.tsx?raw';
import dealsPageSource from '../components/DealsPage.tsx?raw';
import homeSource from '../components/HomePage.tsx?raw';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { EMPTY_PACKET, dealPacketText, loadPacket, nextAction, nextActionShown, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, fedSaleWords, stageHint, txFedNoSaleDay, txLoanBuyBack, withoutAlso, type PlanTask } from './dealStage';
import { stateNote } from './decide';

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
const QUESTION = { rows: { title: { source: '', checked: '', finding: '', open: 'Is there a federal tax lien?', owner: 'Title company', done: false } }, gate: 'investigate' };
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string, more: Partial<PacketData> = {}, ev = false) => {
  const clock = `${day}T19:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  if (ev) localStorage.setItem('deedowl.evidence.v1', JSON.stringify({ [`analyzed:${deal.id}`]: QUESTION }));
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates, ...more });
  return again(d.id, clock);
};
const again = (id: string, clock: string) => { const now = new Date(clock); const d = loadDeals().find((x) => x.id === id)!; const p = loadPacket(`analyzed:${id}`); return { d, p, now, t: dealNextTask(d, p, now) }; };
const kd = (r: ReturnType<typeof seed>) => (packetSections(r.d, r.p, r.now).find((x) => x.key === 'dates')?.lines ?? []).join('\n');
const press = (task: PlanTask, dealId: string, label: string) => {
  const key = `analyzed:${dealId}`;
  const edit = (f: (p: PacketData) => PacketData) => savePacket(key, f(loadPacket(key)));
  const root = TaskActions({ task, dealId, edit, after: () => {} }) as ReactElement<{ children: ReactNode }>;
  const bs = ([] as ReactNode[]).concat(root.props.children).filter((c): c is ReactElement<{ children: ReactNode; onClick: (e: unknown) => void }> => isValidElement(c));
  const b = bs.find((x) => x.props.children === label);
  expect(b, `no “${label}” button`).toBeTruthy();
  b!.props.onClick({ currentTarget: {} });
};
const ALSO = 'Also: get an answer to “Is there a federal tax lien?” (Title company), then write it under “Title and liens” in the evidence log and tick that area to close the question.';
const ATTY = 'Also: get an answer from your real estate attorney to “Does the lien survive?”, then record it under “Questions for your professionals” in its deal packet.';
const packet = (id: string) => parse(renderToStaticMarkup(createElement(DealPacketPage, { dealId: id })).replace(/&nbsp;|\u00a0/g, ' '));

// X1o: the four LOWs of review round XS-14 in TOOLS (T14-1 … T14-3), CONTENT (CC14-1 … CC14-4) and CLARITY (CL14-1 … CL14-4), plus X1n's owner note 4.
describe('item 1 (CC14-1, CL14-4): Arizona court Key dates: the owner’s period, then the lien creditors’ turns (A.R.S. 12-1282(C))', () => {
  it('the Next line says what the step says, and adds the 5-day turns', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed' }, [row('Sale day', '2026-05-01', true, 'Me'), row('Payment deadline', '2026-05-01', true, 'Me'), row('Certificate of sale recorded', '2026-05-05', true, 'Me'), row('Redemption period ends')], '2026-08-01');
    expect(r.t.label).toContain('The owner’s redemption period runs until Nov 1, 2026, a Sunday (a holiday under Arizona law), or the next business day, Nov 2, 2026, if A.R.S. 1-303 applies*.');
    const line = 'Next: Redemption period ends, in 92 days: the owner’s redemption period runs until Nov 1, 2026, a Sunday (a holiday under Arizona law), or the next business day, Nov 2, 2026, if A.R.S. 1-303 applies*. If the owner doesn’t redeem, each later lien creditor (a creditor whose lien came after the judgment) may then redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)).'; // (X1r, CL17-2: one name)
    expect(kd(r)).toContain(line);
    expect(dealPacketText(r.d, r.p, r.now)).toContain(line);
    expect(kd(r)).not.toContain('someone may still redeem');
  });
  it('Utah keeps one 180-day period for everyone (URCP 69C(d)): its line is unchanged', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, [row('Sale day', '2026-06-01', true, 'Me'), row('Payment deadline', '2026-06-01', true, 'Me'), row('Certificate of sale recorded', '2026-06-03', true, 'Me'), row('Redemption period ends')], '2026-11-27');
    expect(kd(r)).toMatch(/: someone may still redeem until Nov 28, 2026, a Saturday, or the next business day, Nov 30, 2026, if Utah Code 68-3-7\(2\) applies\*\./);
  });
});

describe('items 2 and 4 (CL14-1, CL14-2, T14-2, T14-1): the waiting question is its own paragraph with its own link, and never drops out', () => {
  it('a dated step that leads keeps its own link; the Also comes after it, with “Go to the evidence log”', () => {
    const r = seed({ id: 'c', state: 'CA', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-09', false, 'Me')], '2027-01-08', {}, true);
    expect(r.t.key).toBe('date');
    expect(r.t.also).toMatchObject({ text: ALSO, to: 'evidence', area: 'Title and liens' }); // (X1p, CC15-3: `also` also keeps the step's own words)
    expect(r.t.label).toBe(`Tomorrow: Payment deadline for 7 Elm St (who: Me). ${ALSO}`);
    expect(withoutAlso(r.t, r.t.label)).toBe('Tomorrow: Payment deadline for 7 Elm St (who: Me).');
    const html = packet('c'); const box = html.querySelector('.packet-next')!;
    const step = box.querySelector('p[aria-live]')!; const also = box.querySelector('.packet-next-also')!;
    expect(step.text).not.toContain('Also:');
    expect(step.text).toMatch(/^Tomorrow: Payment deadline for 7 Elm St \(who: Me\)\..*Go to Key dates ↓$/);
    expect(also.text).toBe(`${ALSO} Go to the evidence log ↓`);
    expect(box.innerHTML.indexOf('Go to Key dates')).toBeLessThan(box.innerHTML.indexOf('packet-next-also'));
    // (the download keeps one line, as before)
    expect(dealPacketText(r.d, r.p, r.now)).toContain(`NEXT ACTION: Tomorrow: Payment deadline for 7 Elm St (who: Me). ${ALSO}`);
    expect(nextAction(r.d, r.p, r.now).text).toContain(ALSO);
    expect(nextActionShown(r.d, r.p, r.now)).not.toContain('Also:');
  });
  it('a professional’s question: “Record their answer”, and “below” on the packet', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-09', false, 'Me')], '2027-01-08', { qa: [{ role: 'attorney', q: 'Does the lien survive?', a: '', on: '' }] });
    expect(r.t.also).toMatchObject({ text: ATTY, to: 'pros' }); // (X1p, CC15-3)
    const also = packet('a').querySelector('.packet-next-also')!;
    expect(also.text).toBe('Also: get an answer from your real estate attorney to “Does the lien survive?”, then record it under “Questions for your professionals” below. Record their answer ↓');
  });
  it('Home, My plan and My deals show it as its own paragraph with a link to the packet’s section', () => {
    expect(planNextSource).toContain('taskHeadParts(withoutAlso(task, task.label)');
    // (X1p, CL15-2: both through AlsoNote, which names the deal packet once, in its link; CL15-4: My deals names no button it doesn't show)
    expect(planNextSource).toContain('deal && task.also && <AlsoNote also={task.also} dealId={deal.id} />');
    expect(dealsPageSource).toContain('nextActionShown(d, undefined, undefined, undefined, true)'); // (X1q, CL16-3: the button named on its step)
    expect(dealsPageSource).toContain('<AlsoNote also={t.also} dealId={d.id} className="deal-next-also" />');
    expect(homeSource).toContain('taskHeadParts(withoutAlso(plan.task, plan.task.label)');
  });
  it('T14-1: Nevada, paid, then “Yes, there’s an SID affidavit”: the dated SID payoff row leads with the Also', () => {
    const s = seed({ id: 'n', state: 'NV', kind: 'taxSale', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-05', true, 'Me')], '2027-01-08', { qa: [{ role: 'attorney', q: 'Does the lien survive?', a: '', on: '' }] });
    expect(s.t.key).toBe('sid-affidavit');
    expect(s.t.label.endsWith(ATTY)).toBe(true);
    press(s.t, 'n', 'Yes, there’s an SID affidavit: I’ll pay it by Jan 25, 2027');
    const a = again('n', '2027-01-08T19:00:00Z');
    expect(a.t.key).toBe('date');
    expect(a.t.label).toBe(`In 17 days: SID certificate payoff (affidavit filed) for 7 Elm St (who: Me). Pay it to the city, town or county that filed the affidavit by Jan 25, 2027, 20 days after the sale, or the sale is void (NRS 361.595(6)). ${ATTY}`);
    expect(kd(a)).toContain('Next: the SID certificate payoff (see Your next action).');
    expect(dealPacketText(a.d, a.p, a.now)).toContain(`(NRS 361.595(6)). ${ATTY}`);
  });
  it('T14-1: California, paid: the 2924m step leads with the Also', () => {
    const r = seed({ id: 'c', state: 'CA', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-05', true, 'Me')], '2027-01-08', {}, true);
    expect(r.t.key).toBe('ca-2924m');
    expect(r.t.label).toMatch(/15 days after the sale \(Civil Code 2924m\)\. Also: get an answer to “Is there a federal tax lien\?” \(Title company\)/);
    expect(r.t.also?.to).toBe('evidence');
  });
  it('once nothing outranks it, the question leads on its own (no Also); a step that already names it keeps it once', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-05', true, 'Me')], '2027-01-08', {}, true);
    expect(r.t.key).toBe('open'); expect(r.t.also).toBeUndefined();
    expect((r.t.label.match(/Is there a federal tax lien\?/g) ?? []).length).toBe(1);
  });
  it('a passed deal carries no Also', () => {
    const r = seed({ id: 'p', state: 'UT', kind: 'trustee', stage: 'passed' }, [row('Sale day', '2027-01-05', true)], '2027-01-08', {}, true);
    expect(r.t.label).not.toContain('Also: get an answer');
  });
});

describe('item 3 (CC14-2): professional titles keep their casing', () => {
  it('“your CPA or tax advisor”, “your eviction attorney or service”, in the Also and in the older step', () => {
    const r = seed({ id: 'n', state: 'NV', kind: 'taxSale', stage: 'contract' }, [row('Sale day', '2027-01-05', true)], '2027-01-08', { qa: [{ role: 'cpa', q: 'How is this taxed?', a: '', on: '' }] });
    expect(r.t.label).toContain('(NRS 361.595(6)). Also: get an answer from your CPA or tax advisor to “How is this taxed?”, then record it under “Questions for your professionals” in its deal packet.');
    const e = seed({ id: 'a', state: 'AZ', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true)], '2027-01-08', { qa: [{ role: 'eviction', q: 'Can I remove the occupant?', a: '', on: '' }] });
    expect(e.t.label).toContain('Also: get an answer from your eviction attorney or service to “Can I remove the occupant?”');
    const q = seed({ id: 'q', state: 'NV', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-05', true, 'Me')], '2027-01-08', { qa: [{ role: 'cpa', q: 'How is this taxed?', a: '', on: '' }] });
    expect(q.t.key).toBe('qa-wait');
    expect(q.t.label).toBe('Get an answer from your CPA or tax advisor: How is this taxed?');
    const t = seed({ id: 't', state: 'NV', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-05', true, 'Me')], '2027-01-08', { qa: [{ role: 'title', q: 'Will you insure it?', a: '', on: '' }] });
    expect(t.t.label).toBe('Get an answer from your title and escrow company: Will you insure it?');
  });
});

describe('item 5 (CC14-3, T14-3): a Texas trustee deal passed before it was won reads as before the sale', () => {
  const at = (deal: Partial<Deal>, rows: Row[] = []) => { seed({ id: 's', state: 'TX', kind: 'trustee', stage: 'passed', ...deal }, rows, '2026-12-20'); return parse(renderToStaticMarkup(createElement(BeforeYouCommit, { plan: 'flip', state: 'TX', saleKind: 'trustee', dealId: 's' }))).querySelectorAll('li').map((x) => x.text); };
  it('no win on record (passed from researching or an offer): “Ask the trustee…”, “can redeem”', () => {
    const lis = at({});
    expect(lis.find((x) => x.startsWith('No owner buy-back'))).toMatch(/Ask the trustee or your attorney whether this sale is one\.$/);
    expect(lis.find((x) => x.startsWith('A federal tax lien'))).toBe('A federal tax lien (the United States’ right to redeem): If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale, or possibly longer* if this sale turns out to be a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period.');
  });
  it('passed after a win (passedFrom won or owned): the after-the-sale words stay', () => {
    for (const from of ['won', 'owned'] as const) {
      seed({ id: 's', state: 'TX', kind: 'trustee', stage: 'passed', passedFrom: from }, [], '2026-12-20');
      expect(txLoanBuyBack({ id: 's', state: 'TX' }), from).toMatch(/Your title company or your attorney can tell you whether it was one\.$/);
      expect(txFedNoSaleDay({ id: 's', state: 'TX' }), from).toContain('can still redeem for 120 days after the sale');
    }
  });
});

describe('item 6 (CL14-3): the federal point’s reference back is a sentence of its own', () => {
  it('every version: no “whose own period is above”; each sentence 50 words or fewer', () => {
    const outs: string[] = [];
    for (const [stage, day] of [['researching', '2026-12-10'], ['contract', '2026-12-20'], ['closed', '2027-05-01']] as const) { const r = seed({ id: 's', state: 'TX', kind: 'trustee', stage }, [row('Sale day', '2026-12-18', stage !== 'researching')], day); outs.push(fedSaleWords(r.d, r.now)); }
    for (const stage of ['researching', 'closed'] as const) { seed({ id: 's', state: 'TX', kind: 'trustee', stage }, [], '2026-12-20'); outs.push(txFedNoSaleDay({ id: 's', state: 'TX' })); }
    for (const o of outs) {
      expect(o).not.toContain('whose own period');
      expect(o).toContain('property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period.');
      for (const sent of o.trim().split(/(?<=[.])\s+(?=[A-Z])/)) expect(sent.split(/\s+/).length, sent.slice(0, 40)).toBeLessThanOrEqual(50);
    }
    expect(outs[0]).toBe(' If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale, or possibly longer* if this sale turns out to be a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period. If the sale goes ahead on Dec 18, 2026, the 120 days end Apr 17, 2027.');
    expect(outs[2]).toMatch(/foreclosure’s own period\. The 120 days have passed\.$/);
  });
});

describe('item 7 (CC14-4): the strategy page asterisks the Texas mortgage-foreclosure “no buy-back”, as Analyze does', () => {
  it('“no owner buy-back right*”', () => {
    const n = stateNote('auction', 'TX');
    expect(n).toContain('Trustee auctions after a mortgage foreclosure have no owner buy-back right*; a property tax loan foreclosure does (Tax Code 32.06(k), (k-1)).');
  });
});

describe('item 8 (X1n owner note 4): a deed or certificate marked recorded before the payment: every pointer names that step', () => {
  const CASES: [Deal['state'], Deal['kind'], string, string][] = [['AZ', 'trustee', 'Deed recorded', 'deed'], ['NV', 'court', 'Certificate of sale recorded', 'certificate of sale'], ['UT', 'irs', 'Certificate of sale received', 'certificate of sale'], ['TX', 'taxSale', 'Deed or certificate recorded', 'deed'], ['CA', 'trustee', 'Deed recorded', 'deed']];
  for (const [st, kind, rec, noun] of CASES) it(`${st} ${kind}: Key dates, the stage line and the packet’s opening line`, () => {
    const r = seed({ id: 'r', state: st, kind, stage: 'contract' }, [row('Sale day', '2027-01-05', true), row(rec, '2027-01-07', true)], '2027-01-08');
    expect(r.t.key).toBe('record');
    expect(r.t.label).toMatch(/: mark it to go on to the next tasks$/);
    // (X1p, CL15-4: the row is "ticked", the button is named, and no payment worry without a step)
    const btn = r.t.advance!.label;
    expect(kd(r)).toContain(`Next: the ${noun}’s row in Key dates is ticked: press “${btn}” in Your next action to go on.`);
    expect(kd(r)).not.toMatch(/Next: the payment/);
    expect(stageHint('contract', r.d)).toBe(`The ${noun}’s row in Key dates is ticked: press “${btn}” in Your next action to go on.`);
    expect(dealPacketText(r.d, r.p, r.now)).toContain(`Next: the ${noun}’s row in Key dates is ticked: choose “${btn}” in NEXT ACTION above to go on.`);
    expect(packet('r').text).toContain(`You won the bid, and the ${noun}’s row in Key dates is ticked: see Your next action to go on.`);
  });
  it('nothing else changes: with no recorded row, the payment pointers stay; once paid, the paid line stays', () => {
    const u = seed({ id: 'u', state: 'AZ', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true)], '2027-01-08');
    expect(u.t.key).toBe('ev-terms');
    expect(kd(u)).toContain('Next: the payment, until you mark it paid (see Your next action).');
    expect(stageHint('contract', u.d)).toBe('Nothing is marked paid yet: see Your next action about the payment.');
    const p = seed({ id: 'p', state: 'AZ', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-05', true, 'Me'), row('Deed recorded', '2027-01-07', true)], '2027-01-08');
    expect(stageHint('contract', p.d)).toBe('The deed is recorded: mark it in this stage’s tasks to go on.');
    // (no stored change: the packet's rows are as seeded)
    expect(loadPacket('analyzed:p').dates.map((x) => x.what)).toEqual(['Sale day', 'Payment deadline', 'Deed recorded']);
  });
});
