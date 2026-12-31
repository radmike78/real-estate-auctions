import { describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import TaskActions from '../components/TaskActions';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { AZ_LAND_CAME_ROW, AZ_LAND_ROW, AZ_RESCINDED_ROW, CA_TDS_CANCELLED_ROW, CA_TDS_ROW, EMPTY_PACKET, RESCIND_SETTLED_ROW, RESCIND_WENT_AHEAD_ROW, dealPacketText, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, fedSaleWords, stepParas, taskHeadParts, type PlanTask } from './dealStage';
import calculatorSource from '../components/CalculatorPage.tsx?raw';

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
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string) => {
  const clock = `${day}T19:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  return again(d.id, clock);
};
const again = (id: string, clock: string) => { const now = new Date(clock); const d = loadDeals().find((x) => x.id === id)!; const p = loadPacket(`analyzed:${id}`); return { d, p, now, t: dealNextTask(d, p, now) }; };
const kd = (r: ReturnType<typeof seed>) => (packetSections(r.d, r.p, r.now).find((x) => x.key === 'dates')?.lines ?? []).join('\n');
const next = (r: ReturnType<typeof seed>) => kd(r).split('\n').find((l) => l.startsWith('Next:')) ?? '';
const press = (task: PlanTask, dealId: string, label: string) => {
  const key = `analyzed:${dealId}`;
  const edit = (f: (p: PacketData) => PacketData) => savePacket(key, f(loadPacket(key)));
  const root = TaskActions({ task, dealId, edit, after: () => {} }) as ReactElement<{ children: ReactNode }>;
  const buttons = ([] as ReactNode[]).concat(root.props.children).filter((c): c is ReactElement<{ children: ReactNode; onClick: (e: unknown) => void }> => isValidElement(c));
  const b = buttons.find((x) => x.props.children === label);
  expect(b, `no “${label}” button`).toBeTruthy();
  b!.props.onClick({ currentTarget: {} });
};
const buttons = (task: PlanTask): string[] => {
  const root = TaskActions({ task, dealId: 'x', edit: () => {}, after: () => {} }) as ReactElement<{ children: ReactNode }>;
  return ([] as ReactNode[]).concat(root.props.children).filter((c): c is ReactElement<{ children: ReactNode }> => isValidElement(c)).map((x) => String(x.props.children));
};
const words = (s: string) => s.trim().split(/\s+/).length;
const azBase = [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), row('Inspection period ends', '2026-12-12', true)];
const az = (tail: Row[], day: string, closing = '2027-01-30', stage: Deal['stage'] = 'contract', base = azBase) => seed({ id: 'a', state: 'AZ', kind: 'listing', stage }, [...base, ...tail, ...(closing ? [row('Closing', closing, stage !== 'contract', 'Escrow')] : [])], day);
const ca = (tail: Row[], day: string, closing = '2027-01-30', stage: Deal['stage'] = 'contract') => seed({ id: 'c', state: 'CA', kind: 'listing', stage }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), ...tail, ...(closing ? [row('Closing', closing, stage !== 'contract', 'Escrow')] : [])], day);
const came = (by: string) => [row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_CAME_ROW, by, false, 'Me')];
const file = (r: ReturnType<typeof seed>) => dealPacketText(r.d, r.p, r.now);

const paras = (t: string, st: 'AZ' | 'CA') => stepParas(t, st);
const longest = (t: string, st: 'AZ' | 'CA') => Math.max(...paras(t, st).map(words));

// X1l: after a rescission or cancellation of a purchase that reached its closing, no escrow earnest money step (T11-1, CC11-1,
// CL11-1); "Purchase undone" (CL11-5); the follow-up's Next line (CL11-6); the download's pointers (T11-2, CL11-2); "Also:"
// paragraphs (T11-3); long paragraphs (T11-4, CL11-3); California's near-closing warning second (CL11-4); Texas 7425 (CC11-2,
// CL11-7); A.R.S. 1-303 (CC11-3); the follow-up's asterisks and the download's "choose" (CC11-4).
describe('item 1 (T11-1, CC11-1, CL11-1): no escrow earnest money step after a purchase undone at closing', () => {
  const settled = (id: 'a' | 'c', day: string) => { const n = again(id, `${day}T19:00:00Z`); press(n.t, id, 'Purchase undone: mark the deal passed'); return again(id, `${day}T19:00:00Z`); };
  it('Arizona, closed, "I rescinded": the settlement papers step, not "Get your earnest money back"; every surface agrees', () => {
    const r = az(came('2027-02-01'), '2027-01-31', '', 'closed');
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    const before = loadPacket('analyzed:a').dates.map((x) => ({ ...x }));
    const n = settled('a', '2027-02-02');
    expect(loadDeals()[0].stage).toBe('passed');
    expect(loadPacket('analyzed:a').dates).toEqual(before);
    expect(n.t.key).toBe('settle-papers');
    expect(n.t.label).toBe('Keep the papers that settled the undone purchase of 7 Elm St with its records'); // (X1m, CC12-1)
    expect(n.t.produces).toBe('the papers that settled it (such as a written settlement, a deed back to the seller or a refund statement), kept with your own records for 7 Elm St; DeedOwl only notes that you kept them'); // (X1m, CL12-3)
    expect(buttons(n.t)).toEqual(['Kept with its records: mark it handled']);
    const f = file(n);
    expect(f).not.toMatch(/Get your earnest money back|escrow’s written release|ask escrow to return it/);
    expect(f).toContain('NEXT ACTION: Keep the papers that settled the undone purchase of 7 Elm St with its records.'); // (X1m, CC12-1)
    // (Ten days later it's still the step; ticked, it's done and adds one handled row, the others kept.)
    expect(again('a', '2027-02-12T19:00:00Z').t.key).toBe('settle-papers');
    press(n.t, 'a', 'Kept with its records: mark it handled');
    const rows = loadPacket('analyzed:a').dates;
    expect(rows.slice(0, before.length)).toEqual(before);
    expect(rows.find((x) => x.what === RESCIND_SETTLED_ROW)).toMatchObject({ resolved: true, who: 'Me' });
    expect(again('a', '2027-02-12T19:00:00Z').t.key).not.toMatch(/settle-papers|deposit-back/);
  });
  it('California, owned and under contract with the closing handled, "I cancelled": the same', () => {
    const r = ca([row(CA_TDS_ROW, '2027-02-01', false, 'Seller')], '2027-02-03', '2027-01-30', 'owned');
    press(r.t, 'c', 'I cancelled: note it, then ask my attorney');
    const n = settled('c', '2027-02-03');
    expect(n.t.key).toBe('settle-papers');
    const c2 = ca([row(CA_TDS_ROW, '2027-01-28', true, 'Seller'), row(CA_TDS_CANCELLED_ROW, '2027-01-31', true, 'Me'), row('Closing', '2027-01-30', true, 'Escrow')], '2027-01-31', '');
    expect(c2.t.key).toBe('rescind-follow');
    const n2 = settled('c', '2027-01-31');
    expect(n2.t.key).toBe('settle-papers');
    expect(file(n2)).toMatch(/Earnest money: .*the purchase reached its closing before it was undone: whether and how what you paid comes back is part of the settlement your attorney works out\*/); // (X1m, CC12-1)
  });
  it('a contract-stage cancellation before closing keeps "Get your earnest money back"; a purchase that went ahead and was later passed gets no escrow step', () => {
    const r = ca([row(CA_TDS_ROW, '2027-01-26', true, 'Seller')], '2027-01-27', '2027-02-20', 'passed');
    expect(r.t.key).toBe('deposit-back');
    expect(r.t.label).toBe('Get your earnest money back for 7 Elm St');
    const w = ca([row(CA_TDS_CANCELLED_ROW, '2027-01-31', true, 'Me'), row(RESCIND_WENT_AHEAD_ROW, '2027-02-01', true, 'Me')], '2027-02-03', '2027-01-30', 'passed');
    expect(w.t.key).not.toMatch(/deposit-back|settle-papers/);
  });
});

describe('item 2 (CL11-5): "Purchase undone: mark the deal passed"', () => {
  it('names the outcome; the stored rows and the stage it sets are unchanged', () => {
    const r = az(came('2027-02-01'), '2027-01-31', '', 'closed');
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    const n = again('a', '2027-02-01T19:00:00Z');
    expect(buttons(n.t)).toEqual(['Purchase undone: mark the deal passed', 'It went ahead after all']);
    expect(n.t.advance).toMatchObject({ stage: 'passed', label: 'Purchase undone: mark the deal passed' });
    expect(JSON.stringify(n.t)).not.toContain('It’s settled');
    expect(loadPacket('analyzed:a').dates.find((x) => x.what === AZ_RESCINDED_ROW)).toBeTruthy();
  });
});

describe('item 3 (CL11-6): a closed or owned deal with the follow-up waiting', () => {
  it('Key dates has a Next line, and the download isn’t "[complete]" or "All dated items are marked handled"', () => {
    const r = az(came('2027-02-01'), '2027-01-31', '', 'closed');
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    const n = again('a', '2027-02-02T19:00:00Z');
    expect(next(n)).toBe('Next: ask your attorney what comes next after your rescission note: see Your next action.');
    expect(kd(n)).not.toContain('All dated items are marked handled.');
    const f = file(n);
    expect(f).toContain('Next: ask your attorney what comes next after your rescission note: see NEXT ACTION above.');
    expect(f).not.toMatch(/KEY DATES \[complete\]|All dated items are marked handled/);
    const c = ca([row(CA_TDS_ROW, '2027-02-01', false, 'Seller')], '2027-02-03', '2027-01-30', 'owned');
    press(c.t, 'c', 'I cancelled: note it, then ask my attorney');
    const cn = again('c', '2027-02-04T19:00:00Z');
    expect(next(cn)).toBe('Next: ask your attorney what comes next after your cancellation note: see Your next action.');
    expect(file(cn)).not.toMatch(/KEY DATES \[complete\]/);
  });
});

describe('item 4 (T11-2, CL11-2): every pointer in the download names NEXT ACTION; the page keeps its words', () => {
  it('the post-sale "did you win?" line, in all five states', () => {
    for (const st of ['NV', 'CA', 'AZ', 'UT', 'TX'] as Deal['state'][]) {
      const r = seed({ id: `w${st}`, state: st, kind: 'trustee', stage: 'offer' }, [row('Sale day', '2026-12-18')], '2026-12-20');
      expect(next(r), st).toMatch(/in Your next action/);
      const f = file(r);
      expect(f, st).toMatch(/^Next: the sale day has passed: answer “(did you win|were you picked)\?” in its deal packet on DeedOwl \(postponed\?/m); // (X1m, CL12-4)
      expect(f, st).not.toContain('Your next action');
    }
  });
  it('rows and notes too (a Texas redemption row, the California eligible-bid note), never "Your next action" or "press “"', () => {
    const tx = seed({ id: 'th', state: 'TX', kind: 'hoa', stage: 'owned' }, [row('Sale day', '2026-12-01', true), row('Redemption period ends', '2027-01-08')], '2027-01-10');
    const ca2 = seed({ id: 'cb', state: 'CA', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-10', true)], '2027-01-12');
    for (const r of [tx, ca2]) { const f = file(r); expect(f).not.toContain('Your next action'); expect(f).not.toMatch(/\b[Pp]ress “/); }
    expect(kd(tx) + file(tx)).toMatch(/NEXT ACTION above/);
  });
});

describe('item 5 (T11-3): "Also:" gets its own paragraph', () => {
  it('the earnest money sentence after the decision’s answers', () => {
    const r = az([row(AZ_LAND_ROW, '2027-01-23', true, 'The seller'), row(AZ_LAND_CAME_ROW, '2027-01-30', false, 'Me')], '2027-01-24', '2027-01-29', 'contract', [row('Offer accepted (Day 0)', '2026-12-20', true, 'Me'), row('Earnest money due', '2027-01-27', false, 'Me')]);
    const ps = paras(r.t.label, 'AZ');
    expect(ps.some((p) => p.startsWith('Also: send the earnest money for 7 Elm St by Jan 27, 2027'))).toBe(true);
    expect(ps.join(' ')).toBe(r.t.label);
  });
});

describe('item 6 (T11-4, CL11-3): no paragraph much over 80 words on the steps named; every word kept', () => {
  it('the follow-up, Arizona moved day and closed "Ask your attorney by", California REO', () => {
    const a = az(came('2027-02-01'), '2027-01-31', '', 'closed');
    press(a.t, 'a', 'I rescinded: note it, then ask my attorney');
    const f = again('a', '2027-02-02T19:00:00Z').t.label;
    const moved = az(came('2027-01-01'), '2027-01-02', '2027-03-30').t.label;
    const closed = az(came('2027-02-01'), '2027-01-30', '', 'closed').t.label;
    const reo = seed({ id: 'r', state: 'CA', kind: 'reo', stage: 'contract' }, [row(CA_TDS_ROW, '2027-02-19', false, 'Seller')], '2027-02-24').t.label;
    for (const [t, st] of [[f, 'AZ'], [moved, 'AZ'], [closed, 'AZ'], [reo, 'CA']] as const) { expect(longest(t, st), t.slice(0, 40)).toBeLessThanOrEqual(80); expect(paras(t, st).join(' ')).toBe(t); }
    expect(paras(f, 'AZ').map((p) => p.split(' ').slice(0, 4).join(' '))).toEqual(['You noted that you', 'Your attorney can tell', 'If the purchase went']);
    // (Home and My plan show the heading, then the rest: no block of it over 80 words either; a step over 80 words is split.)
    const rest = taskHeadParts(f, '7 Elm St', 'AZ')[1];
    expect(longest(rest, 'AZ')).toBeLessThanOrEqual(80);
    expect(paras(`${'word '.repeat(40)}word. Also: ${'word '.repeat(40)}end.`, 'AZ')).toHaveLength(2);
    expect(paras(reo, 'CA').some((p) => p.startsWith('Its seller may not have to give one'))).toBe(true);
  });
});

describe('item 7 (CL11-4): California’s near-closing warning is paragraph 2, as Arizona’s', () => {
  it('straight after the decision and its day, on the page and in the text', () => {
    const r = ca([row(CA_TDS_ROW, '2027-01-26', false, 'Seller')], '2027-01-27', '2027-01-30');
    const ps = paras(r.t.label, 'CA');
    expect(ps[1]).toBe('Closing is on Jan 30, 2027, before your latest deadline (Jan 31, 2027), so your right to cancel may still be open at closing: ask your agent or attorney now whether to move the closing or decide before it*.');
    expect(r.t.label).toMatch(/You recorded it as received on Jan 26, 2027\. Closing is on Jan 30, 2027/);
  });
});

describe('item 8 (CC11-2, CL11-7): the Texas trustee 7425 line', () => {
  const s = (stage: Deal['stage'], day: string) => { const r = seed({ id: 's', state: 'TX', kind: 'trustee', stage }, [row('Sale day', '2026-12-18')], day); return fedSaleWords(r.d, r.now); };
  const TAIL = 'a property tax loan foreclosure. That kind of foreclosure has its own redemption period: 180 days after the purchaser’s deed is filed, or 2 years for a residence homestead, land designated for agricultural use or a mineral interest (Tax Code 32.06(k), (k-1); 26 U.S.C. 7425(d)(1)).';
  it('"or possibly longer*", the period named from 32.06(k-1), no "owner buy-back", no "longer … longer"', () => {
    expect(s('researching', '2026-12-10')).toBe(` If the sale wipes out a junior federal tax lien, the United States can redeem for 120 days after the sale (until Apr 17, 2027 if the sale goes ahead on Dec 18, 2026), or possibly longer* if this sale turns out to be ${TAIL} Ask the trustee or your attorney whether this sale is one.`); // (X1m, CC12-2: the statute's words; CL12-5: the longer case its own sentence, and who can tell)
    expect(s('contract', '2026-12-20')).toBe(` If the sale wiped out a junior federal tax lien, the United States can still redeem until Apr 17, 2027 (120 days after the sale), or possibly longer* if this sale was ${TAIL} Your title company or your attorney can tell you whether it was one.`); // (X1m, CC12-2: the statute's words; CL12-5: the longer case its own sentence, and who can tell)
    expect(s('closed', '2027-05-01')).toBe(` If the sale wiped out a junior federal tax lien, the United States could redeem until Apr 17, 2027 (120 days after the sale), or possibly longer* if this sale was ${TAIL} The 120 days have passed; if it was a property tax loan foreclosure, ask your title company whether that period has ended too.`);
    const calcTx = calculatorSource.split('\n').find((l) => l.includes('state === \'TX\' && saleKind === \'trustee\'')) ?? '';
    expect(calcTx).toContain('possibly longer*');
    for (const t of [s('researching', '2026-12-10'), s('closed', '2027-05-01'), calcTx]) { expect(t).not.toContain('owner buy-back period'); for (const sent of t.split(/(?<=\.)\s/)) expect((sent.match(/\blonger\b/g) ?? []).length, sent.slice(0, 60)).toBeLessThanOrEqual(1); }
    expect(calculatorSource).toContain(`the United States can still redeem for 120 days after the sale, or possibly longer* if this sale was ${TAIL} Your title company or your attorney can tell you whether it was one.`); // (X1m, CC12-2: the statute's words; CL12-5: the longer case its own sentence, and who can tell)
  });
});

describe('item 9 (CC11-3): Arizona’s next business day is a legal reading', () => {
  it('the moved day asterisked; the court-redemption button cites 1-303', () => {
    expect(az(came('2027-01-01'), '2027-01-02', '2027-03-30').t.label).toContain('lets something due on a holiday be done on the next business day (1-303), here Jan 4, 2027*.');
    const ct = seed({ id: 'z', state: 'AZ', kind: 'court', stage: 'closed' }, [row('Sale day', '2026-05-01', true), row('Payment deadline', '2026-05-01', true), row('Certificate of sale recorded', '2026-05-05', true)], '2026-08-01');
    const b = ct.t.label; // (X1m, CL12-6: the date note moved from the button to the step's text)
    expect(ct.t.advance2?.label).toBe('Someone redeemed it: collect the payoff'); // (X1m, CL12-6)
    expect(b).toContain('if A.R.S. 1-303 applies*');
    expect(b).not.toContain('1-243(A) or 1-303');
  });
});

describe('item 10 (CC11-4): the follow-up’s asterisk only on the legal point; the download says "choose"', () => {
  it('one asterisk, on whether the money comes back; "choose “It went ahead after all”" in the file', () => {
    const r = az(came('2027-02-01'), '2027-01-31', '', 'closed');
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    const n = again('a', '2027-02-02T19:00:00Z');
    expect(n.t.label).toBe('You noted that you rescinded the purchase of 7 Elm St over its affidavit of disclosure on Jan 31, 2027: ask your attorney what comes next. Your attorney can tell you how it’s settled: what happens to the property, and whether and how the money you paid comes back*. Your other steps for it wait until you answer this step. Once it’s settled and the purchase is undone, mark the deal passed. If the purchase went ahead after all, press “It went ahead after all”: your steps come back, and every row in Key dates stays as it is.');
    expect(n.t.label.match(/\*/g)).toHaveLength(1);
    expect(taskHeadParts(n.t.label, '7 Elm St', 'AZ')[0]).toBe('You noted that you rescinded the purchase of 7 Elm St over its affidavit of disclosure on Jan 31, 2027: ask your attorney what comes next.');
    const f = file(n);
    expect(f).toContain('If the purchase went ahead after all, choose “It went ahead after all”: your steps come back');
    expect(f).not.toMatch(/\b[Pp]ress “/);
  });
});
