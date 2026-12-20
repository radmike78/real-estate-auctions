import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { loadDeals, saveDeals, type Deal } from './analyze';
import { dealPacketText, EMPTY_PACKET, loadPacket, nextAction, packetSections, savePacket, type PacketData } from './dealPacket';
import { beforeDeed, caCourtMoveCaution, dealNextTask, stageHint } from './dealStage';
import TaskActions from '../components/TaskActions';
import { OWNED_KEY } from './owned';

// calows18: LOW batch 18 (round CA-26). California court sales: the sold steps' "doesn't say so" answer names only the
// notice and comes last on the ended step (C26-F2, CL26-1, CL26-4); "no redemption period", not "final" (C26-F1); a typed
// deed date is kept (T26-F3); the "Yes" step can be finished and gives Key dates' dates (CL26-2, CL26-3); a "debt paid"
// pick never makes a surface say "ended" before the 1-year end (T26-F1, T26-F2, CL26-5); weekend and court-holiday ends (C26-F3).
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
const read = (id: string, clock: string) => {
  const now = new Date(clock);
  const d = loadDeals().find((x) => x.id === id)!;
  const p = loadPacket(`analyzed:${d.id}`);
  return { d, p, now, clock, t: dealNextTask(d, p, now) };
};
const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = `${day}T19:00:00Z`;
  vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', deal.state ?? 'CA');
  const d = { name: '7 Elm St', state: 'CA', county: 'Los Angeles', plan: 'rent', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  savePacket(`analyzed:${d.id}`, { ...EMPTY_PACKET, dates });
  return read(d.id, clock);
};
const buttonsOf = (r: ReturnType<typeof seed>) => {
  const tree = TaskActions({ task: r.t, dealId: r.d.id, edit: (f) => savePacket(`analyzed:${r.d.id}`, f(loadPacket(`analyzed:${r.d.id}`))), after: () => {} }) as ReactElement<{ children: unknown }>;
  return (Array.isArray(tree.props.children) ? tree.props.children : [tree.props.children]).filter((x): x is ReactElement<{ children: string; onClick: (e: unknown) => void }> => !!x && typeof x === 'object');
};
const press = (r: ReturnType<typeof seed>, label: string) => {
  const b = buttonsOf(r).find((x) => x.props.children === label);
  if (!b) throw new Error(`no button “${label}” among: ${buttonsOf(r).map((x) => x.props.children).join(' | ')}`);
  b.props.onClick({ currentTarget: {} });
  return read(r.d.id, r.clock);
};
const sale = (day: string): Row[] => [row('Sale day', day, true), row('Payment deadline', day, true)];
const owned = (id: string, boughtOn: string, sold?: { on: string; price: number }) => ({ [OWNED_KEY]: { [id]: { boughtOn, months: [], ...(sold ? { sold } : {}) } } });
const datesLines = (r: ReturnType<typeof seed>) => packetSections(r.d, r.p, r.now).find((s) => s.key === 'dates')!.lines;
const nocert = (s: string): Row[] => [...sale(s), row('Certificate of sale recorded'), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];
const cert = (s: string, c: string): Row[] => [...sale(s), row('Certificate of sale recorded', c, true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')];
const soldOwned = (id: string, bought: string, on: string) => owned(id, bought, { on, price: 300000 });
const pick = (id: string) => ({ [`fsf.bid.analyzed-${id}.v1`]: { redemptionMonths: 3, redemptionRatePct: 10 }, [`fsf.bid.analyzed-${id}.v1.typed.v1`]: ['rulePick_CA_court_caJudicialPaid'] });
const labels = (r: ReturnType<typeof seed>) => buttonsOf(r).map((b) => b.props.children);
const YES = (on: string, who = 'The notice of sale') => row('Notice of sale: sold subject to redemption', on, true, who);
const NO_LABEL = 'The notice doesn’t say so: mark it'; // (calows18, C26-F2 and CL26-4: a sold deal's own label)
const surfaces = (r: ReturnType<typeof seed>) => [stageHint(r.d.stage ?? 'owned', r.d), r.t.label, datesLines(r).join('\n'), dealPacketText(r.d, r.p, r.now), nextAction(r.d, r.p, r.now).text].join('\n');

const ENDED = /has ended|ended \d+ days? ago|— ended|— passed|redemption period is over/;
const PRESS = 'then press “No one redeemed” or “Someone redeemed it” once they answer';

describe('C26-F2, CL26-1, CL26-4 and C26-F1: the sold steps’ answers', () => {
  it('ended: the notice’s own answer comes last, the text says when to press the others, and it records no deed', () => {
    for (const plan of ['rent', 'commercial', 'flip'] as const) {
      const r = seed({ id: `e${plan}`, kind: 'court', stage: 'owned', plan }, nocert('2025-10-01'), '2026-12-10', soldOwned(`e${plan}`, '2025-10-02', '2026-02-15'));
      expect(r.t.label).toContain(`ask the sheriff’s civil office in writing whether anyone redeemed, ${PRESS}.`);
      expect(r.t.label).toMatch(/ If it doesn’t, the sale had no redemption period: get your deed of sale from the levying officer if you don’t have it \(CCP 701\.660\)\.$/);
      expect(r.t.label).not.toMatch(/was final|I got a deed/);
      expect(labels(r)).toEqual(['No one redeemed: mark it handled', 'Someone redeemed it after I sold it: settle the money', NO_LABEL]);
      const no = press(r, NO_LABEL);
      expect(no.p.dates.some((x) => x.what === 'Notice of sale: no redemption (deed of sale)' && x.resolved)).toBe(true);
      expect(no.t.key).toBe('ca-court-sold-no');
    }
  });
  it('before the end: “The notice doesn’t say so” first, as the text; the deed step that follows asks for the deed once', () => {
    const r = seed({ id: 'b1', kind: 'court', stage: 'owned' }, nocert('2026-10-01'), '2026-12-10', soldOwned('b1', '2026-10-02', '2026-12-01'));
    expect(r.t.label).toBe('Check the notice of sale for 7 Elm St: does it say the sale was subject to redemption? If it doesn’t, the sale had no redemption period: get your deed of sale from the levying officer if you don’t have it (CCP 701.660). If it does, someone may still redeem until the period ends (1 year after the sale, or 3 months if the sale paid off the judgment with interest and costs): ask your attorney what that means for your buyer’s title*.');
    expect(labels(r)).toEqual([NO_LABEL, 'It says the sale was subject to redemption: mark it', /* (X1c, TX2-F2) */ 'Someone redeemed it after I sold it: settle the money']);
    const no = press(r, NO_LABEL);
    expect(no.t.key).toBe('ca-court-sold-no');
    expect(labels(no)).toEqual(['I have the deed of sale: mark it handled']);
    // (the unsold question keeps its own label)
    const u = seed({ id: 'b2', kind: 'court', stage: 'owned' }, nocert('2026-10-01'), '2026-12-10', owned('b2', '2026-10-02'));
    expect(labels(u)[0]).toBe('It doesn’t say so, or I got a deed of sale: mark it');
  });
});

describe('T26-F3: a deed date the reader typed is kept', () => {
  it('sold “No” with a future recording date: the row agrees with the step, and the press keeps the date and Who unless the reader has it now', () => {
    const r = seed({ id: 'f1', kind: 'court', stage: 'owned' }, [...sale('2026-10-01'), row('Deed or certificate recorded', '2027-01-05', false, 'Escrow Co'), row('Notice of sale: no redemption (deed of sale)', '2026-10-07', true, 'The notice of sale')], '2026-12-19', soldOwned('f1', '2026-10-02', '2026-12-01'));
    expect(r.t.key).toBe('ca-court-sold-no');
    expect(datesLines(r)).toContain('Jan 5, 2027: Deed or certificate recorded (Escrow Co) — expected: see Your next action');
    // (calows19, T27-F2: a date after today is kept unless the reader says they have it now; then it's today)
    (globalThis as unknown as { window: unknown }).window = { confirm: () => false };
    const kept = press(r, 'I have the deed of sale: mark it handled');
    expect(kept.p.dates.find((x) => x.what === 'Deed or certificate recorded')).toEqual(row('Deed or certificate recorded', '2027-01-05', false, 'Escrow Co'));
    (globalThis as unknown as { window: unknown }).window = { confirm: () => true };
    const done = press(kept, 'I have the deed of sale: mark it handled');
    expect(done.p.dates.find((x) => x.what === 'Deed or certificate recorded')).toMatchObject({ when: '2026-12-19', who: 'Escrow Co', resolved: true });
    expect(done.t.key).not.toBe('ca-court-sold-no');
    delete (globalThis as unknown as { window?: unknown }).window;
  });
  it('after “No one redeemed”, a future deed date: kept too, unless the reader has it now', () => {
    const r = seed({ id: 'f2', kind: 'court', stage: 'owned' }, [...sale('2025-06-01'), row('Certificate of sale recorded', '2025-06-10', true), row('Redemption period ends', '', true), row('Deed delivered (if no one redeemed)', '2027-01-10')], '2026-12-19', soldOwned('f2', '2025-06-02', '2026-11-20'));
    expect(r.t.key).toBe('ca-court-sold-deed');
    expect(datesLines(r)).toContain('Jan 10, 2027: Deed delivered (if no one redeemed) — expected: see Your next action');
    (globalThis as unknown as { window: unknown }).window = { confirm: () => false };
    expect(press(r, 'I have the deed, and it’s recorded: mark it handled').p.dates.find((x) => x.what === 'Deed delivered (if no one redeemed)')).toEqual(row('Deed delivered (if no one redeemed)', '2027-01-10'));
    (globalThis as unknown as { window: unknown }).window = { confirm: () => true };
    const done = press(r, 'I have the deed, and it’s recorded: mark it handled');
    expect(done.p.dates.find((x) => x.what === 'Deed delivered (if no one redeemed)')).toMatchObject({ when: '2026-12-19', resolved: true });
    delete (globalThis as unknown as { window?: unknown }).window;
  });
});

describe('CL26-2 and CL26-3: the sold “Yes” step', () => {
  it('can be finished, says what comes next, and gives the dates Key dates shows', () => {
    const r = seed({ id: 'y1', kind: 'court', stage: 'owned' }, [...nocert('2026-03-01'), YES('2026-03-07')], '2026-12-10', soldOwned('y1', '2026-03-02', '2026-09-01'));
    expect(r.t.key).toBe('ca-court-sold-yes');
    expect(r.t.label).toBe('Ask your attorney what your sale of 7 Elm St on Sep 1, 2026 means for your buyer’s title*: the sale was subject to redemption, so someone may still redeem until Mar 1, 2027; if the sale paid off the judgment with interest and costs, the period ended on Jun 1, 2026. Once the period ends, Your next action asks whether anyone redeemed.');
    expect(r.t.answer).toBe(true);
    expect(labels(r)).toEqual(['I asked my attorney: mark it', /* (X1c, TX2-F2) */ 'Someone redeemed it after I sold it: settle the money']);
    expect(datesLines(r)).toContain('Mar 1, 2027: Redemption period ends (worked out from the sale day; confirm it) — open');
    const a = press(r, 'I asked my attorney: mark it');
    expect(a.p.dates).toHaveLength(r.p.dates.length + 1);
    expect(a.p.dates.find((x) => x.what === 'Asked my attorney about my buyer’s title')).toMatchObject({ when: '2026-12-10', who: 'Me', resolved: true });
    expect(a.t.key).not.toBe('ca-court-sold-yes');
    expect(stageHint('owned', a.d)).toBe('You sold it on Sep 1, 2026, and the sale was subject to redemption: once the period ends (see Key dates), Your next action asks whether anyone redeemed.');
    // (once the 1-year end passes, the redemption step asks)
    const later = read('y1', '2027-03-05T19:00:00Z');
    vi.setSystemTime(new Date('2027-03-05T19:00:00Z'));
    expect(dealNextTask(later.d, later.p, new Date('2027-03-05T19:00:00Z')).label).toMatch(/^The redemption period ended 4 days ago \(Mar 1, 2027\)/);
  });
  it('a typed later end as the row names it; a certificate marked: the row keeps the certificate’s words', () => {
    const t = seed({ id: 'y2', kind: 'court', stage: 'owned', plan: 'commercial' }, [...sale('2026-01-05'), row('Redemption period ends', '2027-03-01'), YES('2026-01-07')], '2026-12-10', soldOwned('y2', '2026-01-06', '2026-11-01'));
    expect(t.t.label).toContain('someone may still redeem until Mar 1, 2027, the date you entered (later than the law’s end of Jan 5, 2027).');
    expect(datesLines(t)).toContain('Mar 1, 2027: Redemption period ends (the date you entered, later than the law’s end of Jan 5, 2027) — open');
    const c = press(seed({ id: 'y3', kind: 'court', stage: 'owned', plan: 'commercial' }, cert('2026-10-01', '2026-10-06'), '2026-12-10', soldOwned('y3', '2026-10-02', '2026-12-01')), 'Mark the sale subject to redemption');
    expect(c.t.label).toContain('Your certificate of sale states which (CCP 729.040(c)(3)).');
    expect(datesLines(c)).toContain('Oct 1, 2027: Redemption period ends (worked out from the sale day; your certificate of sale states the period: confirm it) — open');
  });
});

describe('T26-F1, T26-F2 and CL26-5: a “debt paid” pick never says “ended” before the 1-year end', () => {
  it('(a) sold “Yes”: the attorney step with both ends; after it, the sheriff is asked which', () => {
    for (const plan of ['rent', 'commercial'] as const) {
      const id = `a${plan}`;
      const r = seed({ id, kind: 'court', stage: 'owned', plan }, [...nocert('2026-06-01'), YES('2026-06-07')], '2026-12-19', { ...pick(id), ...soldOwned(id, '2026-06-02', '2026-11-01') });
      expect(r.t.key).toBe('ca-court-sold-yes');
      expect(r.t.label).toContain('so if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), the period ended on Sep 1, 2026; if not, someone may still redeem until Jun 1, 2027. After that, Your next action asks whether anyone redeemed.');
      expect(datesLines(r)).toContain('Sep 1, 2026: Redemption period ends if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick); if not, Jun 1, 2027 — see Your next action');
      expect(surfaces(r)).not.toMatch(ENDED);
      const a = press(r, 'I asked my attorney: mark it');
      // (calows19, T27-F1: the pick window's own answers, and the text that names them)
      // (X1c, item 20: the action first.)
      expect(a.t.label).toBe('Ask the sheriff’s civil office in writing which period applies to 7 Elm St and whether anyone redeemed: the redemption period ended on Sep 1, 2026 (3 months) if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), or runs until Jun 1, 2027 (1 year) if not. Then press the answer that fits once they answer.');
      expect(stageHint('owned', a.d)).toBe('You sold it on Nov 1, 2026, and the sale was subject to redemption: the redemption period ended on Sep 1, 2026 if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), or runs until Jun 1, 2027 if not. See the next step, below.');
      expect(surfaces(a)).not.toMatch(ENDED);
    }
  });
  it('(b) sold, question open: both ends in the step, and a buyer’s-title question', () => {
    const r = seed({ id: 'b3', kind: 'court', stage: 'owned' }, nocert('2026-06-01'), '2026-12-19', { ...pick('b3'), ...soldOwned('b3', '2026-06-02', '2026-11-01') });
    expect(r.t.label).toBe(`Check the notice of sale for 7 Elm St: does it say the sale was subject to redemption? If it does, the redemption period ended on Sep 1, 2026 (3 months) if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), or runs until Jun 1, 2027 (1 year) if not: ask the sheriff’s civil office in writing which applies and whether anyone redeemed, then press the answer that fits once they answer. You sold it on Nov 1, 2026: if the period runs until Jun 1, 2027, you sold before it ends, so ask your attorney what that means for your buyer’s title*. If it doesn’t, the sale had no redemption period: get your deed of sale from the levying officer if you don’t have it (CCP 701.660).`);
    expect(surfaces(r)).not.toMatch(ENDED);
  });
  it('(c) unsold, question open: stage line, row, Next and caution give both ends', () => {
    for (const stage of ['owned', 'closed', 'contract'] as const) {
      const id = `c${stage}`;
      const r = seed({ id, kind: 'court', stage }, [...sale('2026-06-01'), row('Certificate of sale recorded', '2026-06-06', true), row('Redemption period ends'), row('Deed delivered (if no one redeemed)')], '2026-12-19', { ...pick(id), ...(stage === 'owned' ? owned(id, '2026-06-02') : {}) });
      expect(r.t.key).toBe('ca-court-redemption');
      expect(surfaces(r)).not.toMatch(ENDED);
      expect(stageHint(stage, r.d)).toContain('If the sale is subject to redemption, the redemption period ended on Sep 1, 2026 if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), or runs until Jun 1, 2027 if not');
      expect(datesLines(r)).toContain('Sep 1, 2026: Redemption period ends if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick); if not, Jun 1, 2027 — if the notice of sale says the sale is subject to redemption (see Your next action)');
      expect(datesLines(r)).toContain('Next: the notice-of-sale question (see Your next action); if the sale is subject to redemption, the redemption period ended on Sep 1, 2026 if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), or runs until Jun 1, 2027 if not.');
      if (stage !== 'contract') expect(caCourtMoveCaution(r.d, beforeDeed(r.d))).toBe('Check the notice of sale first (Your next action). If it says the sale is subject to redemption, the redemption period ended on Sep 1, 2026 if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), or runs until Jun 1, 2027 if not. Remodeling or a sale before it ends puts that money at risk if someone redeems.*');
    }
  });
  it('T26-F1 and CL26-5: Won paid and the debt-paid question name both ends and the pick; a short row', () => {
    const r = seed({ id: 'w1', kind: 'court', stage: 'contract', plan: 'rent' }, [...sale('2026-06-01'), YES('2026-06-07')], '2026-12-19', pick('w1'));
    expect(r.t.key).toBe('ca-court-paid');
    expect(stageHint('contract', r.d)).toBe('Paid. The redemption period ended on Sep 1, 2026 if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), or runs until Jun 1, 2027 if not (the next step, below, asks which): move it to the next stage once you have the certificate of sale.');
    expect(r.t.label).toMatch(/\. You picked “debt paid” earlier, in Analyze’s “Fix and flip \(fix and sell\)” numbers; that pick set the date on the “Redemption period ends” row in your Key dates to 3 months after the sale\. Your answer here replaces it$/);
    const rowLine = datesLines(r).find((l) => /Redemption period ends/.test(l))!;
    expect(rowLine.split(/\s+/).length).toBeLessThanOrEqual(34); // (was 48, with both dates; CL26-5; calows19, C27-F2: “with interest and costs”)
    expect(surfaces(r)).not.toMatch(ENDED);
  });
  it('after the 1-year end: both ends (calows19, CL27-3); on a flip plan: as before', () => {
    const y = seed({ id: 'z1', kind: 'court', stage: 'owned' }, nocert('2025-06-01'), '2026-12-19', { ...pick('z1'), ...soldOwned('z1', '2025-06-02', '2025-11-01') });
    expect(y.t.label).toContain('If it does, the redemption period has ended, on Sep 1, 2025 if the sale paid off the judgment with interest and costs (your earlier “debt paid” pick), or on Jun 1, 2026 if not: ');
    const f = seed({ id: 'z2', kind: 'court', stage: 'owned', plan: 'flip' }, [...cert('2026-06-01', '2026-06-06'), YES('2026-06-07')], '2026-12-19', { ...pick('z2'), ...owned('z2', '2026-06-02') });
    expect(f.t.label).toBe('The redemption period ended 109 days ago (Sep 1, 2026): ask the sheriff’s civil office in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed.');
  });
});

describe('C26-F3: a California end on a Saturday, Sunday or court holiday', () => {
  // (calows19, CL27-1: the note leads the step, before what to ask and press)
  const NOTE = 'The redemption period’s last day, Sep 5, 2026, was a Saturday, so it may run to the next court day, Sep 8, 2026';
  const paid = [...sale('2026-06-05'), row('Certificate of sale recorded', '2026-06-08', true), YES('2026-06-08'), row('Sale proceeds: covered the debt (3-month redemption)', '2026-06-10', true, 'The levying officer or my attorney')];
  it('names the next court day (Labor Day skipped), asterisked, until it has passed', () => {
    const r = seed({ id: 'h1', kind: 'court', stage: 'owned' }, paid, '2026-09-08', owned('h1', '2026-06-06'));
    // (X1c, item 18: led by what to do and when, as the HOA extension day.)
    expect(r.t.label).toBe(`The redemption period for 7 Elm St may still run today, Sep 8, 2026: wait until after today before you mark that no one redeemed. ${NOTE.replace('The redemption period’s last day', 'Its last day')}, today (CCP 12a; whether it applies is a legal question*). After that day, ask the sheriff’s civil office in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed.`);
    expect(seed({ id: 'h2', kind: 'court', stage: 'owned' }, paid, '2026-09-07', owned('h2', '2026-06-06')).t.label).toMatch(new RegExp(`^The redemption period for 7 Elm St may run to Sep 8, 2026: wait until after that day before you mark that no one redeemed\\. ${NOTE.replace('The redemption period’s last day', 'Its last day')} \\(CCP 12a`)); // (X1c, item 18)
    expect(seed({ id: 'h3', kind: 'court', stage: 'owned' }, paid, '2026-09-09', owned('h3', '2026-06-06')).t.label).not.toContain('CCP 12a');
  });
  it('a court holiday (Thanksgiving), an HOA sale’s 90 days on a Sunday, and a weekday end', () => {
    const t = seed({ id: 'h4', kind: 'court', stage: 'closed' }, [...sale('2025-11-26'), row('Certificate of sale recorded', '2025-11-28', true), YES('2025-11-28'), row('Sale proceeds: not confirmed to cover the debt (1-year redemption)', '2026-06-10', true, 'Me')], '2026-11-27');
    expect(t.t.label).toMatch(/^The redemption period for 7 Elm St may run to Nov 30, 2026: wait until after that day before you mark that no one redeemed\. Its last day, Nov 26, 2026, was a court holiday, so it may run to the next court day, Nov 30, 2026 \(CCP 12a/);
    const h = seed({ id: 'h5', kind: 'hoa', stage: 'closed' }, sale('2026-06-08'), '2026-09-08');
    expect(h.t.label).toContain('Sep 6, 2026, was a Sunday, so it may run to the next court day, Sep 8, 2026, today (CCP 12a');
    const w = seed({ id: 'h6', kind: 'court', stage: 'owned' }, [...sale('2026-06-03'), row('Certificate of sale recorded', '2026-06-08', true), YES('2026-06-08'), row('Sale proceeds: covered the debt (3-month redemption)', '2026-06-10', true, 'The levying officer or my attorney')], '2026-09-08', owned('h6', '2026-06-04'));
    expect(w.t.label).not.toContain('CCP 12a');
  });
  it('the notice-of-sale question open: the note names the end only as one period’s, with the “If it does” outcome', () => {
    const r = seed({ id: 'h7', kind: 'court', stage: 'owned' }, nocert('2026-03-06'), '2027-03-08', soldOwned('h7', '2026-03-07', '2026-11-01'));
    // (calows19, CL27-1: before what to ask and press; calows20, CL28-3: its own sentence, then the day to ask from)
    const note = '. If it was 1 year, it may still run today, Mar 8, 2027, since its last day was a Saturday (CCP 12a*). From Mar 9, 2027, ask the sheriff’s civil office';
    expect(r.t.label).toContain(note);
    expect(r.t.label.indexOf(note)).toBeLessThan(r.t.label.indexOf(' If it doesn’t,'));
  });
});
