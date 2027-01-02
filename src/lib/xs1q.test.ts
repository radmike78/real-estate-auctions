import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import { BeforeYouCommit } from '../components/CalculatorPage';
import toolkitSource from '../components/ToolkitPage.tsx?raw';
import learnSource from '../components/LearnPage.tsx?raw';
import dealsSource from '../components/DealsPage.tsx?raw';
import planNextSource from '../components/PlanNext.tsx?raw';
import dealPacketSource from '../components/DealPacketPage.tsx?raw';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { EMPTY_PACKET, dealPacketText, loadPacket, nextActionShown, producesLinked, savePacket, type PacketData } from './dealPacket';
import { AZ_NO_ONE_TICK, dealNextTask, stageHint, stageOf, stageTasks, stepHead, taskHeadParts, withoutAlso } from './dealStage';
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
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind']; state: Deal['state'] }, dates: Row[], day: string, more: Partial<PacketData> = {}, ev?: unknown) => {
  const clock = `${day}T19:00:00Z`;
  vi.useFakeTimers(); vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  localStorage.setItem('deedowl.state.v1', deal.state);
  if (ev) localStorage.setItem('deedowl.evidence.v1', JSON.stringify({ [`analyzed:${deal.id}`]: ev }));
  const d = { name: '7 Elm St', county: COUNTY[deal.state], plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates, ...more });
  const now = new Date(clock); const dd = loadDeals().find((x) => x.id === d.id)!; const p = loadPacket(`analyzed:${d.id}`);
  return { d: dd, p, now, t: dealNextTask(dd, p, now) };
};
const evq = (area: string, open: string) => ({ rows: { [area]: { source: '', checked: '', finding: '', open, owner: '', done: false } }, gate: 'investigate' });
const NA = (r: ReturnType<typeof seed>) => dealPacketText(r.d, r.p, r.now).split('\n').find((l) => l.startsWith('NEXT ACTION')) ?? '';
const PAY_ROWS = [row('Sale day', '2027-01-05', true), row('Payment deadline', '2027-01-09', false, 'Me')];
const AZ_AFTER = [row('Sale day', '2026-05-01', true), row('Payment deadline', '2026-05-01', true), row('Certificate of sale recorded', '2026-05-05', true), row('Redemption period ends')];
const AZ_PRESSED = [row('Sale day', '2026-05-01', true), row('Payment deadline', '2026-05-01', true), row('Certificate of sale recorded', '2026-05-05', true), row('Redemption period ends', '2026-11-02', true, 'Me')];

// X1q: the XS-16 lows: TOOLS (T16-1 … T16-3), CLARITY (CL16-1 … CL16-5) and CONTENT (CC16-1 … CC16-4).
describe('item 1 (T16-1): My plan’s “Not sure where to start?” first result is the step’s head, never its “Also”', () => {
  it('CA trustee, Payment deadline tomorrow, an attorney question waiting: the result reads as My plan’s heading (X1q, T16-1)', () => {
    const r = seed({ id: 'c', state: 'CA', kind: 'trustee', stage: 'contract' }, PAY_ROWS, '2027-01-08', { qa: [{ role: 'attorney', q: 'Does the lien survive?', a: '', on: '' }] });
    expect(r.t.also?.to).toBe('pros');
    const head = stepHead(r.t, r.d);
    expect(head).toBe('Tomorrow: Payment deadline for 7 Elm St (who: Me).');
    expect(head).toBe(taskHeadParts(withoutAlso(r.t, r.t.label), r.d.name, r.d.state, r.t.headSplit)[0]);
    const first = toolkitConfig({ label: head, href: r.t.href }).result({ stage: 'start' })[0];
    expect(first.label).toBe('Your next step: Tomorrow: Payment deadline for 7 Elm St (who: Me).');
    expect(first.label).not.toContain('Also:');
  });
  it('ToolkitPage passes stepHead, and My plan’s stage list drops the “Also” too (X1q, T16-1)', () => {
    expect(toolkitSource).toMatch(/toolkitConfig\(\(\(\) => \{ const now = planNow\(\); const t = now\.task; return \{ [^}]*label: stepHead\(t, now\.deal\)/);
    expect(toolkitSource).not.toMatch(/return \{ label: t\.label, href: t\.href \}/);
    // (X1w, T22-3: the list shows a passed Payment deadline's words, listLabel, while another step leads; still without its “Also”)
    /* (X1x, CL23-3: an open task's short listLabel shows even while it leads) */ expect(planNextSource).toMatch(/withoutAlso\(t, \/\* [^*]*\*\/ !t\.done && t\.listLabel \? t\.listLabel : t\.label\)\}\{t\.done && t\.doneLabel/);
  });
  it('the AZ court stage list’s ask step (it is Your next action) carries the Also only on Your next action (X1q, T16-1)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_AFTER, '2026-11-04', {}, evq('occupancy', 'redeemed'));
    expect(r.t.also?.text).toContain('“redeemed”');
    const listed = stageTasks(r.d, 'closed', r.p, r.now).find((x) => x.key === r.t.key && x.also);
    if (listed) expect(withoutAlso(listed, listed.label)).not.toContain('Also: get an answer');
  });
});

describe('items 2, 3, 5 (T16-2, CL16-1, CL16-2, CL16-3): guided Learn', () => {
  it('the h2 is the step’s head and the rest is its own paragraph, as on Home (X1q, T16-2, CL16-1)', () => {
    expect(learnSource).toMatch(/const \[head, rest\] = taskHeadParts\(label, deal\?\.name, deal\?\.state, t\.headSplit, \/\* \(X1r, CL17-4\) \*\/ LEARN_HEAD_WORDS\)/); // (X1r, CL17-4: the same rule, split shorter on Learn)
    expect(learnSource).toContain('<h2 id="learn-next">Your next step</h2>\n        <h3 className="learn-next-head">{head}</h3>'); // (X1r, CL17-4: the head is its own smaller heading under “Your next step”)
    expect(learnSource).toContain('{rest && <p><StepText text={rest} state={deal?.state} /></p>}');
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_AFTER, '2026-11-04', {}, evq('occupancy', 'redeemed'));
    const [head, rest] = taskHeadParts(withoutAlso(r.t, r.t.label), r.d.name, r.d.state, r.t.headSplit);
    expect(head.split(/\s+/).length).toBeLessThan(40);
    expect(rest).toContain('(A.R.S. 12-1286(A))');
  });
  it('the “Also” comes after the step’s button (X1q, CL16-2)', () => {
    const btn = learnSource.indexOf("{planStarted(guidedPlan) ? 'Continue' : 'Start'}");
    const also = learnSource.indexOf('<AlsoNote also={t.also} dealId={deal.id} />');
    expect(btn).toBeGreaterThan(0);
    expect(also).toBeGreaterThan(btn);
    expect(learnSource.indexOf('Or keep reading')).toBeGreaterThan(also);
  });
  it('Learn and My deals name the step’s button on its step, never “press” one they don’t have (X1q, CL16-3)', () => {
    expect(learnSource).toContain('producesLinked(t)');
    expect(dealsSource).toContain('nextActionShown(d, undefined, undefined, undefined, true)');
    expect(dealsSource).not.toContain("'Open its step')");
  });
});

describe('item 5 (CL16-3): the recorded certificate or deed on a page with only a link', () => {
  it('UT court certificate ticked: “Then, on its step, press …”, the tasks appear there (X1q, CL16-3)', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Certificate of sale recorded', '2027-01-07', true)], '2027-01-08');
    expect(r.t.key).toBe('record');
    expect(r.t.produces).toContain('Now press “The certificate of sale is recorded: mark it” (the certificate’s date stays Jan 7, 2027), and the tasks for the wait appear here.'); // (X1r, CL17-3)
    expect(producesLinked(r.t)).toContain('Now, on its step, press “The certificate of sale is recorded: mark it” (the certificate’s date stays Jan 7, 2027), and the tasks for the wait appear there.'); // (X1r, CL17-3)
    expect(nextActionShown(r.d, r.p, r.now, r.t, true)).not.toMatch(/\. (Then|Now) press|appear here/); // (X1r, CL17-3)
    // (the packet and the download keep their own words)
    expect(nextActionShown(r.d, r.p, r.now)).toContain('Now press “The certificate of sale is recorded: mark it”'); // (X1r, CL17-3)
    expect(NA(r)).toContain('Now choose “The certificate of sale is recorded: mark it”'); // (X1r, CL17-3)
  });
  for (const st of ['AZ', 'TX'] as const) it(`${st} deed ticked, nothing paid: the button named on its step, and “Open its step” isn’t said by the text (X1q, CL16-3)`, () => {
    const r = seed({ id: 'x', state: st, kind: 'trustee', stage: 'contract' }, [row('Sale day', '2027-01-05', true), row('Deed recorded', '2027-01-07', true)], '2027-01-08');
    expect(r.t.key).toBe('record');
    const s = nextActionShown(r.d, r.p, r.now, r.t, true);
    expect(s).toContain('You’ll have the recorded deed, already ticked in Key dates. On its step, press “The deed is recorded: mark it” to go on to the new-owner tasks.');
    expect(s).not.toMatch(/Press the button|Open its step/);
  });
});

describe('item 4 (T16-3): “Open its evidence log →” lands on the question’s “Open question” box', () => {
  it('the /evidence route focuses that area’s box below the sticky header, else the heading (X1q, T16-3)', () => {
    expect(dealPacketSource).toMatch(/if \(section === 'evidence' && deal\) \{ const t = setTimeout\(/);
    expect(dealPacketSource).toContain("const box = openQuestionBox(title); if (box) { const r = box.getBoundingClientRect(); const top = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0; if (r.top < top || r.bottom > window.innerHeight) box.scrollIntoView({ block: 'center' }); box.focus({ preventScroll: true }); } else { const h = document.getElementById('packet-evidence');");
  });
});

describe('items 6–8 (CL16-4, CL16-5, CC16-3, CC16-4): Arizona court sale, A.R.S. 12-1282 and 12-1286', () => {
  it('after the owner’s period: the button carries the step’s condition (X1q, CL16-4)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_AFTER, '2026-11-04');
    expect(r.t.label).toContain('If no one redeemed and no creditor still can, mark it handled');
    expect(r.t.tick?.label).toBe('No one redeemed, and no creditor still can: mark it handled');
    expect(AZ_NO_ONE_TICK).toBe(r.t.tick?.label);
    expect(r.t.tick?.row).toBe('Redemption period ends');
  });
  it('Utah and Nevada court sales keep “No one redeemed: mark it handled” (X1q, CL16-4)', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_AFTER, '2026-11-04');
    expect(r.t.tick?.label).toBe('No one redeemed: mark it handled');
  });
  it('after the press: the stage line gives the deed once every period has ended, recorded by the sheriff (X1q, CL16-4, CC16-4)', () => {
    for (const stage of ['closed', 'owned'] as const) {
      const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage, plan: 'flip' }, AZ_PRESSED, '2026-11-04');
      const h = stageHint(stageOf(r.d), r.d);
      expect(h).toMatch(/^No one redeemed: ask the sheriff for the deed, which comes once every redemption period has ended \(A\.R\.S\. 12-1286\(A\)\); within 30 days after signing it, the sheriff records the original and gives you a duplicate original \(A\.R\.S\. 12-1286\(B\)\)[;.]/);
      expect(h).not.toContain('and record it');
    }
  });
  it('the deed step: the sheriff records the original and gives a duplicate; the row and the press are unchanged (X1q, CC16-4)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_PRESSED, '2026-11-04');
    expect(r.t.key).toBe('deed');
    expect(r.t.label).toBe('Get the deed for 7 Elm St from the sheriff, and check that it’s recorded');
    expect(r.t.produces).toBe('the sheriff’s deed. Once every redemption period has ended, the later lien creditors’ 5-day turns included, you hand the sheriff your original certificate of sale, and the sheriff signs the deed (A.R.S. 12-1286(A)); within 30 days after signing it, the sheriff records the original with the county recorder and gives you a duplicate original (A.R.S. 12-1286(B)). Keep the duplicate, check the county recorder’s record that the original is recorded, then mark “Deed delivered (if no one redeemed)” handled in its dates (its date is set to today: change it to the date the original was recorded, from the county recorder’s record or a recorded copy, if different)'); // (X1r, CL17-2, CC17-5: one hand-over; the recording date from the recorder’s record)
    expect(r.t.tick).toMatchObject({ label: 'I have the deed, and it’s recorded: mark it handled', row: 'Deed delivered (if no one redeemed)', who: 'The sheriff' });
    expect(dealPacketText(r.d, r.p, r.now)).toContain('To do: The sheriff records the original deed and gives you a duplicate original within 30 days after signing it (A.R.S. 12-1286(B)): keep the duplicate, and check that the original is recorded.');
  });
  it('a Utah or Nevada court deed step still says to record it (X1q, CC16-4)', () => {
    for (const st of ['UT', 'NV'] as const) {
      const r = seed({ id: 'u', state: st, kind: 'court', stage: 'closed', plan: 'flip' }, AZ_PRESSED.map((x) => (x.what === 'Redemption period ends' ? { ...x, when: '2026-04-30' } : x.what === 'Sale day' || x.what === 'Payment deadline' ? { ...x, when: '2025-04-01' } : x)), '2026-11-04');
      const deed = stageTasks(r.d, 'closed', r.p, r.now).find((x) => x.key === 'deed');
      if (deed) expect(deed.label).toMatch(/^Get the deed for 7 Elm St and record it/);
    }
  });
  it('the certificate step: every period, the owner’s then the creditors’ turns (X1q, CC16-3)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'contract', plan: 'flip' }, [row('Sale day', '2027-01-05', true), row('Certificate of sale recorded', '2027-01-07', true)], '2027-01-08');
    expect(r.t.key).toBe('record');
    expect(r.t.produces).toContain('and the tasks for the wait appear here. The deed comes once every redemption period has ended, if no one redeems: the owner’s 6 months after the sale, then a 5-day turn for each later lien creditor, a creditor whose lien came after the judgment (A.R.S. 12-1282(C), 12-1286(A))'); // (X1r, CL17-3: the press first; CL17-2: the term defined)
    expect(r.t.produces).not.toContain('after the redemption period (6 months after the sale)');
  });
  it('before the end: the stage line names every period (X1q, CL16-5)', () => {
    const r = seed({ id: 'a', state: 'AZ', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_AFTER, '2026-08-01');
    expect(stageHint(stageOf(r.d), r.d)).toBe('A certificate of sale first: insure and maintain it; remodeling before every redemption period ends (the owner’s 6 months after the sale, then each later lien creditor’s 5-day turn, A.R.S. 12-1282(C)) and you have the deed puts that money at risk if someone redeems*.');
  });
  it('a Utah court stage line is unchanged (X1q, CL16-5)', () => {
    const r = seed({ id: 'u', state: 'UT', kind: 'court', stage: 'closed', plan: 'flip' }, AZ_AFTER, '2026-08-01');
    expect(stageHint(stageOf(r.d), r.d)).toContain('Remodeling before the redemption period (180 days after the sale) ends');
  });
});

describe('item 9 (CC16-1, CC16-2): Analyze’s box for a deal passed after a win or after owning, every kind', () => {
  const box = (deal: Partial<Deal> & { state: Deal['state']; kind: Deal['kind'] }, plan: string, saleKind: string) => { seed({ id: 's', stage: 'passed', ...deal }, [], '2027-01-08'); return parse(renderToStaticMarkup(createElement(BeforeYouCommit, { plan, state: deal.state, saleKind, dealId: 's' })).replace(/&nbsp;|\u00a0/g, ' ')); };
  const FORWARD = /before you bid|before you spend more|Keep that cash free|hold repairs and new contracts|Get the answer before|before you rely|before you sign|Who lives there|Insurance from the day|Later years’ taxes|would you accept owning|Wire instructions|Check the day before the sale|Many buyers hold off/;
  const cases: [string, Partial<Deal> & { state: Deal['state']; kind: Deal['kind'] }, string, string][] = [
    ['AZ tax lien, passed from won', { state: 'AZ', kind: 'lien', plan: 'lien', passedFrom: 'won' }, 'lien', 'lien'],
    ['NV listing, passed from owned', { state: 'NV', kind: 'listing', passedFrom: 'owned' }, 'rent', 'listing'],
    ['CA trustee, passed from owned', { state: 'CA', kind: 'trustee', passedFrom: 'owned' }, 'rent', 'trustee'],
    ['TX trustee, passed from won', { state: 'TX', kind: 'trustee', passedFrom: 'won' }, 'flip', 'trustee'],
    ['UT court, passed from owned', { state: 'UT', kind: 'court', passedFrom: 'owned' }, 'rent', 'court'],
    ['CA tax sale, passed from won', { state: 'CA', kind: 'taxSale', passedFrom: 'won' }, 'flip', 'taxSale'],
    ['AZ court, passed from won', { state: 'AZ', kind: 'court', passedFrom: 'won' }, 'flip', 'court'],
  ];
  for (const [name, deal, plan, kind] of cases) it(`${name}: “Check these for the record”, record lines only (X1q, CC16-1, CC16-2)`, () => {
    const h = box(deal, plan, kind);
    expect(h.querySelector('h3')?.text).toBe('Check these for the record');
    expect(h.text).not.toMatch(FORWARD);
    // (X1r, CL17-6: the property named, and a link to its deal packet)
    expect(h.text).toContain('Your records. Keep these papers with 7 Elm St’s records, and ask your own attorney or tax advisor whether any of them still matters for you.');
    expect(h.text).toContain('These are for the record. 7 Elm St’s deal packet keeps its dates, notes and evidence log: Open 7 Elm St’s deal packet →');
  });
  it('the facts stay: the TX rescission and the CA 2924m wait, in the record box (X1q, CC16-2)', () => {
    // (X1r, CC17-2: the same facts, as the rule that applied: past tense, about the deal's buyer)
    expect(box({ state: 'TX', kind: 'trustee', passedFrom: 'won' }, 'flip', 'trustee').text).toContain('the lender or trustee could rescind the sale for 15 days after it, for a reason the law lists (Property Code 51.016).');
    expect(box({ state: 'CA', kind: 'trustee', passedFrom: 'owned' }, 'rent', 'trustee').text).toContain('and you didn’t get the deed until then (Civil Code 2924m).'); // (X1s, CL18-4: “you”, the reader was the buyer)
    expect(box({ state: 'TX', kind: 'trustee', passedFrom: 'won' }, 'flip', 'trustee').text).toContain('The sale’s payment rules that applied:');
  });
  it('passed from Researching keeps “Before you commit” and its to-dos in every kind (X1q, CC16-1)', () => {
    for (const [, deal, plan, kind] of cases) {
      const { passedFrom: _pf, ...rest } = deal;
      const h = box(rest as typeof deal, plan, kind);
      expect(h.querySelector('h3')?.text).toBe('Before you commit, check these');
      expect(h.text).toMatch(/before you bid|before the sale|before you sign or bid/);
    }
  });
});
