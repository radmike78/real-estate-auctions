import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import { BeforeYouCommit } from '../components/CalculatorPage';
import dealPacketSource from '../components/DealPacketPage.tsx?raw';
import learnSource from '../components/LearnPage.tsx?raw';
import decideSource from '../components/DecidePage.tsx?raw';
import lessonSource from '../components/LessonPage.tsx?raw';
import drillSource from '../components/DrillPage.tsx?raw';
import AlsoNote, { alsoShown } from '../components/AlsoNote';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { EMPTY_PACKET, dealPacketText, loadPacket, nextAction, nextActionShown, packetSections, savePacket, type PacketData } from './dealPacket';
import { dealNextTask, stageHint, stageTasks, stepHead, titleInSentence, withoutAlso } from './dealStage';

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
let QUESTION: unknown = { rows: { title: { source: '', checked: '', finding: '', open: 'Is there a federal tax lien?', owner: 'Title company', done: false } }, gate: 'investigate' };
const ask = (area: string, open: string) => { QUESTION = { rows: { [area]: { source: '', checked: '', finding: '', open, owner: '', done: false } }, gate: 'investigate' }; };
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


// X1p: the XS-15 lows: TOOLS (T15-1 … T15-3), CONTENT (CC15-1 … CC15-3) and CLARITY (CL15-1 … CL15-6).
const NA = (r: ReturnType<typeof seed>) => dealPacketText(r.d, r.p, r.now).split('\n').find((l) => l.startsWith('NEXT ACTION')) ?? '';
const SID_ROWS = [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-05', true, 'Me')];
const PAY_ROWS = [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-09', false, 'Me')];

describe('item 1 (T15-1): a short question whose words are in the step still rides as its “Also”, and never hides another', () => {
  it('NV tax sale, evidence question “SID” on the SID step: the Also is there, on the page, My deals and the download (X1p, T15-1)', () => {
    ask('title', 'SID');
    const r = seed({ id: 'n', state: 'NV', kind: 'taxSale', stage: 'contract' }, SID_ROWS, '2027-01-08', {}, true);
    expect(r.t.key).toBe('sid-affidavit');
    const tail = 'Also: get an answer to “SID”, then write it under “Title and liens” in the evidence log and tick that area to close the question.';
    expect(r.t.also?.text).toBe(tail);
    expect(r.t.label.endsWith(` ${tail}`)).toBe(true);
    expect(NA(r)).toContain(tail);
    expect(nextActionShown(r.d, r.p, r.now)).not.toContain('Also:');
  });
  for (const [st, q] of [['CA', 'Payment deadline'], ['UT', 'Payment'], ['AZ', 'deed']] as const) it(`${st} trustee, the question “${q}” behind “Tomorrow: Payment deadline …”: the Also is there (X1p, T15-1)`, () => {
    ask('terms', q);
    const r = seed({ id: 'p', state: st, kind: 'trustee', stage: 'contract' }, PAY_ROWS, '2027-01-08', {}, true);
    expect(r.t.key).toBe('date');
    expect(r.t.also?.text).toMatch(new RegExp(`^Also: get an answer to “${q}”, then write it under “`));
  });
  it('a professional’s question whose words are in the step (“Payment deadline”) rides too, with the evidence log empty (X1p, T15-1)', () => {
    const r = seed({ id: 'q', state: 'CA', kind: 'trustee', stage: 'contract' }, PAY_ROWS, '2027-01-08', { qa: [{ role: 'cpa', q: 'Payment deadline', a: '', on: '' }] });
    expect(r.t.also).toMatchObject({ to: 'pros', text: 'Also: get an answer from your CPA or tax advisor to “Payment deadline”, then record it under “Questions for your professionals” in its deal packet.' });
  });
  it('with both waiting, the evidence question rides first; the professional’s comes up once it closes (one at a time, never both lost) (X1p, T15-1)', () => {
    ask('title', 'SID');
    const r = seed({ id: 'b', state: 'NV', kind: 'taxSale', stage: 'contract' }, SID_ROWS, '2027-01-08', { qa: [{ role: 'cpa', q: 'How is this taxed?', a: '', on: '' }] }, true);
    expect(r.t.also?.to).toBe('evidence');
    localStorage.setItem('deedowl.evidence.v1', JSON.stringify({ 'analyzed:b': { rows: { title: { source: '', checked: '', finding: 'none', open: 'SID', owner: '', done: true } }, gate: 'investigate' } }));
    const t = dealNextTask(r.d, r.p, r.now);
    expect(t.also?.text).toBe('Also: get an answer from your CPA or tax advisor to “How is this taxed?”, then record it under “Questions for your professionals” in its deal packet.');
  });
  it('the question’s own step never carries itself (X1p, T15-1)', () => {
    ask('insurance', 'insurance');
    const r = seed({ id: 'o', state: 'TX', kind: 'taxSale', stage: 'closed' }, [row('Sale day', '2026-12-01', true), row('Payment deadline', '2026-12-01', true)], '2027-01-08', {}, true);
    expect(r.t.key).toBe('open');
    expect(r.t.also).toBeUndefined();
    expect(r.t.label).not.toContain('Also:');
  });
});

describe('item 2 (T15-2): guided-mode pages print the step without its “Also”', () => {
  it('stepHead drops the Also and keeps the head (X1p, T15-2)', () => {
    const bare = seed({ id: 'g', state: 'CA', kind: 'trustee', stage: 'contract' }, PAY_ROWS, '2027-01-08');
    ask('terms', 'Is it occupied?');
    const r = seed({ id: 'g', state: 'CA', kind: 'trustee', stage: 'contract' }, PAY_ROWS, '2027-01-08', {}, true);
    expect(r.t.also).toBeTruthy();
    expect(stepHead(r.t, r.d)).toBe(bare.t.label);
    expect(stepHead(r.t, r.d)).not.toContain('Also:');
  });
  it('Learn, Decide, lessons and drills use it; Learn shows the Also once, as its own paragraph (X1p, T15-2)', () => {
    expect(learnSource).toContain("const label = withoutAlso(t, t.label); const [head, rest] = taskHeadParts(label, deal?.name, deal?.state, t.headSplit, /* (X1r, CL17-4) */ LEARN_HEAD_WORDS); const text = t.text ? withoutAlso(t, t.text, 'text')"); // (X1q, T16-2: the head, as on Home; X1r, CL17-4: Home's rule, split shorter)
    expect(learnSource).toContain('<AlsoNote also={t.also} dealId={deal.id} />'); // (X1q, CL16-2: after the step's button)
    expect(learnSource).not.toContain('{guidedPlan.task.label}');
    expect(decideSource).toContain('stepHead(plan.task, plan.deal)');
    expect(lessonSource).toContain('stepHead(plan.task, plan.deal)');
    expect(drillSource).toContain('stepHead(plan.task, plan.deal)');
    for (const s of [decideSource, lessonSource, drillSource]) expect(s).not.toMatch(/>\{plan\.task\.label\}/);
  });
});

describe('item 3 (CC15-3): the heading reads the same with or without a waiting question', () => {
  for (const [st, kind, rows] of [['CA', 'trustee', PAY_ROWS], ['TX', 'trustee', [row('Sale day', '2027-01-05', true), row('Deed recorded', '2027-01-07', true)]]] as const) it(`${st} ${kind} (X1p, CC15-3)`, () => {
    const bare = seed({ id: 'h', state: st, kind, stage: 'contract' }, [...rows], '2027-01-08');
    ask('title', 'Is there a federal tax lien?');
    const q = seed({ id: 'h', state: st, kind, stage: 'contract' }, [...rows], '2027-01-08', {}, true);
    expect(q.t.also).toBeTruthy();
    expect(withoutAlso(q.t, q.t.label)).toBe(bare.t.label);
    expect(withoutAlso(q.t, q.t.text ?? q.t.label, 'text')).toBe(bare.t.text ?? bare.t.label);
    expect(stepHead(q.t, q.d)).toBe(stepHead(bare.t, bare.d));
    expect(nextActionShown(q.d, q.p, q.now)).toBe(nextActionShown(bare.d, bare.p, bare.now));
  });
});

describe('item 4 (CC15-2): role titles keep their case after “Your team:”', () => {
  it('titleInSentence (X1p, CC15-2)', () => {
    expect(titleInSentence('CPA or tax advisor')).toBe('CPA or tax advisor');
    expect(titleInSentence('Real estate attorney')).toBe('real estate attorney');
  });
  it('no support link anywhere reads “cpa” (X1p, CC15-2)', () => {
    const seen: string[] = [];
    for (const st of ['NV', 'AZ', 'CA', 'UT', 'TX'] as const) for (const kind of ['listing', 'reo', 'taxSale', 'trustee', 'lien'] as const) for (const stage of ['contract', 'closed', 'owned'] as const) {
      const r = seed({ id: 's', state: st, kind, stage }, [row('Closing', '2026-10-01', true), row('Sale day', '2026-10-01', true)], '2027-03-08');
      for (const t of stageTasks(r.d, stage, r.p, r.now)) for (const s of t.support ?? []) if (/^Your team:/.test(s.label)) seen.push(s.label);
    }
    expect(seen).toContain('Your team: CPA or tax advisor');
    expect(seen.filter((x) => /\bcpa\b/.test(x))).toEqual([]);
  });
});

describe('item 5 (CC15-1, T15-3): Arizona court, after the owner’s period: the creditors’ 5-day turns, and the deed only after every period (A.R.S. 12-1282(C), 12-1286(A))', () => {
  const ct = (sale: string, rec: string) => [row('Sale day', sale, true), row('Payment deadline', sale, true), row('Certificate of sale recorded', rec, true), row('Redemption period ends')];
  it('a Sunday end, two days later (X1p, CC15-1)', () => {
    const r = seed({ id: 'z', state: 'AZ', kind: 'court', stage: 'closed' }, ct('2026-05-01', '2026-05-05'), '2026-11-04');
    expect(r.t.label).toMatch(/^The owner’s redemption period ended 2 days ago \(Nov 2, 2026, to be safe\*; its last day was Nov 1, 2026\): ask the sheriff’s civil office in writing whether anyone redeemed\. After the owner’s period, each later lien creditor \(a creditor whose lien came after the judgment\) may redeem, one after another, in a 5-day turn each \(A\.R\.S\. 12-1282\(C\)\), so ask too whether any later lien creditor redeemed or still can\./); // (X1r, CL17-2: one name)
    expect(r.t.label).toMatch(/If no one redeemed and no creditor still can, mark it handled and ask for the deed: the sheriff gives it only once every redemption period has ended \(A\.R\.S\. 12-1286\(A\)\)\.$/);
    expect(kd(r)).toContain('Next: the owner’s redemption period ended 2 days ago (Nov 2, 2026, to be safe*); each later lien creditor (a creditor whose lien came after the judgment) may then redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)): see Your next action.'); // (X1r, CL17-2: one name for the later lien creditors)
    expect(dealPacketText(r.d, r.p, r.now)).toContain('Next: the owner’s redemption period ended 2 days ago (Nov 2, 2026, to be safe*); each later lien creditor (a creditor whose lien came after the judgment) may then redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)): see NEXT ACTION above.'); // (X1r, CL17-2: one name for the later lien creditors)
    /* (X1s, CC18-1: the stage line counts to the same safe day as the step, Key dates, the certificate note and Analyze) */
    expect(stageHint('closed', r.d)).toBe('The owner’s redemption period ended on Nov 2, 2026, to be safe* (its last day was Nov 1, 2026): find out whether anyone redeemed, later lien creditors in their 5-day turns included (A.R.S. 12-1282(C)), then get the deed once every redemption period has ended (A.R.S. 12-1286(A)).');
    expect(r.t.label).not.toMatch(/\bNov (3|7|8), 2026/); // (words, never a computed end for the creditors)
  });
  it('the day it may still run (X1p, CC15-1)', () => {
    const r = seed({ id: 'z', state: 'AZ', kind: 'court', stage: 'closed' }, ct('2026-05-01', '2026-05-05'), '2026-11-02');
    expect(kd(r)).toContain('Next: the owner’s redemption period may still run today, Nov 2, 2026: see Your next action.');
    expect(r.t.label).toContain(': the owner’s redemption period’s last day, Nov 1, 2026, was a Sunday');
    expect(r.t.label).toContain('so ask too whether any later lien creditor redeemed or still can.'); // (X1r, CL17-2)
  });
  it('an ordinary end, the day after (X1p, T15-3)', () => {
    const r = seed({ id: 'z', state: 'AZ', kind: 'court', stage: 'closed' }, ct('2026-05-04', '2026-05-06'), '2026-11-05');
    expect(r.t.label).toMatch(/^The owner’s redemption period ended 1 day ago \(Nov 4, 2026\): ask the sheriff’s civil office/);
    expect(kd(r)).toContain('Next: the owner’s redemption period ended 1 day ago (Nov 4, 2026); each later lien creditor (a creditor whose lien came after the judgment) may then redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)): see Your next action.'); // (X1r, CL17-2: one name for the later lien creditors)
  });
  it('Utah is unchanged: one 180-day period for everyone (URCP 69C(d)) (X1p, CC15-1)', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed' }, ct('2026-05-04', '2026-05-06'), '2026-11-05');
    expect(r.t.label).not.toContain('owner’s');
    expect(kd(r)).not.toContain('owner’s');
  });
});

describe('item 6 (CL15-1): the download puts the Also after the step’s “You’ll have”', () => {
  for (const st of ['NV', 'AZ', 'CA', 'UT', 'TX'] as const) it(`${st} trustee (X1p, CL15-1)`, () => {
    ask('title', 'Is there a federal tax lien?');
    const r = seed({ id: 'w', state: st, kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Deed recorded', '2027-01-07', true)], '2027-01-08', {}, true);
    const line = NA(r);
    expect(r.t.also).toBeTruthy();
    expect(line.indexOf('You’ll have')).toBeGreaterThan(0);
    expect(line.indexOf('Also: get an answer')).toBeGreaterThan(line.indexOf('You’ll have'));
    expect(line.match(/Also: get an answer/g)).toHaveLength(1);
    expect(nextAction(r.d, r.p, r.now).text.endsWith(r.t.also!.text)).toBe(true);
  });
});

describe('item 7 (CL15-2): outside the packet, “in its deal packet” is said once, in the link', () => {
  it('alsoShown and AlsoNote (X1p, CL15-2)', () => {
    const pros = { text: 'Also: get an answer from your real estate attorney to “Does the lien survive?”, then record it under “Questions for your professionals” in its deal packet.', to: 'pros' as const };
    const html = parse(renderToStaticMarkup(createElement(AlsoNote, { also: pros, dealId: 'dx' })).replace(/&nbsp;|\u00a0/g, ' '));
    expect(html.text).toBe('Also: get an answer from your real estate attorney to “Does the lien survive?”, then record it under “Questions for your professionals”. Record their answer in its deal packet →');
    expect(html.text.match(/in its deal packet/g)).toHaveLength(1);
    expect(html.querySelector('a')?.getAttribute('href')).toBe('#/deals/packet/dx/pros');
    const ev = { text: 'Also: get an answer to “X”, then write it under “Title and liens” in the evidence log and tick that area to close the question.', to: 'evidence' as const, area: 'Title and liens' };
    expect(alsoShown(ev)).toBe(ev.text);
  });
});

describe('item 8 (CL15-3): the packet’s pros route focuses the first unanswered “Their answer” box', () => {
  it('(X1p, CL15-3)', () => {
    expect(dealPacketSource).toContain("if (section === 'pros') { const t = setTimeout(() => { const i = loadPacket(key).qa.findIndex((x) => x.q && !x.a);");
    expect(dealPacketSource).toContain("querySelectorAll<HTMLElement>('textarea[aria-label=\"Their answer\"]')[i] : undefined; if (el) {");
    expect(dealPacketSource).toContain("el.focus({ preventScroll: true }); } else {");
  });
});

describe('item 9 (CL15-4): a certificate already ticked: press its button, not “mark the certificate recorded”', () => {
  it('Utah court (X1p, CL15-4)', () => {
    const r = seed({ id: 'c', state: 'UT', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Certificate of sale recorded', '2027-01-07', true)], '2027-01-08');
    expect(r.t.produces).toContain('Now press “The certificate of sale is recorded: mark it” (the certificate’s date stays Jan 7, 2027), and the tasks for the wait appear here.'); // (X1r, CL17-3: “Now”, before the deed's words)
    expect(r.t.produces).not.toContain('Then mark the certificate');
    expect(stageHint('contract', r.d)).not.toContain('nothing is marked paid');
  });
  it('ticked with no date: pressing it sets today, and it still says so (X1p, CL15-4)', () => {
    // (the comparison's seed NV|614)
    const r = seed({ id: 'c', state: 'NV', kind: 'court', stage: 'contract' }, [{ what: 'Certificate of sale recorded', when: '', who: 'Me', resolved: true }, row('Deed recorded', '2026-12-02', false, 'Me'), row('Challenge window ends', '2026-12-08', false, 'Me')], '2026-12-05');
    expect(r.t.key).toBe('record');
    expect(r.t.produces).toContain('Now press “The certificate of sale is recorded: mark it” (its date is set to today: change it to the date on the certificate if different), and the tasks for the wait appear here.'); // (X1r, CL17-3)
  });
  it('a deed: “already ticked in Key dates” (X1p, CL15-4)', () => {
    const r = seed({ id: 'c', state: 'AZ', kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Deed recorded', '2027-01-07', true)], '2027-01-08');
    expect(r.t.produces).toBe('the recorded deed, already ticked in Key dates. Press the button to go on to the new-owner tasks');
  });
});

describe('item 10 (CL15-5): Arizona court Key dates on a weekday end: the owner’s period, then the creditors’ turns', () => {
  it('(X1p, CL15-5)', () => {
    const r = seed({ id: 'k', state: 'AZ', kind: 'court', stage: 'closed' }, [row('Sale day', '2026-05-04', true), row('Payment deadline', '2026-05-04', true), row('Certificate of sale recorded', '2026-05-06', true), row('Redemption period ends')], '2026-08-03');
    const line = 'Next: Redemption period ends, in 93 days: the owner’s redemption period runs until Nov 4, 2026. If the owner doesn’t redeem, each later lien creditor (a creditor whose lien came after the judgment) may then redeem, one after another, in a 5-day turn each (A.R.S. 12-1282(C)).'; // (X1r, CL17-2: one name for the later lien creditors)
    expect(kd(r)).toContain(line);
    expect(dealPacketText(r.d, r.p, r.now)).toContain(line);
    expect(r.t.advance2?.label).toBe('Someone redeemed it: collect the payoff (the owner’s redemption period runs until Nov 4, 2026)');
  });
});

describe('item 11 (CL15-6): a deal passed after a win: the box’s heading and last lines aren’t “before you bid”', () => {
  const box = (deal: Partial<Deal>) => { seed({ id: 's', state: 'TX', kind: 'trustee', stage: 'passed', ...deal }, [], '2027-01-08'); return parse(renderToStaticMarkup(createElement(BeforeYouCommit, { plan: 'flip', state: 'TX', saleKind: 'trustee', dealId: 's' })).replace(/&nbsp;|\u00a0/g, ' ')); };
  it('passed from Won (X1p, CL15-6)', () => {
    const h = box({ passedFrom: 'won' });
    expect(h.querySelector('h3')?.text).toBe('Check these for the record');
    expect(h.text).not.toContain('before you bid');
  });
  it('passed from Researching keeps “Before you commit” (X1p, CL15-6)', () => {
    const h = box({});
    expect(h.querySelector('h3')?.text).toBe('Before you commit, check these');
    expect(h.text).toContain('before you bid');
  });
});
