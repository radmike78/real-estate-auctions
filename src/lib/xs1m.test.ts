import { describe, expect, it, vi } from 'vitest';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import TaskActions from '../components/TaskActions';
import DealPacketPage from '../components/DealPacketPage';
import { BeforeYouCommit } from '../components/CalculatorPage';
import calculatorSource from '../components/CalculatorPage.tsx?raw';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { AZ_LAND_CAME_ROW, AZ_LAND_ROW, CA_TDS_CANCELLED_ROW, CA_TDS_ROW, EMPTY_PACKET, RESCIND_SETTLED_ROW, RESCIND_WENT_AHEAD_ROW, dealPacketText, fileWords, loadPacket, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, fedSaleWords, txLoanBuyBack, txFedNoSaleDay, handOffNote, stageHint, stepParas, taskHeadParts, type PlanTask } from './dealStage';
import { saveLog } from './evidence';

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
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string, more: Partial<PacketData> = {}, others: Deal[] = []) => {
  const clock = `${day}T19:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d, ...others]);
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
const buttons = (task: PlanTask): string[] => {
  const root = TaskActions({ task, dealId: 'x', edit: () => {}, after: () => {} }) as ReactElement<{ children: ReactNode }>;
  return ([] as ReactNode[]).concat(root.props.children).filter((c): c is ReactElement<{ children: ReactNode }> => isValidElement(c)).map((x) => String(x.props.children));
};
const words = (s: string) => s.trim().split(/\s+/).length;
const file = (r: ReturnType<typeof seed>) => dealPacketText(r.d, r.p, r.now);
const came = (by: string) => [row(AZ_LAND_ROW, '2026-12-12', true, 'The seller'), row(AZ_LAND_CAME_ROW, by, false, 'Me')];
const azBase = [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), row('Inspection period ends', '2026-12-12', true)];
const azClosed = (day: string, more: Partial<PacketData> = {}) => seed({ id: 'a', state: 'AZ', kind: 'listing', stage: 'closed' }, [...azBase, ...came('2027-02-01')], day, more);
const caOwned = (day: string, more: Partial<PacketData> = {}) => seed({ id: 'c', state: 'CA', kind: 'listing', stage: 'owned' }, [row('Offer accepted (Day 0)', '2026-12-01', true, 'Me'), row('Earnest money due', '2026-12-04', true, 'Me'), row(CA_TDS_ROW, '2027-02-01', false, 'Seller'), row('Closing', '2027-01-30', true, 'Escrow')], day, more);
/** An AZ closed purchase, rescinded, then "Purchase undone". */
const azUndone = (more: Partial<PacketData> = {}) => {
  const r = azClosed('2027-01-31', more);
  press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
  const f = again('a', '2027-02-02T19:00:00Z');
  press(f.t, 'a', 'Purchase undone: mark the deal passed');
  return again('a', '2027-02-02T19:00:00Z');
};
const caUndone = () => {
  const r = caOwned('2027-02-03', { earnest: 8000 });
  press(r.t, 'c', 'I cancelled: note it, then ask my attorney');
  const f = again('c', '2027-02-03T19:00:00Z');
  press(f.t, 'c', 'Purchase undone: mark the deal passed');
  return again('c', '2027-02-03T19:00:00Z');
};

// X1m: the eleven LOW findings of round XS-12 (CC12-1, CC12-2, CL12-1 … CL12-7, T12-1, T12-2).
describe('item 1 (CC12-1): the papers that settled an undone purchase; the download’s earnest line', () => {
  it('Arizona and California: no "your attorney’s settlement", no single settlement document assumed; the row and button unchanged', () => {
    for (const make of [() => azUndone({ earnest: 5000 }), caUndone]) {
      const n = make();
      expect(n.t.key).toBe('settle-papers');
      expect(n.t.label).toBe('Keep the papers that settled the undone purchase of 7 Elm St with its records');
      expect(n.t.label).not.toMatch(/attorney’s|written settlement/);
      expect(buttons(n.t)).toEqual(['Kept with its records: mark it handled']);
      expect(n.t.tick).toEqual({ label: 'Kept with its records: mark it handled', row: RESCIND_SETTLED_ROW, who: 'Me' });
      const f = file(n);
      expect(f).toMatch(/^Earnest money: \$[\d,]+ \(the purchase reached its closing before it was undone: whether and how what you paid comes back is part of the settlement your attorney works out\*\)$/m);
      expect(f).not.toMatch(/whether any of what you paid|your attorney’s settlement/);
    }
    expect(RESCIND_SETTLED_ROW).toBe('Settlement papers kept (after the rescission or cancellation)');
  });
  it('with no amount entered, the same hedge; ticking still adds exactly one handled row', () => {
    const n = azUndone();
    expect(file(n)).toContain('Earnest money: sent, amount not entered (the purchase reached its closing before it was undone: whether and how what you paid comes back is part of the settlement your attorney works out*)');
    const before = loadPacket('analyzed:a').dates.map((x) => ({ ...x }));
    press(n.t, 'a', 'Kept with its records: mark it handled');
    const rows = loadPacket('analyzed:a').dates;
    expect(rows.slice(0, before.length)).toEqual(before);
    expect(rows.filter((x) => x.what === RESCIND_SETTLED_ROW)).toHaveLength(1);
    expect(rows.length).toBe(before.length + 1);
  });
});

describe('item 2 (CC12-2): Texas 7425 line in the statute’s words, "land designated for agricultural use"', () => {
  it('Analyze before, after and past 120 days, and the CalculatorPage fallback', () => {
    const s = (stage: Deal['stage'], day: string) => { const r = seed({ id: 's', state: 'TX', kind: 'trustee', stage }, [row('Sale day', '2026-12-18')], day); return fedSaleWords(r.d, r.now); };
    for (const t of [s('researching', '2026-12-10'), s('contract', '2026-12-20'), s('closed', '2027-05-01')].map((x, i) => `${x} ${txLoanBuyBack({ id: 's', state: 'TX' }, new Date(['2026-12-10T18:00:00Z', '2026-12-20T18:00:00Z', '2027-05-01T18:00:00Z'][i]))}`)) { // (X1n, CL13-1: the period is in the first point, txLoanBuyBack)
      expect(t).toContain('or 2 years for a residence homestead, land designated for agricultural use or a mineral interest (Tax Code 32.06(k), (k-1)).');
      expect(t).not.toContain('agricultural land');
    }
    const tx = txLoanBuyBack({ id: 's', state: 'TX' }) + txFedNoSaleDay({ id: 's', state: 'TX' }); // (X1n, CL13-1, CC13-2: moved from CalculatorPage)
    expect(calculatorSource).toContain('fedAt(txFedNoSaleDay({ id: dealId, state }))'); // (X1n: Analyze uses them)
    expect(tx).toContain('land designated for agricultural use or a mineral interest');
    expect(tx).not.toContain('agricultural land');
  });
});

describe('item 3 (CL12-1): the packet’s intro line while the attorney follow-up waits', () => {
  it('no "tick … to finish"; it points to Your next action, which comes after it on the page', () => {
    const r = azClosed('2027-01-31');
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    const n = again('a', '2027-01-31T19:00:00Z');
    expect(n.t.key).toBe('rescind-follow');
    const html = renderToStaticMarkup(createElement(DealPacketPage, { dealId: 'a' }));
    const root = parse(html);
    const intro = root.querySelector('main > p')?.text ?? '';
    expect(intro).toContain('Key dates: Your next action below says what it still needs.');
    expect(html).not.toContain('tick “I checked every deadline…” to finish');
    expect(html.indexOf('Key dates: Your next action below')).toBeLessThan(html.indexOf('id="packet-next-head"'));
  });
});

describe('item 4 (CL12-2): the passed note after "Purchase undone"', () => {
  it('undone, not "completed", and no refund assumed; other passed deals keep their notes', () => {
    for (const make of [azUndone, caUndone]) {
      const n = make();
      const h = stageHint('passed', n.d);
      expect(h).toBe('Passed: the purchase was undone after it reached its closing. Keep the papers that settled it with its records. Find your next property when you’re ready.');
      expect(h).not.toMatch(/completed|refund/);
    }
    // (A purchase that went ahead after all, then passed: the old note.)
    const w = seed({ id: 'w', state: 'CA', kind: 'listing', stage: 'passed', passedFrom: 'owned' }, [row(CA_TDS_CANCELLED_ROW, '2027-01-31', true, 'Me'), row(RESCIND_WENT_AHEAD_ROW, '2027-02-01', true, 'Me')], '2027-02-03');
    expect(stageHint('passed', w.d)).toMatch(/^Passed after the purchase was completed\./);
    // (Nevada, Utah and Texas: unchanged.)
    for (const st of ['NV', 'UT', 'TX'] as Deal['state'][]) { const o = seed({ id: `o${st}`, state: st, kind: 'listing', stage: 'passed', passedFrom: 'owned' }, [], '2027-02-03'); expect(stageHint('passed', o.d)).toMatch(/^Passed after the purchase was completed\./); }
  });
});

describe('item 5 (CL12-3): the papers step points to the packet, not Key dates; your own records', () => {
  it('href is the deal packet itself; produces says DeedOwl only notes it', () => {
    const n = azUndone();
    expect(n.t.href).toBe('#/deals/packet/a');
    expect(n.t.produces).toBe('the papers that settled it (such as a written settlement, a deed back to the seller or a refund statement), kept with your own records for 7 Elm St; DeedOwl only notes that you kept them');
    expect(n.t.produces).not.toContain('kept with its deal packet');
    const html = renderToStaticMarkup(createElement(DealPacketPage, { dealId: 'a' }));
    const box = parse(html).querySelector('.packet-next')?.text ?? '';
    expect(box).toContain('Keep the papers that settled the undone purchase of 7 Elm St with its records');
    expect(box).not.toContain('Go to Key dates');
    expect(box).toContain('Kept with its records: mark it handled');
  });
});

describe('item 6 (CL12-4): the download asks for answers in the deal packet, not in a file', () => {
  it('"did you win?" / "were you picked?" in all five states', () => {
    for (const st of ['NV', 'CA', 'AZ', 'UT', 'TX'] as Deal['state'][]) {
      const r = seed({ id: `w${st}`, state: st, kind: 'trustee', stage: 'offer' }, [row('Sale day', '2026-12-18')], '2026-12-20');
      expect(kd(r), st).toMatch(/answer “did you win\?” in Your next action \(postponed\?/);
      const f = file(r);
      expect(f, st).toContain('Next: the sale day has passed: answer “did you win?” in its deal packet on DeedOwl (postponed? clear the Sale day date and enter the new one).');
      expect(f, st).not.toMatch(/Your next action|in NEXT ACTION above \(postponed/);
    }
  });
  it('California eligible-bid lines name the eligible-bidder step, not NEXT ACTION (the payment may lead)', () => {
    const r = seed({ id: 'cb', state: 'CA', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-10', true)], '2027-01-12');
    const f = file(r);
    expect(f).toContain('Mark the notice in its deal packet once its eligible-bidder step comes up, and DeedOwl works the date out');
    expect(f).not.toContain('Mark the notice in its deal packet (see NEXT ACTION above)');
    expect(f).not.toContain('NEXT ACTION above asks for the answer');
    expect(fileWords('Your next action asks for the answer.')).toBe('Its deal packet asks for the answer on its eligible-bidder step.');
    expect(f).not.toContain('Your next action');
  });
  it('the same rule for California court-sale answers; other pointers keep "NEXT ACTION above"', () => {
    expect(fileWords('Answer the question in Your next action; if the sale is subject to redemption')).toBe('Answer the question in its deal packet on DeedOwl; if the sale is subject to redemption');
    expect(fileWords('answer the notice-of-sale question in Your next action first')).toBe('answer the notice-of-sale question in its deal packet on DeedOwl first');
    expect(fileWords('Next: Closing, date passed 1 day ago: see Your next action.')).toBe('Next: Closing, date passed 1 day ago: see NEXT ACTION above.');
  });
});

describe('item 7 (CL12-5): Texas trustee Analyze bullet in short parts', () => {
  const at = (stage: Deal['stage'], day: string) => { seed({ id: 's', state: 'TX', kind: 'trustee', stage }, [row('Sale day', '2026-12-18')], day); return parse(renderToStaticMarkup(createElement(BeforeYouCommit, { plan: 'flip', state: 'TX', saleKind: 'trustee', dealId: 's' }))); };
  it('three bullets: the owner’s buy-back, the 15-day rescission, the United States’ own (bold lead); none a wall', () => {
    for (const [stage, day] of [['researching', '2026-12-10'], ['closed', '2026-12-20'], ['owned', '2027-05-01']] as [Deal['stage'], string][]) {
      const lis = at(stage, day).querySelectorAll('li').map((x) => x.text);
      const i = lis.findIndex((x) => x.startsWith('No owner buy-back after a Texas mortgage foreclosure*'));
      expect(i, stage).toBeGreaterThanOrEqual(0);
      expect(lis[i]).toMatch(/^No owner buy-back after a Texas mortgage foreclosure\*, though a property tax loan foreclosure has one: 180 days after the purchaser’s deed is filed, or 2 years for a residence homestead, land designated for agricultural use or a mineral interest \(Tax Code 32\.06\(k\), \(k-1\)\)\. /); // (X1n, CL13-1: the period and who can tell, in this point)
      expect(lis[i + 1]).toMatch(/^The 15-day rescission: for a home of 1 to 4 units/);
      expect(lis[i + 2]).toMatch(/^A federal tax lien \(the United States’ right to redeem\): If the sale (wipes|wiped) out a junior federal tax lien, the United States/);
      for (const x of lis.slice(i, i + 3)) for (const sent of x.split(/(?<=[.:])\s+(?=[A-Z])/)) expect(words(sent), sent.slice(0, 50)).toBeLessThanOrEqual(50);
      expect(lis[i]).not.toMatch(/United States/);
      expect(lis[i + 2]).not.toMatch(/180 days|2 years/); // (X1n, CL13-1: the federal point refers back)
    }
  });
  it('before the sale, who can tell whether it’s a property tax loan foreclosure', () => {
    // (X1n, CL13-1: who can tell is in the first point now; the federal point refers back)
    const t = at('researching', '2026-12-10').querySelectorAll('li').map((x) => x.text).find((x) => x.startsWith('No owner buy-back')) ?? '';
    expect(at('researching', '2026-12-10').querySelectorAll('li').map((x) => x.text).find((x) => x.startsWith('A federal tax lien'))).toContain('or possibly longer* if this sale turns out to be a property tax loan foreclosure (26 U.S.C. 7425(d)(1)). The owner buy-back point above gives that foreclosure’s own period.'); // (X1o, CL14-3: the reference back as its own sentence)
    expect(t).toMatch(/Ask the trustee or your attorney whether this sale is one\.$/);
    const after = at('closed', '2026-12-20').querySelectorAll('li').map((x) => x.text).find((x) => x.startsWith('No owner buy-back')) ?? '';
    expect(after).toMatch(/Your title company or your attorney can tell you whether it was one\.$/);
  });
});

describe('item 8 (CL12-6): the Arizona court button is short; the date note is in the step', () => {
  const ct = (sale: string) => [row('Sale day', sale, true), row('Payment deadline', sale, true), row('Certificate of sale recorded', '2026-05-05', true)];
  it('Arizona, a Sunday end: "Someone redeemed it: collect the payoff"; the step names the dates once', () => {
    const r = seed({ id: 'z', state: 'AZ', kind: 'court', stage: 'closed' }, ct('2026-05-01'), '2026-08-01');
    expect(r.t.advance2?.label).toBe('Someone redeemed it: collect the payoff');
    expect(r.t.label).toContain('The owner’s redemption period runs until Nov 1, 2026, a Sunday (a holiday under Arizona law), or the next business day, Nov 2, 2026, if A.R.S. 1-303 applies*.'); // (X1n, CC13-1)
    expect(r.t.label.match(/Nov 1, 2026/g)).toHaveLength(1);
    expect(taskHeadParts(r.t.label, '7 Elm St', 'AZ')[0]).not.toContain('Nov 1, 2026');
    expect(kd(r)).toContain('if A.R.S. 1-303 applies*');
    // (An ordinary end keeps its short date in the button, as before.)
    const w = seed({ id: 'z', state: 'AZ', kind: 'court', stage: 'closed' }, ct('2026-06-01'), '2026-08-01');
    expect(w.t.advance2?.label).toBe('Someone redeemed it: collect the payoff (the owner’s redemption period runs until Dec 1, 2026)'); // (X1p, CL15-5: Arizona's court sale, the owner's period)
  });
  it('Utah unchanged: its button keeps the dates', () => {
    const u = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, ct('2026-05-03'), '2026-08-01');
    const b = u.t.advance2?.label ?? '';
    if (/\(the redemption period runs until/.test(b)) expect(u.t.label).not.toContain('The owner’s redemption period runs until'); // (X1n, CC13-1)
    expect(b).toMatch(/^Someone redeemed it: collect the payoff/);
  });
});

describe('item 9 (CL12-7): "It went ahead after all" its own paragraph on Home and My plan', () => {
  it('the body under the heading splits there, whatever its length; every word kept', () => {
    for (const st of ['AZ', 'CA'] as const) {
      const r0 = st === 'AZ' ? azClosed('2027-01-31') : caOwned('2027-02-03');
      press(r0.t, r0.d.id, st === 'AZ' ? 'I rescinded: note it, then ask my attorney' : 'I cancelled: note it, then ask my attorney');
      const n = again(r0.d.id, `${st === 'AZ' ? '2027-01-31' : '2027-02-03'}T19:00:00Z`);
      const [, rest] = taskHeadParts(n.t.label, '7 Elm St', st, n.t.headSplit);
      expect(words(rest)).toBeLessThanOrEqual(80);
      const ps = stepParas(rest, st);
      expect(ps.length).toBe(2);
      expect(ps[1]).toBe('If the purchase went ahead after all, press “It went ahead after all”: your steps come back, and every row in Key dates stays as it is.');
      expect(ps.join(' ')).toBe(rest);
      expect(stepParas(n.t.label, st).slice(-1)[0]).toBe(ps[1]);
    }
    expect(stepParas('Short step. If the purchase went ahead after all, press “It went ahead after all”: x.', 'NV')).toHaveLength(1);
  });
});

describe('item 10 (T12-1): the download keeps what the reader typed exactly as typed', () => {
  it('Key dates rows, questions, Why, conditions and evidence notes with "Your next action" and "press “…”"', () => {
    const typed = {
      row: 'Walkthrough: press “Done” with agent (my own)',
      q: 'Should I press “Going ahead” in Your next action before the inspection?',
      why: 'Press the button once the lender says yes',
      cond: 'press “Going ahead” after repairs; see Your next action',
      ev: 'Your next action said to call the county',
    };
    const r = seed({ id: 'u', state: 'AZ', kind: 'listing', stage: 'contract' }, [...azBase, { ...row(typed.row, '2027-02-20', false, 'Me'), own: true }, row('Closing', '2027-03-01', false, 'Escrow')], '2027-02-10', { qa: [{ role: 'attorney', q: typed.q, a: '', on: '' }], decisionWhy: typed.why, conditions: typed.cond });
    saveLog('analyzed:u', { gate: '', rows: { title: { source: typed.ev, checked: '', finding: '', open: '', owner: '', done: false } } });
    const f = dealPacketText(r.d, loadPacket('analyzed:u'), r.now);
    expect(f).toContain(typed.row);
    expect(f).toContain(typed.q);
    expect(f).toContain(typed.why);
    expect(f).toContain(typed.cond);
    expect(f).not.toContain('choose “Done” with agent');
    expect(f).not.toContain('Should I choose “Going ahead”');
    expect(f).not.toContain('Choose its button in the deal packet once the lender');
    // (DeedOwl's own words in the same file are still translated.)
    const own = f.split('\n').filter((l) => /Your next action|[Pp]ress “/.test(l));
    for (const l of own) expect([typed.row, typed.q, typed.why, typed.cond, typed.ev].some((x) => l.includes(x)), l).toBe(true);
  });
  it('a reader entry that merely matches a pointer word elsewhere doesn’t stop DeedOwl’s pointers being translated', () => {
    const r = seed({ id: 'w', state: 'NV', kind: 'trustee', stage: 'offer' }, [row('Sale day', '2026-12-18')], '2026-12-20', { decisionWhy: 'press “Go” when ready' });
    const f = file(r);
    expect(f).toContain('press “Go” when ready');
    expect(f).toContain('answer “did you win?” in its deal packet on DeedOwl');
    expect(f.replace('press “Go” when ready', '')).not.toMatch(/Your next action|\b[Pp]ress “/);
  });
});

describe('item 11 (T12-2): the passed note names a passed deal’s own last step', () => {
  it('no other property open: "Next: its last step below, then find your next property"', () => {
    const n = azUndone();
    expect(n.t.key).toBe('settle-papers');
    expect(handOffNote(n.d)).toBe('You marked 7 Elm St passed. Next: its last step below, then find your next property in Find deals.');
    press(n.t, 'a', 'Kept with its records: mark it handled');
    expect(handOffNote(loadDeals()[0])).toBe('You marked 7 Elm St passed. Next: find your next property in Find deals.');
  });
  it('another property open: it comes next, and the note says the passed one’s step is still in its packet', () => {
    const other = { id: 'o2', name: '9 Oak Ave', state: 'AZ', county: 'Maricopa', kind: 'listing', plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', stage: 'researching', countyChosen: true, locationConfirmed: true } as Deal;
    const r = azClosed('2027-01-31');
    saveDeals([...loadDeals(), other]);
    press(r.t, 'a', 'I rescinded: note it, then ask my attorney');
    const f = again('a', '2027-02-02T19:00:00Z');
    press(f.t, 'a', 'Purchase undone: mark the deal passed');
    const d = loadDeals().find((x) => x.id === 'a')!;
    expect(handOffNote(d, other)).toBe('You marked 7 Elm St passed. Its last step is still in its deal packet. Next: 9 Oak Ave.');
  });
  it('a passed deal with nothing of its own left keeps the old note (any state)', () => {
    const r = seed({ id: 'n', state: 'NV', kind: 'listing', stage: 'passed' }, [], '2027-02-03');
    expect(handOffNote(r.d)).toBe('You marked 7 Elm St passed. Next: find your next property in Find deals.');
  });
});
