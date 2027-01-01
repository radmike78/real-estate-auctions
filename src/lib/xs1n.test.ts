import { describe, expect, it, vi } from 'vitest';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import TaskActions from '../components/TaskActions';
import DealPacketPage from '../components/DealPacketPage';
import { BeforeYouCommit } from '../components/CalculatorPage';
import planNextSource from '../components/PlanNext.tsx?raw';
import packetPageSource from '../components/DealPacketPage.tsx?raw';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { EMPTY_PACKET, RESCIND_SETTLED_ROW, AZ_LAND_ROW, AZ_LAND_CAME_ROW, dealPacketText, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, fedSaleWords, handOffNote, stageHint, stageOf, txFedNoSaleDay, txLoanBuyBack, type PlanTask } from './dealStage';
import { stateNote } from './decide';
import { TX_HOMEOWNER_DEADLINES } from './states/texas';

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
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string, more: Partial<PacketData> = {}, others: Deal[] = [], ev = false) => {
  const clock = `${day}T19:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  if (ev) localStorage.setItem('deedowl.evidence.v1', JSON.stringify({ [`analyzed:${deal.id}`]: QUESTION }));
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d, ...others]);
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates, ...more });
  return again(d.id, clock);
};
const again = (id: string, clock: string) => { const now = new Date(clock); const d = loadDeals().find((x) => x.id === id)!; const p = loadPacket(`analyzed:${id}`); return { d, p, now, t: dealNextTask(d, p, now) }; };
const kd = (r: ReturnType<typeof seed>) => (packetSections(r.d, r.p, r.now).find((x) => x.key === 'dates')?.lines ?? []).join('\n');
const evLines = (r: ReturnType<typeof seed>) => (packetSections(r.d, r.p, r.now).find((x) => x.key === 'evidence')?.lines ?? []).join('\n');
const press = (task: PlanTask, dealId: string, label: string) => {
  const key = `analyzed:${dealId}`;
  const edit = (f: (p: PacketData) => PacketData) => savePacket(key, f(loadPacket(key)));
  const root = TaskActions({ task, dealId, edit, after: () => {} }) as ReactElement<{ children: ReactNode }>;
  const bs = ([] as ReactNode[]).concat(root.props.children).filter((c): c is ReactElement<{ children: ReactNode; onClick: (e: unknown) => void }> => isValidElement(c));
  const b = bs.find((x) => x.props.children === label);
  expect(b, `no “${label}” button`).toBeTruthy();
  b!.props.onClick({ currentTarget: {} });
};
const words = (s: string) => s.trim().split(/\s+/).length;
const ALSO = 'Also: get an answer to “Is there a federal tax lien?” (Title company), then write it under “Title and liens” in the evidence log and tick that area to close the question.';

// X1n: the MED of round XS-13 (T13-1) and its six LOWs (CC13-1 … CC13-3, CL13-1 … CL13-3), plus the owner note on the packet's intro line.
describe('item 1 (T13-1): a won sale not yet paid: the payment step leads; an open question comes after it', () => {
  const REACH: [Deal['state'], Deal['kind']][] = [['NV', 'taxSale'], ['NV', 'trustee'], ['AZ', 'trustee'], ['UT', 'trustee'], ['CA', 'trustee'], ['TX', 'trustee'], ['AZ', 'court'], ['TX', 'taxSale'], ['NV', 'hoa'], ['NV', 'lien'], ['CA', 'court'], ['UT', 'court'], ['CA', 'irs']];
  const won = (st: Deal['state'], k: Deal['kind'], rows: Row[] = [], ev = true, more: Partial<PacketData> = {}) => { return seed({ id: 'q', state: st, kind: k, stage: 'contract' }, [row('Sale day', '2027-01-05', true), ...rows], '2027-01-08', more, [], ev); };
  it('every reach: the payment step, with its buttons, leads; the question is its “Also”; Key dates and the stage line agree', () => {
    for (const [st, k] of REACH) {
      const bare = won(st, k, [], false);
      const r = won(st, k);
      expect(r.t.key, `${st} ${k}`).toBe(bare.t.key);
      expect(r.t.key, `${st} ${k}`).not.toBe('open');
      expect(r.t.label.startsWith(bare.t.label.replace(/[.]$/, '')), `${st} ${k}`).toBe(true);
      expect(r.t.label.endsWith(` ${k === 'lien' ? ALSO.replace('Title and liens', 'Title and other liens') : ALSO}`), `${st} ${k}`).toBe(true);
      expect(r.t.tick?.label, `${st} ${k}`).toMatch(/^I paid/);
      expect(kd(r), `${st} ${k}`).toMatch(/^Next: the payment.*\(see Your next action\)\.$/m);
      expect(stageHint(stageOf(r.d), r.d), `${st} ${k}`).toBe(st === 'NV' && k === 'lien' ? 'You were picked: answer the payment question next.' : /* (X1u, CL20-1: an Arizona sheriff's sale on Jan 8 is inside its 5 working days, to Jan 12) */ st === 'AZ' && k === 'court' ? 'The payment deadline is running: 5 working days after the sale (Jan 12, 2027*), unless the sheriff agrees in writing to more time (A.R.S. 12-1624). Then wait for the sheriff’s certificate of sale.' : 'Nothing is marked paid yet: see Your next action about the payment.');
      // (never dropped: the evidence log still lists it, and the download carries both)
      expect(evLines(r)).toMatch(/Open \(Title and (other )?liens\): Is there a federal tax lien\?/);
      expect(dealPacketText(r.d, r.p, r.now)).toContain(`NEXT ACTION: ${r.t.label.slice(0, 40)}`);
      expect(dealPacketText(r.d, r.p, r.now)).toContain(r.t.label.slice(r.t.label.indexOf(' Also: ')));
    }
  });
  it('Nevada tax sale (the seed: a dated Payment deadline row): the payment step and its SID question lead; pressed through payment, the SID step leads, still with its “Also”', () => {
    const r = won('NV', 'taxSale', [row('Payment deadline', '2027-01-09', false, 'Me')]);
    expect(r.t.key).toBe('ev-terms');
    expect(r.t.label).toMatch(/^Did you pay for 7 Elm St\? Clark County’s payment was due by 1:00 p\.m\./);
    expect(r.t.label).toContain('Now, ask the Treasurer whether a special improvement district (SID) affidavit was filed. If one was, enter the SID payoff in Key dates and pay it by Jan 25, 2027, or the sale is void (NRS 361.595(6)).');
    expect(r.t.label.endsWith(ALSO)).toBe(true);
    expect(kd(r)).toContain('Next: the payment, and the SID payoff question that comes with it (see Your next action).');
    const before = loadPacket('analyzed:q').dates.map((x) => ({ ...x }));
    press(r.t, 'q', 'I paid the winning bid: mark it handled');
    const p1 = again('q', '2027-01-08T19:00:00Z');
    expect(loadPacket('analyzed:q').dates.length).toBe(before.length); // (it ticks the row; nothing renamed or lost)
    expect(p1.t.key).not.toBe('open');
    expect(p1.t.label).toMatch(/SID/);
    expect(p1.t.label.endsWith(ALSO)).toBe(true);
    expect(kd(p1)).toMatch(/^Next: .*(SID|special improvement district).*\(see Your next action\)\.$/m);
    press(p1.t, 'q', 'The Treasurer confirmed no SID affidavit');
    // (the SID question answered: nothing time-critical is left, so the question leads again)
    const p2 = again('q', '2027-01-08T19:00:00Z');
    expect(p2.t.key).toBe('open');
    expect(p2.t.label).toMatch(/^Get an answer to: Is there a federal tax lien\? \(Title company\)\./);
    expect(kd(p2)).not.toMatch(/Your next action/);
  });
  it('a dated Payment deadline step keeps leading, now with the “Also”; a professional’s question waits the same way', () => {
    const r = won('AZ', 'trustee', [row('Payment deadline', '2027-01-09', false, 'Me')]);
    expect(r.t.label).toBe(`Tomorrow: Payment deadline for 7 Elm St (who: Me). ${ALSO}`);
    const q = won('TX', 'trustee', [], false, { qa: [{ role: 'attorney', q: 'Does the lien survive?', a: '', on: '' }] as PacketData['qa'] });
    expect(q.t.key).toBe('ev-terms');
    expect(q.t.label).toMatch(/ Also: get an answer from your [a-z ]+ to “Does the lien survive\?”, then record it under “Questions for your professionals” in its deal packet\.$/);
    expect(kd(q)).toContain('Next: the payment, until you mark it paid (see Your next action).');
  });
  it('once paid, or on an offer, the question leads as before; no Key dates line or stage line points at Your next action then', () => {
    const paid = won('UT', 'trustee', [row('Payment deadline', '2027-01-05', true, 'Me')]);
    expect(paid.t.key).toBe('open');
    expect(kd(paid)).not.toMatch(/Your next action/);
    const offer = seed({ id: 'o', state: 'AZ', kind: 'listing', stage: 'researching' }, [], '2027-01-08', {}, [], true);
    expect(offer.t.key).toBe('open');
  });
  it('a Nevada tax sale at Deed recorded with its SID payoff still due: the payoff leads, the professional’s question after it', () => {
    const rows = [row('Sale day', '2027-02-07', true, 'The seller'), row('Treasurer’s deed recorded', '2027-02-13'), row('SID certificate payoff (if the Treasurer has an SID affidavit for the parcel)', '2027-02-03')];
    const q = seed({ id: 's', state: 'NV', kind: 'taxSale', stage: 'closed' }, rows, '2027-02-13', { qa: [{ role: 'attorney', q: 'Does the lien survive?', a: '', on: '' }] as PacketData['qa'] });
    const bare = seed({ id: 's', state: 'NV', kind: 'taxSale', stage: 'closed' }, rows, '2027-02-13');
    expect(bare.t.key).toBe('sid-pay');
    expect(q.t.key).toBe('sid-pay');
    expect(q.t.label.startsWith(bare.t.label.replace(/[.]$/, ''))).toBe(true);
    expect(q.t.label).toMatch(/Also: get an answer from your [a-z ]+ to “Does the lien survive\?”/);
    expect(q.t.label).toMatch(/[.!?][”)]* Also: /); // (the step's sentence ends before the “Also”, even one ending on “(NRS 361.595(6))”)
    expect(q.t.label).not.toMatch(/\) Also: /);
    expect(kd(q)).toMatch(/^Next: .*SID certificate payoff.*\(see Your next action\)/m);
  });
});

describe('item 2 (CC13-1): Arizona court sale, a closed-day end: the owner’s period, not "someone may still redeem"', () => {
  it('the step says the owner’s redemption period runs until then (lien creditors’ turns come after, A.R.S. 12-1282(C))', () => {
    const r = seed({ id: 'z', state: 'AZ', kind: 'court', stage: 'closed' }, [row('Sale day', '2026-05-01', true), row('Payment deadline', '2026-05-01', true), row('Certificate of sale recorded', '2026-05-05', true)], '2026-08-01');
    expect(r.t.label).toContain(' The owner’s redemption period runs until Nov 1, 2026, a Sunday (a holiday under Arizona law), or the next business day, Nov 2, 2026, if A.R.S. 1-303 applies*.');
    expect(r.t.label).not.toContain('Someone may still redeem it until');
    expect(r.t.advance2?.label).toBe('Someone redeemed it: collect the payoff');
  });
});

describe('items 3 and 5 (CC13-2, CL13-1): Texas trustee on Analyze', () => {
  const at = (stage: Deal['stage'], day: string, rows: Row[]) => { seed({ id: 's', state: 'TX', kind: 'trustee', stage }, rows, day); return parse(renderToStaticMarkup(createElement(BeforeYouCommit, { plan: 'flip', state: 'TX', saleKind: 'trustee', dealId: 's' }))).querySelectorAll('li').map((x) => x.text); };
  const LOAN = 'though a property tax loan foreclosure has one: 180 days after the purchaser’s deed is filed, or 2 years for a residence homestead, land designated for agricultural use or a mineral interest (Tax Code 32.06(k), (k-1)).';
  it('no Sale day: worded by the stage (before the sale: “is one”, ask the trustee; after: “was one”, title company)', () => {
    const pre = at('researching', '2026-12-10', []);
    expect(pre).toContain(`No owner buy-back after a Texas mortgage foreclosure*, ${LOAN} Ask the trustee or your attorney whether this sale is one.`);
    expect(pre).toContain('A federal tax lien (the United States’ right to redeem): If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale, or possibly longer* if this sale turns out to be a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period.'); // (X1o, CL14-3: the reference back as its own sentence)
    for (const stage of ['contract', 'closed', 'owned'] as Deal['stage'][]) {
      const post = at(stage, '2026-12-20', []);
      expect(post, stage).toContain(`No owner buy-back after a Texas mortgage foreclosure*, ${LOAN} Your title company or your attorney can tell you whether it was one.`);
      expect(post, stage).toContain('A federal tax lien (the United States’ right to redeem): If the sale wiped out a junior federal tax lien, the United States can still redeem for 120 days after the sale, or possibly longer* if this sale was a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period.'); // (X1o, CL14-3: the reference back as its own sentence)
    }
    expect(txFedNoSaleDay({})).toContain('can redeem for 120 days after the sale'); // (no saved deal: before)
  });
  it('a Sale day: the first point carries the owner’s period and who can tell; the federal point refers back, each sentence 50 words or fewer', () => {
    for (const [stage, day, end] of [['researching', '2026-12-10', 'Ask the trustee or your attorney whether this sale is one.'], ['closed', '2026-12-20', 'Your title company or your attorney can tell you whether it was one.'], ['owned', '2027-05-01', 'Your title company or your attorney can tell you whether it was one and, if it was, whether that period has ended.']] as [Deal['stage'], string, string][]) {
      const lis = at(stage, day, [row('Sale day', '2026-12-18', stage !== 'researching')]);
      const i = lis.findIndex((x) => x.startsWith('No owner buy-back after a Texas mortgage foreclosure*'));
      expect(lis[i], stage).toBe(`No owner buy-back after a Texas mortgage foreclosure*, ${LOAN} ${end}`);
      expect(lis[i + 1]).toMatch(/^The 15-day rescission:/);
      expect(lis[i + 2]).toMatch(/^A federal tax lien \(the United States’ right to redeem\): .*property tax loan foreclosure \(26 U\.S\.C\. 7425\(d\)\(1\)\)\. The owner buy-back point above gives that foreclosure’s own period\./); // (X1o, CL14-3: the reference back as its own sentence)
      expect(lis[i + 2]).not.toMatch(/180 days|2 years|Ask the trustee|title company/);
      expect(words(lis[i + 2]), stage).toBeLessThanOrEqual(75); // (X1o, CL14-3: the reference back is its own sentence, 5 words longer; each sentence stays 50 words or fewer)
      for (const x of lis.slice(i, i + 3)) for (const sent of x.split(/(?<=[.:])\s+(?=[A-Z])/)) expect(words(sent), sent.slice(0, 50)).toBeLessThanOrEqual(50);
    }
    const r = seed({ id: 's', state: 'TX', kind: 'trustee', stage: 'researching' }, [row('Sale day', '2026-12-18')], '2026-12-10');
    expect(fedSaleWords(r.d, r.now)).toBe(' If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale, or possibly longer* if this sale turns out to be a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period. If the sale goes ahead on Dec 18, 2026, the 120 days end Apr 17, 2027.'); // (X1o, CL14-3: the reference back as its own sentence)
    expect(txLoanBuyBack(r.d, r.now)).toBe(`${LOAN} Ask the trustee or your attorney whether this sale is one.`);
  });
});

describe('item 4 (CC13-3): Texas tax-sale redemption in the statute’s words (Tax Code 34.21(a), (e))', () => {
  it('Decide and the Texas homeowner line say “residence homestead, land designated for agricultural use or a mineral interest”', () => {
    const decide = stateNote('auction', 'TX') ?? '';
    expect(decide).toContain('For a residence homestead, land designated for agricultural use or a mineral interest, the owner has 2 years');
    expect(decide).not.toContain('agricultural land');
    const line = TX_HOMEOWNER_DEADLINES.find((x) => x.topic === 'Buying back after a tax sale')?.text ?? '';
    expect(line).toContain('premium: for a residence homestead, land designated for agricultural use or a mineral interest, 25% in the first year or 50% in the second');
    expect(line).not.toContain('agricultural land');
  });
});

describe('item 6 (CL13-2): the passed note once the settlement papers are marked kept', () => {
  it('before the tick it asks; after it, it says you noted that you kept them', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'listing', stage: 'closed' }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), row('Inspection period ends', '2026-12-12', true), row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_CAME_ROW, '2027-02-01', false, 'Me')], '2027-01-31');
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    const f = again('a', '2027-02-02T19:00:00Z');
    press(f.t, 'a', 'Purchase undone: mark the deal passed');
    const n = again('a', '2027-02-10T19:00:00Z');
    expect(stageHint('passed', n.d)).toBe('Passed: the purchase was undone after it reached its closing. Keep the papers that settled it with its records. Find your next property when you’re ready.');
    const rows = loadPacket('analyzed:a').dates.length;
    press(n.t, 'a', 'Kept with its records: mark it handled');
    expect(loadPacket('analyzed:a').dates.filter((x) => x.what === RESCIND_SETTLED_ROW)).toHaveLength(1);
    expect(loadPacket('analyzed:a').dates.length).toBe(rows + 1);
    const k = again('a', '2027-02-10T19:00:00Z');
    expect(stageHint('passed', k.d)).toBe('Passed: the purchase was undone after it reached its closing, and you noted that you kept the papers that settled it. Find your next property when you’re ready.');
  });
});

describe('item 7 (CL13-3): the passed note’s “its deal packet” is a link', () => {
  it('the note text is unchanged; Home and My plan link those words to the passed deal’s packet', () => {
    const other = { id: 'o2', name: '9 Oak Ave', state: 'AZ', county: 'Maricopa', kind: 'listing', plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', stage: 'researching', countyChosen: true, locationConfirmed: true } as Deal;
    const r = seed({ id: 'a', state: 'AZ', kind: 'listing', stage: 'closed' }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), row('Inspection period ends', '2026-12-12', true), row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_CAME_ROW, '2027-02-01', false, 'Me')], '2027-01-31', {}, [other]);
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    const f = again('a', '2027-02-02T19:00:00Z');
    press(f.t, 'a', 'Purchase undone: mark the deal passed');
    const n = again('a', '2027-02-02T19:00:00Z');
    expect(handOffNote(n.d, other)).toBe('You marked 7 Elm St passed. Its last step is still in its deal packet. Next: 9 Oak Ave.');
    expect(planNextSource).toContain("const k = 'Its last step is still in its deal packet.'");
    expect(planNextSource).toContain('Its last step is still in <a href={`#/deals/packet/${noteDeal}`}>its deal packet</a>.');
  });
});

describe('item 8 (owner note): the packet’s older intro line points below, where Your next action is', () => {
  it('“Key dates: Your next action below says what it still needs.” sits above Your next action', () => {
    seed({ id: 'n', state: 'NV', kind: 'trustee', stage: 'closed' }, [row('Sale day', '2026-03-01', true), row('Payment deadline', '2026-03-01', true), row('Deed recorded', '2026-03-05', true), row('Redemption period ends', '2026-09-28')], '2026-10-01');
    const html = renderToStaticMarkup(createElement(DealPacketPage, { dealId: 'n' }));
    expect(html).toContain('Key dates: Your next action below says what it still needs.');
    expect(html.indexOf('Key dates: Your next action below')).toBeLessThan(html.indexOf('id="packet-next-head"'));
    expect(packetPageSource).not.toContain('Your next action above says what it still needs');
  });
});
