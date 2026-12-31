import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveDeals, type Deal } from './analyze';
import { dealPacketText, loadPacket, packetSections, type PacketData } from './dealPacket';
import { dealNextTask, stageTasks, trackerStart, holdMonths, rentWaitsForDeed, deedDay, LIVE_IN_ASK, LIVE_IN_NOTE, LIVE_IN_YES, LIVE_IN_NO, type PlanTask } from './dealStage';
import { loadOwned } from './owned';
import { checklistFor } from './analyze';
import { QUESTIONS } from './decide';

// Small Nevada fixes inside the deal step engine (worklist class C, low risk). Each test seeds one saved deal with a
// fixed clock, as the reviewers' harness did, and pins the wording or the button the fix changed.
class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
type Row = PacketData['dates'][number];
const SIDQ = 'SID certificate payoff (if the Treasurer has an SID affidavit for the parcel)';
const SIDY = 'SID certificate payoff (affidavit filed)';
const sale = (when: string): Row => ({ when, what: 'Sale day', who: 'Me', resolved: true });
const paid = (when: string): Row => ({ when, what: 'Payment deadline', who: 'Me', resolved: true });
const offer = (rows: Row[]): Row[] => [{ when: '2026-11-16', what: 'Offer accepted (Day 0)', who: 'Me', resolved: true }, ...rows];

const seed = (deal: Partial<Deal> & { id: string; kind: Deal['kind'] }, dates: Row[], day: string, extra: Record<string, unknown> = {}) => {
  const clock = /T/.test(day) ? day : `${day}T18:00:00Z`;
  vi.setSystemTime(new Date(clock));
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  localStorage.setItem('deedowl.state.v1', 'NV');
  const d = { name: '7 Elm St', state: 'NV', county: 'Clark', plan: 'flip', notes: '', done: [], updatedAt: '2026-11-01T00:00:00Z', countyChosen: true, locationConfirmed: true, ...deal } as Deal;
  saveDeals([d]);
  for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
  localStorage.setItem('deedowl.dealPacket.v1', JSON.stringify({ [`analyzed:${d.id}`]: { dates } }));
  const now = new Date(clock);
  const p = loadPacket(`analyzed:${d.id}`);
  const t = dealNextTask(d, p, now);
  const lines = packetSections(d, p, now).find((x) => x.key === 'dates')!.lines;
  return { d, p, now, t, words: t.text ?? t.label, lines, next: lines.find((x) => /^Next:/.test(x)) ?? '' };
};
const count = (s: string, part: string) => s.split(part).length - 1;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true, addEventListener: () => {} };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
});
afterEach(() => { vi.useRealTimers(); });

describe('Nevada tax sale: SID payoff wording (class C lows)', () => {
  it('C1: the unpaid-win step says who the SID certificate is paid to', () => {
    const one = seed({ id: 'c1', kind: 'taxSale', stage: 'contract' }, [sale('2026-11-17'), { when: '', what: 'Payment deadline', who: 'Me' }, { when: '2026-12-07', what: SIDY, who: 'City of Henderson' }], '2026-11-24');
    expect(one.t.key).toBe('ev-terms');
    expect(one.words).toContain('Pay the special improvement district (SID) certificate to City of Henderson by Dec 7, 2026 too, or the sale is void (NRS 361.595(6)).');
    expect(one.t.tick?.label).toBe('I paid the winning bid: mark it handled');
    // Two open payoffs to different payees: said generally, never one payee's name for both.
    const two = seed({ id: 'c1', kind: 'taxSale', stage: 'contract' }, [sale('2026-11-17'), { when: '', what: 'Payment deadline', who: 'Me' }, { when: '2026-12-07', what: SIDY, who: 'City of Henderson' }, { when: '2026-12-04', what: SIDY, who: 'City of Las Vegas' }], '2026-11-24');
    expect(two.words).toContain('(SID) certificate to the city, town or county that filed the affidavit by Dec 7, 2026 too');
    // No payee typed ("Me"): the same general words.
    const me = seed({ id: 'c1', kind: 'taxSale', stage: 'contract' }, [sale('2026-11-17'), { when: '', what: 'Payment deadline', who: 'Me' }, { when: '2026-12-07', what: SIDY, who: 'Me' }], '2026-11-24');
    expect(me.words).toContain('(SID) certificate to the city, town or county that filed the affidavit by Dec 7, 2026 too');
  });

  it('C6: on the next business day the step asks once whether the sale stands', () => {
    const r = seed({ id: 'c6', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, [sale('2026-11-16'), paid('2026-11-17'), { when: '2026-12-07', what: SIDY, who: 'City of Reno' }], '2026-12-07');
    expect(r.words).toMatch(/^The 20 days for the SID certificate payoff for 7 Elm St ended Dec 6, 2026\./);
    expect(r.words).not.toContain('Ask the Treasurer in writing today whether the sale stands*.');
    expect(count(r.words, 'whether the sale stands*')).toBe(1);
    expect(r.words).toContain('ask the Treasurer in writing whether the sale stands*: don’t mark the sale void before you have that answer.');
    // Two days later the next-business-day sentence is gone, so the plain one stays.
    const later = seed({ id: 'c6', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, [sale('2026-11-16'), paid('2026-11-17'), { when: '2026-12-07', what: SIDY, who: 'City of Reno' }], '2026-12-09');
    expect(count(later.words, 'Ask the Treasurer in writing today whether the sale stands*.')).toBe(1);
  });

  it('C7: an unpaid win past a Sunday deadline keeps the closed-day and next-business-day sentences', () => {
    const r = seed({ id: 'c7', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, [sale('2026-11-16'), { when: '', what: 'Payment deadline', who: 'Me' }, { when: '', what: SIDY, who: 'City of Reno' }], '2026-12-07');
    expect(r.t.key).toBe('ev-terms');
    expect(r.words).toContain('The 20 days for any special improvement district (SID) payoff ended Dec 6, 2026.');
    expect(r.words).toContain('Dec 6, 2026 was a weekend day, when county and city offices were likely closed*.');
    expect(r.words).toContain('(NRS 10.165), here Dec 7, 2026, today.');
    // A weekday deadline adds nothing.
    const wk = seed({ id: 'c7', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, [sale('2026-11-17'), { when: '', what: 'Payment deadline', who: 'Me' }, { when: '', what: SIDY, who: 'City of Reno' }], '2026-12-09');
    expect(wk.words).toContain('The 20 days for any special improvement district (SID) payoff ended Dec 7, 2026.');
    expect(wk.words).not.toContain('NRS 10.165');
  });

  it('C8: in Clark, a next business day that is a Friday says the offices are closed', () => {
    const clark = seed({ id: 'c8', kind: 'taxSale', stage: 'contract' }, [sale('2027-10-22'), paid('2027-10-22'), { when: '', what: SIDY, who: 'City of Henderson' }], '2027-11-12');
    expect(clark.words).toContain('(NRS 10.165), here Nov 12, 2027, today.');
    expect(clark.words).toContain('Nov 12, 2027 is a Friday, when Clark County offices and some city offices are closed*: ask today how you could pay that day (online, or at the city’s office).');
    const washoe = seed({ id: 'c8', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, [sale('2027-10-22'), paid('2027-10-22'), { when: '', what: SIDY, who: 'City of Reno' }], '2027-11-12');
    expect(washoe.words).toContain('(NRS 10.165), here Nov 12, 2027, today.');
    expect(washoe.words).not.toContain('is a Friday');
  });

  it('C9: a countdown to the last open day names that day', () => {
    const r = seed({ id: 'c9', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, [sale('2026-11-16'), paid('2026-11-16'), { when: '2026-12-04', what: SIDY, who: 'Me' }], '2026-11-18');
    expect(r.words).toMatch(/^In 16 days \(Dec 4, 2026\): the last open day before the 20-day deadline for the SID certificate payoff for 7 Elm St/);
    expect(r.words).toContain('The deadline is Dec 6, 2026, 20 days after the sale');
    expect(r.t.days).toBe(16);
    expect(r.next).toBe('Next: the SID certificate payoff (see Your next action).');
    // A weekday deadline counts to the deadline itself, as before.
    const wk = seed({ id: 'c9', kind: 'taxSale', stage: 'contract', county: 'Washoe' }, [sale('2026-11-17'), paid('2026-11-17'), { when: '2026-12-04', what: SIDY, who: 'Me' }], '2026-11-18');
    expect(wk.words).toMatch(/^In 19 days: the 20-day deadline for the SID certificate payoff for 7 Elm St/);
  });

  it('C10, C12: a second payee’s question says “a payoff to … too”, and its Yes renames the row', () => {
    const rows = [sale('2026-11-17'), paid('2026-11-17'), { when: '2026-11-20', what: SIDY, who: 'City of Henderson', resolved: true }, { when: '', what: SIDQ, who: 'Clark County' }];
    const r = seed({ id: 'c10', kind: 'taxSale', stage: 'contract' }, rows, '2026-11-24');
    expect(r.t.key).toBe('sid-affidavit');
    expect(r.t.label).toBe('Did a city, town or county file an SID affidavit for a payoff to Clark County too, on 7 Elm St? Its row in Key dates has no date');
    expect(r.t.redate).toMatchObject({ label: 'Yes, an SID affidavit was filed: I’ll pay it to Clark County by Dec 7, 2026', row: 'SID certificate payoff', as: SIDY, onlyWho: 'Clark County', when: '2026-12-07' });
    // After the 20 days: the same words in the "was it paid" question.
    const late = seed({ id: 'c10', kind: 'taxSale', stage: 'contract' }, rows, '2026-12-09');
    expect(late.t.label).toBe('Was an SID affidavit filed for a payoff to Clark County too, on 7 Elm St, and was it paid by Dec 7, 2026? Its row in Key dates has no date');
    // A blank row that names no payee keeps "another payoff".
    const none = seed({ id: 'c10', kind: 'taxSale', stage: 'contract' }, [...rows.slice(0, 3), { when: '', what: SIDQ, who: '' }], '2026-11-24');
    expect(none.t.label).toBe('Did a city, town or county file an SID affidavit for another payoff on 7 Elm St? Its row in Key dates has no date');
  });

  it('C13: the Next line doesn’t call a passed payment date “due by”', () => {
    const rows = (pay: string) => [sale('2026-11-17'), { when: pay, what: 'Payment deadline', who: 'Me' }, { when: '2026-11-20', what: SIDY, who: 'City of Henderson', resolved: true }, { when: '2026-12-07', what: SIDY, who: 'City of Las Vegas' }];
    const r = seed({ id: 'c13', kind: 'taxSale', stage: 'contract', county: 'Nye' }, rows('2026-11-20'), '2026-12-09');
    expect(r.next).toBe('Next: the SID payoff to City of Las Vegas, whose 20 days ended Dec 7, 2026 (see Your next action), and the winning bid (its payment date, Nov 20, 2026, has passed).');
    const ahead = seed({ id: 'c13', kind: 'taxSale', stage: 'contract', county: 'Nye' }, rows('2026-12-20'), '2026-12-09');
    expect(ahead.next).not.toContain('has passed');
  });

  it('C18: with no Sale day, an SID row ticked for a day still to come gets both added sentences', () => {
    const rows = (resolved: boolean) => [{ when: '', what: 'Sale day', who: '' }, { when: '', what: 'Payment deadline', who: 'Me' }, { when: '2026-12-01', what: SIDY, who: 'City of Henderson', ...(resolved ? { resolved } : {}) }];
    const ticked = seed({ id: 'c18', kind: 'taxSale', stage: 'contract' }, rows(true), '2026-11-24');
    const open = seed({ id: 'c18', kind: 'taxSale', stage: 'contract' }, rows(false), '2026-11-24');
    for (const r of [ticked, open]) {
      expect(r.words).toMatch(/^In 7 days: SID certificate payoff \(affidavit filed\) for 7 Elm St \(who: City of Henderson\)\./);
      expect(count(r.words, 'enter the Sale day in Key dates to see that deadline.')).toBe(1);
      expect(count(r.words, 'Your winning bid isn’t marked paid yet')).toBe(1);
    }
    expect(ticked.words).toBe(open.words);
  });
});

describe('wins and payments (class C lows)', () => {
  it('C16: an unpaid trustee, HOA, sheriff or IRS win with no Sale day has a Next line', () => {
    for (const kind of ['trustee', 'hoa', 'court', 'irs'] as const) {
      const r = seed({ id: 'c16', kind, stage: 'contract' }, [{ when: '', what: 'Sale day', who: '' }, { when: '', what: 'Payment deadline', who: 'Me' }], '2026-11-24');
      expect(r.lines[0]).toMatch(/^Fill in each date from the official notice/);
      expect(r.lines[1]).toBe('Next: the payment, until you mark it paid; enter the Sale day to see your deadlines (see Your next action).');
      expect(r.t.label).toBe('Pay for 7 Elm St as the sale requires. Enter the Sale day in Key dates to see your deadlines.');
    }
    // With the Sale day in, the usual line.
    const dated = seed({ id: 'c16', kind: 'hoa', stage: 'contract' }, [sale('2026-11-17'), { when: '', what: 'Payment deadline', who: 'Me' }], '2026-11-24');
    expect(dated.next).toBe('Next: the payment, until you mark it paid (see Your next action).');
    // Not once it's marked paid, and not for an offer.
    const paidUp = seed({ id: 'c16', kind: 'hoa', stage: 'contract' }, [{ when: '', what: 'Sale day', who: '' }, { when: '', what: 'Payment deadline', who: 'Me', resolved: true }], '2026-11-24');
    expect(paidUp.lines.join(' ')).not.toContain('enter the Sale day to see your deadlines');
  });

  it('C21: a lien’s typed payment date that has passed says what each answer means', () => {
    const r = seed({ id: 'c21', kind: 'lien', plan: 'lien', stage: 'contract' }, [sale('2026-11-02'), { when: '2026-11-03', what: 'Payment deadline', who: 'Me' }], '2026-11-24');
    expect(r.words).toBe('Overdue by 21 days: Payment deadline for 7 Elm St (who: Me). If you paid, mark it handled. If you didn’t pay in time, the certificate isn’t yours (NRS 271.560): mark the deal passed. If you were an alternate and it went to someone else, mark the deal passed too. Not sure? Ask the treasurer that held the sale.');
    expect(r.t.tick?.label).toBe('I paid: mark it handled');
    expect(r.t.advance2?.label).toBe('I didn’t pay, or it went to someone else: mark it passed');
    const washoe = seed({ id: 'c21', kind: 'lien', plan: 'lien', stage: 'contract', county: 'Washoe' }, [sale('2026-11-02'), { when: '2026-11-03', what: 'Payment deadline', who: 'Me' }], '2026-11-24');
    expect(washoe.words).toContain('the certificate isn’t yours (NRS 271.560): mark the deal passed. Not sure?');
    expect(washoe.words).not.toContain('alternate');
  });

  it('C22: a certificate or deed row that already has its date keeps it, and the step says so', () => {
    const r = seed({ id: 'c22', kind: 'hoa', stage: 'contract' }, [sale('2026-11-04'), paid('2026-11-04'), { when: '2026-11-10', what: 'Certificate of sale recorded', who: 'Me', resolved: true }], '2026-11-24');
    expect(r.t.key).toBe('record');
    expect(r.t.produces).toContain('Now press “The certificate of sale is recorded: mark it” (the certificate’s date stays Nov 10, 2026), and the tasks for the wait appear here.'); // (X1p, CL15-4: the row is ticked, so name the button; X1r, CL17-3: “Now”, before the deed's words)
    expect(r.t.produces).not.toContain('set to today');
    // No date yet: today is used, as before.
    const blank = seed({ id: 'c22', kind: 'hoa', stage: 'contract' }, [sale('2026-11-04'), paid('2026-11-04')], '2026-11-24');
    const rec = stageTasks(blank.d, 'contract', blank.p, blank.now).find((x) => x.key === 'record')!;
    expect(rec.produces).toContain('Then mark the certificate recorded (its date is set to today: change it to the date on the certificate if different)');
    // The deed after the wait: a date already typed on its row is kept by the button.
    const deedRows = (when: string): Row[] => [sale('2026-08-04'), paid('2026-08-04'), { when: '2026-08-10', what: 'Certificate of sale recorded', who: 'Me', resolved: true }, { when: '2026-10-03', what: 'Redemption period ends', who: 'Me', resolved: true }, { when, what: 'Deed delivered (if no one redeemed)', who: '' }];
    const deed = (when: string) => { const s = seed({ id: 'c22', kind: 'hoa', stage: 'closed' }, deedRows(when), '2026-11-24'); return stageTasks(s.d, 'closed', s.p, s.now).find((x) => x.key === 'deed')!.produces; };
    expect(deed('2026-11-20')).toContain('handled in its dates (its date stays Nov 20, 2026: change it to the recording date on the deed if different)');
    expect(deed('')).toContain('handled in its dates (its date is set to today: change it to the recording date on the deed if different)');
    expect(deed('2026-12-20')).toContain('(its date is set to today: change it to the recording date on the deed if different)');
  });

  it('C36: “Wait for the 90-day limit” keeps the wait with the reader', () => {
    const r = seed({ id: 'c36', kind: 'trustee', stage: 'closed' }, [sale('2026-11-02'), paid('2026-11-02'), { when: '2026-11-10', what: 'Deed recorded', who: 'Trustee', resolved: true }], '2026-12-14');
    expect(r.t.redate).toMatchObject({ label: 'Wait for the 90-day limit: move the end to Jan 31, 2027', row: 'Challenge window ends', when: '2027-01-31', who: 'Me, with my title company' });
    expect(r.t.tick?.who).toBe('Your title company');
  });

  it('C37: a period that ended on a Sunday says so the next morning, with the law and an asterisk', () => {
    const hoa = (day: string) => seed({ id: 'c37', kind: 'hoa', stage: 'closed' }, [sale('2026-11-04'), paid('2026-11-04'), { when: '2026-11-10', what: 'Certificate of sale recorded', who: 'Me', resolved: true }], day);
    const note = ' Jan 3, 2027 was a Sunday: Nevada law lets an act the law sets for a Sunday or a legal holiday be done on the next business day (NRS 10.165), here Jan 4, 2027, today. Whether that covers a redemption is a legal question*: ask again after that day before counting on the answer.';
    const r = hoa('2027-01-04');
    expect(r.words).toBe(`The redemption period ended 1 day ago (Jan 3, 2027): ask the HOA’s foreclosure agent in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed.${note}`);
    expect(r.t.tick?.label).toBe('No one redeemed: mark it handled');
    // Once the next business day has passed, the plain step.
    expect(hoa('2027-01-05').words).toBe('The redemption period ended 2 days ago (Jan 3, 2027): ask the HOA’s foreclosure agent in writing whether anyone redeemed. If no one did, mark it handled and ask for the deed.');
    // A trustee's challenge window worked out to a Sunday (deed recorded Nov 6, 2026).
    const tr = (day: string) => seed({ id: 'c37t', kind: 'trustee', stage: 'closed' }, [sale('2026-11-02'), paid('2026-11-02'), { when: '2026-11-06', what: 'Deed recorded', who: 'Trustee', resolved: true }], day).words;
    expect(tr('2026-12-07')).toContain('Dec 6, 2026 was a Sunday: Nevada law lets an act the law sets for a Sunday or a legal holiday be done on the next business day (NRS 10.165), here Dec 7, 2026, today. Whether that covers the time to file a challenge is a legal question*');
    expect(tr('2026-12-08')).not.toContain('NRS 10.165');
    // An IRS sale's redemption is federal: no Nevada sentence. (Sale Jul 7, 2026 + 180 days = Jan 3, 2027.)
    const irs = seed({ id: 'c37i', kind: 'irs', stage: 'closed' }, [sale('2026-07-07'), paid('2026-07-07'), { when: '2026-07-10', what: 'Certificate of sale received', who: 'Me', resolved: true }], '2027-01-04');
    expect(irs.words).not.toContain('NRS 10.165');
  });

  it('C39: the “won” button comes with the sale day, not a week before it', () => {
    const bid = (saleDay: string, day: string): PlanTask => { const s = seed({ id: 'c39', kind: 'hoa', stage: 'offer' }, [{ when: saleDay, what: 'Sale day', who: 'Me' }], day); return stageTasks(s.d, 'offer', s.p, s.now).find((x) => x.key === 'bid')!; };
    const early = bid('2026-12-15', '2026-12-08');
    expect(early.label).toBe('Register and bid on 7 Elm St, up to your maximum');
    expect(early.advance).toBeUndefined();
    expect(bid('2026-12-15', '2026-12-15').advance?.label).toBe('I won the bid: mark it won');
    expect(bid('2026-12-15', '2026-12-16').advance?.label).toBe('I won the bid: mark it won');
    // No Sale day entered: the button stays, so the win can still be marked.
    expect(bid('', '2026-12-08').advance?.label).toBe('I won the bid: mark it won');
    // On the sale day the leading step still carries it.
    const day = seed({ id: 'c39', kind: 'hoa', stage: 'offer' }, [{ when: '2026-12-15', what: 'Sale day', who: 'Me' }], '2026-12-15');
    expect(day.t.advance?.label).toBe('I won the bid: mark it won');
  });

  it('C44: on the sale day the Next line is about the sale, and keeps the open registration in view', () => {
    const r = seed({ id: 'c44', kind: 'court', stage: 'offer', county: 'Washoe' }, [{ when: '2026-11-22', what: 'Bidder registration (if required)', who: 'Me' }, { when: '2026-11-24', what: 'Sale day', who: 'Me' }], '2026-11-24');
    expect(r.t.label).toMatch(/^Today in Nevada is the sale day for 7 Elm St/);
    expect(r.next).toBe('Next: Sale day, today in Nevada (Bidder registration is still open)');
    // The day before, the overdue registration is still the Next line.
    const before = seed({ id: 'c44', kind: 'court', stage: 'offer', county: 'Washoe' }, [{ when: '2026-11-22', what: 'Bidder registration (if required)', who: 'Me' }, { when: '2026-11-24', what: 'Sale day', who: 'Me' }], '2026-11-23');
    expect(before.next).toMatch(/^Next: Bidder registration \(if required\), overdue by 1 day/);
  });
});

describe('offers under contract and the reader’s rows (class C lows)', () => {
  it('C24: a reminder the reader added that is past its date is listed as overdue', () => {
    const r = seed({ id: 'c24', kind: 'listing', plan: 'rent', stage: 'contract' }, offer([{ when: '2026-11-18', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-11-30', what: 'Inspection period ends', who: 'Me' }, { when: '2026-12-18', what: 'Closing', who: 'Title' }, { when: '2026-11-22', what: 'Send repair request to seller', who: 'Me', own: true }, { when: '2026-11-23', what: 'Call the roofer', who: 'Me', own: true }, { when: '2026-11-26', what: 'Get insurance quote', who: 'Me', own: true }]), '2026-11-24');
    expect(r.lines).toContain('Nov 22, 2026: Send repair request to seller (Me) — open, overdue by 2 days');
    expect(r.lines).toContain('Nov 23, 2026: Call the roofer (Me) — open, overdue by 1 day');
    expect(r.lines).toContain('Nov 26, 2026: Get insurance quote (Me) — open');
    expect(r.lines).toContain('Nov 30, 2026: Inspection period ends (Me) — open');
    expect(r.next).toBe('Next: Inspection period ends, in 6 days');
  });

  it('C27: a countdown to the seller’s disclosure form doesn’t promise “the deadline met”', () => {
    const r = seed({ id: 'c27', kind: 'reo', plan: 'rent', stage: 'contract', name: '12 Bank Ct' }, [{ when: '2026-12-07', what: 'Offer accepted (Day 0)', who: 'Me', resolved: true }, { when: '2026-12-08', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-12-14', what: 'Seller’s disclosure form due', who: 'Seller' }, { when: '2026-12-17', what: 'Inspection period ends', who: 'Me', resolved: true }, { when: '2027-01-12', what: 'Closing', who: 'Title' }], '2026-12-09');
    expect(r.t.label).toBe('In 5 days: Seller’s disclosure form due for 12 Bank Ct (who: Seller).');
    expect(r.t.produces).toBe('the seller’s disclosure form in hand, or a note in its deal packet that it didn’t arrive');
    // The reader's own deadlines keep the usual words.
    const insp = seed({ id: 'c27', kind: 'reo', plan: 'rent', stage: 'contract', name: '12 Bank Ct' }, [{ when: '2026-12-07', what: 'Offer accepted (Day 0)', who: 'Me', resolved: true }, { when: '2026-12-08', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-12-14', what: 'Appraisal deadline', who: 'Me' }, { when: '2027-01-12', what: 'Closing', who: 'Title' }], '2026-12-09');
    expect(insp.t.label).toBe('In 5 days: Appraisal deadline for 12 Bank Ct (who: Me).');
    expect(insp.t.produces).toBe('the deadline met, with what you did noted in its deal packet');
  });

  it('C29: unpaid earnest money is “overdue” on the Next line; a period still “ended”', () => {
    const r = seed({ id: 'c29', kind: 'listing', plan: 'rent', stage: 'contract' }, offer([{ when: '2026-11-18', what: 'Earnest money due', who: 'Me' }, { when: '2026-12-20', what: 'Closing', who: 'Title' }]), '2026-11-24');
    expect(r.next).toBe('Next: Earnest money due, overdue by 6 days: see Your next action');
    const insp = seed({ id: 'c29', kind: 'listing', plan: 'rent', stage: 'contract' }, offer([{ when: '2026-11-18', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-11-23', what: 'Loan approval deadline', who: 'Lender' }, { when: '2026-12-20', what: 'Closing', who: 'Title' }]), '2026-11-24');
    expect(insp.next).toBe('Next: Loan approval deadline, ended 1 day ago: see Your next action');
  });

  it('C30: the Next line lists the closing when the step, not the line, names it', () => {
    const r = seed({ id: 'c30', kind: 'listing', plan: 'rent', stage: 'contract', name: '21 Birch Ln' }, offer([{ when: '2026-11-19', what: 'Earnest money due', who: 'Me' }, { when: '2026-11-27', what: 'Inspection period ends', who: 'Me' }, { when: '2026-12-07', what: 'Appraisal deadline', who: 'Lender' }, { when: '2026-12-08', what: 'Loan approval deadline', who: 'Lender' }, { when: '2026-12-09', what: 'Closing', who: 'Title' }]), '2026-12-08');
    expect(r.t.key).toBe('deposit-sent');
    expect(r.t.label).toBe('Closing for 21 Birch Ln is tomorrow (Dec 9, 2026), and the earnest money (due Nov 19, 2026) isn’t marked received: did escrow receive it? If it wasn’t sent, call your agent and escrow today. Also still open in Key dates: Inspection period ends (passed Nov 27, 2026); Appraisal deadline (passed Dec 7, 2026); Loan approval deadline (today, Dec 8, 2026).');
    expect(r.next).toBe('Next: Earnest money due, overdue by 19 days: see Your next action. Also still open in Key dates: Inspection period ends (passed Nov 27, 2026); Appraisal deadline (passed Dec 7, 2026); Loan approval deadline (today, Dec 8, 2026); Closing (tomorrow, Dec 9, 2026).');
  });

  it('C31: a property name that contains a row’s name doesn’t hide that row; the passed-closing step doesn’t list its own renamed row', () => {
    const named = (name: string) => seed({ id: 'c31', kind: 'listing', plan: 'rent', stage: 'contract', name }, offer([{ when: '2026-11-19', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-12-08', what: 'Inspection period ends', who: 'Me' }, { when: '2026-12-09', what: 'Closing', who: 'Title' }]), '2026-12-08');
    const plain = named('21 Birch Ln'); const tricky = named('Birch Ln (Closing Dec 9)');
    const ends = 'ends today (Dec 8, 2026): finish your inspections and decide before it ends. Once you’ve decided to go ahead, mark it handled; if you cancel, do it in writing in time, as your contract allows*. Also still open in Key dates: Closing (tomorrow, Dec 9, 2026).';
    expect(plain.t.label).toBe(`The inspection period for 21 Birch Ln ${ends}`);
    expect(tricky.t.label).toBe(`The inspection period for Birch Ln (Closing Dec 9) ${ends}`);
    expect(tricky.next).toBe('Next: Inspection period ends, today in Nevada. Also still open in Key dates: Closing (tomorrow, Dec 9, 2026).');
    const ext = seed({ id: 'c31b', kind: 'listing', plan: 'commercial', stage: 'contract', county: 'Nye', name: '21 Birch Ln' }, [{ when: '2026-11-16', what: 'Contract signed', who: 'Me', resolved: true }, { when: '2026-11-19', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-12-05', what: 'Closing - extended once', who: 'Title' }, { when: '2026-12-07', what: 'Loan approval deadline', who: 'Lender' }], '2026-12-08');
    expect(ext.t.label).toBe('The closing date for 21 Birch Ln (Dec 5, 2026) has passed: if it closed, mark it closed; if it moved, type the new closing date on the Closing row in Key dates. Also still open in Key dates: Loan approval deadline (passed Dec 7, 2026).');
    expect(ext.t.advance?.label).toBe('It closed: mark it closed');
  });

  it('C31, C32: a closing-week step doesn’t list its own renamed Closing row, and a step ending on an asterisk keeps its full stop', () => {
    const rows = (closing: string, more: Row[] = []) => offer([{ when: '2026-11-19', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-11-25', what: 'Inspection period ends', who: 'Me', resolved: true }, { when: '', what: 'Seller’s disclosure form due', who: 'Seller' }, { when: '2026-12-07', what: closing, who: 'Title' }, ...more]);
    const ask = 'Closing for 9 Oak St is today (Dec 7, 2026): did the seller’s disclosure form arrive at least 10 days before closing? If it didn’t, you can cancel before closing without penalty (NRS 113.150(1)); ask your agent or attorney whether your sale requires one*';
    for (const closing of ['Closing', 'Closing - extended once']) {
      const r = seed({ id: 'c32', kind: 'listing', plan: 'rent', stage: 'contract', name: '9 Oak St' }, rows(closing), '2026-12-07');
      expect(r.t.key).toBe('disclosure-check');
      expect(r.t.label).toBe(ask);
    }
    const more = seed({ id: 'c32', kind: 'listing', plan: 'rent', stage: 'contract', name: '9 Oak St' }, rows('Closing', [{ when: '2026-12-08', what: 'Appraisal deadline', who: 'Lender' }]), '2026-12-07');
    expect(more.t.key).toBe('disclosure-check');
    expect(more.t.label).toBe(`${ask}. Also still open in Key dates: Appraisal deadline (tomorrow, Dec 8, 2026).`);
    // The earnest step at closing: the renamed Closing row isn't in the step, and is on the Next line (which doesn't name it).
    const earnest = seed({ id: 'c32', kind: 'listing', plan: 'rent', stage: 'contract', name: '9 Oak St' }, offer([{ when: '2026-11-19', what: 'Earnest money due', who: 'Me' }, { when: '2026-12-08', what: 'Closing - extended once', who: 'Title' }]), '2026-12-07');
    expect(earnest.t.label).toBe('Closing for 9 Oak St is tomorrow (Dec 8, 2026), and the earnest money (due Nov 19, 2026) isn’t marked received: did escrow receive it? If it wasn’t sent, call your agent and escrow today.');
    expect(earnest.next).toBe('Next: Earnest money due, overdue by 18 days: see Your next action. Also still open in Key dates: Closing - extended once (tomorrow, Dec 8, 2026).');
  });

  it('C31: a short sale’s passed-closing step still leaves out the lender’s deadline it is about, and its renamed Closing row', () => {
    const r = seed({ id: 'c31s', kind: 'short', plan: 'rent', stage: 'contract', name: '9 Oak St' }, [{ when: '2026-11-16', what: 'Contract signed', who: 'Me', resolved: true }, { when: '2026-11-19', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-12-09', what: 'Lienholder approval deadline (from the short sale addendum)', who: 'Lender' }, { when: '', what: 'Approval notice received (dates count from here)', who: 'Lender' }, { when: '2026-12-08', what: 'Loan approval deadline', who: 'Lender' }, { when: '2026-11-26', what: 'Closing - extended once', who: 'Title' }], '2026-12-08');
    expect(r.t.label).toBe('The closing date (Nov 26, 2026) has passed without the lender’s approval for 9 Oak St: ask your agent and escrow, in writing, for a new closing date or whether to cancel under the short sale addendum*. A new date? Type it on the Closing row in Key dates. Also still open in Key dates: Loan approval deadline (today, Dec 8, 2026).');
    expect(r.next).toBe('Next: Closing - extended once, date passed 12 days ago (no approval yet): see Your next action. Also still open in Key dates: Loan approval deadline (today, Dec 8, 2026).');
  });

  it('C33: the calendar step says what is still missing', () => {
    const r = seed({ id: 'c33', kind: 'listing', plan: 'rent', stage: 'contract', name: '21 Birch Ln' }, offer([{ when: '2026-11-19', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '', what: 'Inspection period ends', who: 'Me' }, { when: '2026-12-20', what: 'Closing', who: '' }]), '2026-11-17');
    expect(r.t.key).toBe('dates');
    expect(r.t.label).toBe('Put 21 Birch Ln’s contract deadlines on its calendar. Still missing: the date for Inspection period ends, and who handles Closing');
    // One thing missing keeps its own wording.
    const one = seed({ id: 'c33', kind: 'listing', plan: 'rent', stage: 'contract', name: '21 Birch Ln' }, offer([{ when: '2026-11-19', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '', what: 'Inspection period ends', who: 'Me' }, { when: '2026-12-20', what: 'Closing', who: 'Title' }]), '2026-11-17');
    expect(one.t.label).toBe('Add the date for Inspection period ends for 21 Birch Ln');
  });

  it('C34: “It closed” also ticks the open Closing row', () => {
    const rows = (closing: Row[]) => offer([{ when: '2026-11-19', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-11-25', what: 'Inspection period ends', who: 'Me', resolved: true }, ...closing]);
    const r = seed({ id: 'c34', kind: 'listing', plan: 'rent', stage: 'contract', name: '21 Birch Ln' }, rows([{ when: '2026-12-05', what: 'Closing', who: 'Title' }]), '2026-12-08');
    expect(r.t.label).toMatch(/^The closing date for 21 Birch Ln \(Dec 5, 2026\) has passed/);
    expect(r.t.advance).toEqual({ stage: 'closed', label: 'It closed: mark it closed', ticks: ['Closing'] });
    // Already ticked, or no Closing row: the button only moves the stage, as before.
    const done = seed({ id: 'c34', kind: 'listing', plan: 'rent', stage: 'contract', name: '21 Birch Ln' }, rows([{ when: '2026-12-05', what: 'Closing', who: 'Title', resolved: true }]), '2026-12-08');
    expect(done.t.advance).toEqual({ stage: 'closed', label: 'It closed: mark it closed' });
    const none = seed({ id: 'c34', kind: 'listing', plan: 'rent', stage: 'contract', name: '21 Birch Ln' }, rows([]), '2026-12-08');
    expect(stageTasks(none.d, 'contract', none.p, none.now).find((x) => x.key === 'close')!.advance).toEqual({ stage: 'closed', label: 'It closed: mark it closed' });
  });

  it('C42: after “Start tracking it” the flip’s tracking step says tracking has started', () => {
    const rows = offer([{ when: '2026-11-19', what: 'Earnest money due', who: 'Me', resolved: true }, { when: '2026-12-01', what: 'Closing', who: 'Title', resolved: true }]);
    const label = (owned?: unknown) => { const s = seed({ id: 'c42', kind: 'listing', plan: 'flip', stage: 'closed', name: '3 Flip Ct' }, rows, '2026-12-08', owned ? { 'deedowl.owned.v1': { c42: owned } } : {}); return stageTasks(s.d, 'closed', s.p, s.now).find((x) => x.key === 'owned')!; };
    expect(label().label).toBe('Track 3 Flip Ct’s repair and holding costs against your budget');
    const started = label({ boughtOn: '2026-12-01', months: [] });
    expect(started.label).toBe('Tracking has started for 3 Flip Ct: record each month’s repair and holding costs against your budget, starting with the first month');
    expect(started.done).toBe(false);
    expect(label({ boughtOn: '2026-12-01', months: [{ month: '2026-12', rent: 0, costs: 500, note: '' }] }).done).toBe(true);
  });

  it('C43: Investigate is a choice, not the decision: the step and the part both say so', () => {
    const run = (gate: string, stage: 'researching' | 'contract') => {
      const s = seed({ id: 'c43', kind: 'hoa', stage }, [], '2026-11-24', { 'deedowl.evidence.v1': { 'analyzed:c43': { rows: {}, gate } } });
      localStorage.setItem('deedowl.dealPacket.v1', JSON.stringify({ 'analyzed:c43': { dates: [], decisionWhy: 'The roof bid isn’t in yet' } }));
      const p = loadPacket('analyzed:c43');
      return { decide: stageTasks(s.d, 'researching', p, s.now).find((x) => x.key === 'decide')!, part: packetSections(s.d, p, s.now).find((x) => x.key === 'decision')! };
    };
    const inv = run('investigate', 'researching');
    expect(inv.decide.label).toBe('You chose Investigate for 7 Elm St: when that’s settled, choose Pass or Proceed under “Your decision”');
    expect(inv.decide.done).toBe(false);
    expect(inv.part.status).toBe('started');
    const go = run('proceed', 'researching');
    expect(go.decide.label).toBe('Decide on 7 Elm St: pass, or go on to bidding');
    expect(go.decide.done).toBe(true);
    expect(go.part.status).toBe('done');
    // After the win it's a record: its status isn't reopened.
    expect(run('investigate', 'contract').part.status).toBe('done');
  });

  it('C41: the download doesn’t call an evidence part with an open question “from before you won”', () => {
    const text = (open: string) => {
      const s = seed({ id: 'c41', kind: 'hoa', stage: 'closed' }, [sale('2026-11-04'), paid('2026-11-04'), { when: '2026-11-10', what: 'Certificate of sale recorded', who: 'Me', resolved: true }], '2026-11-24', { 'deedowl.evidence.v1': { 'analyzed:c41': { rows: { sale: { source: 'notice', checked: '2026-11-01', finding: 'ok', open: '', owner: '', done: true }, title: { source: '', checked: '', finding: '', open, owner: '', done: false } }, gate: '' } } });
      return dealPacketText(s.d, s.p, s.now);
    };
    expect(text('Who can redeem?')).toContain('WHAT YOU’VE VERIFIED, AND WHAT’S OPEN [partly filled in]');
    expect(text('')).toContain('WHAT YOU’VE VERIFIED, AND WHAT’S OPEN [partly filled in: from before you won]');
  });
});

describe('B30: a rental’s record starts when rent can realistically be collected', () => {
  const cert = (when: string): Row => ({ when, what: 'Certificate of sale recorded', who: 'Me', resolved: true });
  const ended = (when: string): Row => ({ when, what: 'Redemption period ends', who: 'Me', resolved: true });
  const deed = (when: string, resolved = true): Row => ({ when, what: 'Deed delivered (if no one redeemed)', who: 'The sheriff', resolved });
  const won = [sale('2026-12-15'), paid('2026-12-15'), cert('2026-12-22')];

  it('a sheriff, HOA or IRS rental starts at the deed’s date, not the sale day', () => {
    for (const [kind, end, got] of [['court', '2027-12-15', '2027-12-20'], ['hoa', '2027-02-13', '2027-02-20'], ['irs', '2027-06-13', '2027-06-20']] as const) {
      const s = seed({ id: `b30${kind}`, kind, plan: 'rent', stage: 'owned' }, [...won, ended(end), deed(got)], '2028-01-10');
      expect(rentWaitsForDeed(s.d)).toBe(true);
      expect(deedDay(s.p, '2028-01-10')).toBe(got);
      expect(trackerStart(s.d, s.p, '2028-01-10')).toBe(got);
    }
  });

  it('a trustee or tax-sale rental still starts the day it was paid for, and a listing at its closing', () => {
    for (const kind of ['trustee', 'taxSale'] as const) {
      const s = seed({ id: `b30${kind}`, kind, plan: 'rent', stage: 'owned' }, [sale('2026-12-15'), paid('2026-12-16'), { when: '2026-12-28', what: kind === 'trustee' ? 'Deed recorded' : 'Treasurer’s deed recorded', who: 'Me', resolved: true }], '2028-01-10');
      expect(rentWaitsForDeed(s.d)).toBe(false);
      expect(trackerStart(s.d, s.p, '2028-01-10')).toBe('2026-12-16');
    }
    const l = seed({ id: 'b30l', kind: 'listing', plan: 'rent', stage: 'closed' }, offer([{ when: '2026-12-01', what: 'Closing', who: 'Title', resolved: true }]), '2026-12-08');
    expect(rentWaitsForDeed(l.d)).toBe(false);
    expect(trackerStart(l.d, l.p, '2026-12-08')).toBe('2026-12-01');
  });

  it('a flip still starts the day it was paid for; a deed marked with no date starts today; no deed yet keeps the sale day', () => {
    const flip = seed({ id: 'b30f', kind: 'court', plan: 'flip', stage: 'owned' }, [...won, ended('2027-12-15'), deed('2027-12-20')], '2028-01-10');
    expect(rentWaitsForDeed(flip.d)).toBe(false);
    expect(trackerStart(flip.d, flip.p, '2028-01-10')).toBe('2026-12-15');
    const undated = seed({ id: 'b30u', kind: 'court', plan: 'rent', stage: 'owned' }, [...won, ended('2027-12-15'), deed('')], '2028-01-10');
    expect(trackerStart(undated.d, undated.p, '2028-01-10')).toBe('2028-01-10');
    // (Tracking started during the wait, say with a tenant paying: the day it was paid for, as before.)
    const waiting = seed({ id: 'b30w', kind: 'court', plan: 'rent', stage: 'closed' }, won, '2027-03-10');
    expect(trackerStart(waiting.d, waiting.p, '2027-03-10')).toBe('2026-12-15');
  });

  it('a saved “Bought on” is kept, and the step names the months before the deed as holding time', () => {
    const rows = [...won, ended('2027-12-15'), deed('2027-12-20')];
    const old = seed({ id: 'b30k', kind: 'court', plan: 'rent', stage: 'owned', name: '9 Oak St' }, rows, '2028-01-10', { 'deedowl.owned.v1': { b30k: { boughtOn: '2026-12-15', months: [] } } });
    const month = stageTasks(old.d, 'owned', old.p, old.now).find((x) => x.key === 'month')!;
    expect(month.label).toBe('Record Jan 2027’s costs for 9 Oak St, or start its record at the deed (Dec 20, 2027)');
    expect(month.produces).toMatch(/months before the deed are holding time, not missed rent/);
    // (Nothing rewrote the stored date.)
    expect(loadOwned().b30k.boughtOn).toBe('2026-12-15');
    // Started at the deed: no back months, only the first full month after it.
    const fresh = seed({ id: 'b30k', kind: 'court', plan: 'rent', stage: 'owned', name: '9 Oak St' }, rows, '2028-01-10', { 'deedowl.owned.v1': { b30k: { boughtOn: '2027-12-20', months: [] } } });
    expect(stageTasks(fresh.d, 'owned', fresh.p, fresh.now).find((x) => x.key === 'month')!.label).toBe('9 Oak St’s first full month ends Jan 31, 2028: then record its rent and costs');
    // No tracker yet: the first full month is still counted from the deed, not the certificate's recording.
    const none = seed({ id: 'b30k', kind: 'court', plan: 'rent', stage: 'owned', name: '9 Oak St' }, rows, '2028-01-10');
    expect(stageTasks(none.d, 'owned', none.p, none.now).find((x) => x.key === 'month')!.label).toBe('9 Oak St’s first full month ends Jan 31, 2028: then record its rent and costs');
  });

  it('months recorded before the deed are counted as holding time, in the tracker’s numbers and the download', () => {
    const rows = [...won, ended('2027-12-15'), deed('2027-12-20')];
    const o = { boughtOn: '2026-12-15', months: [{ month: '2028-01', rent: 2000, costs: 900, note: '' }, { month: '2027-02', rent: 0, costs: 400, note: '' }, { month: '2027-01', rent: 0, costs: 400, note: '' }] };
    const s = seed({ id: 'b30h', kind: 'court', plan: 'rent', stage: 'owned' }, rows, '2028-02-10', { 'deedowl.owned.v1': { b30h: o } });
    expect(holdMonths(s.d, o, s.p, '2028-02-10')).toBe(2);
    expect(dealPacketText(s.d, s.p, s.now)).toContain('2 of the recorded months are from before the deed: holding time, when little or no rent was realistic.');
    // No deed yet: every recorded month is holding time. A trustee rental or a flip has none.
    const wait = seed({ id: 'b30h', kind: 'court', plan: 'rent', stage: 'closed' }, won, '2027-03-10');
    expect(holdMonths(wait.d, o, wait.p, '2027-03-10')).toBe(3);
    expect(holdMonths({ ...s.d, kind: 'trustee' }, o, s.p, '2028-02-10')).toBe(0);
    expect(holdMonths({ ...s.d, plan: 'flip' }, o, s.p, '2028-02-10')).toBe(0);
    // Started at the deed: the download says where the record starts.
    const at = seed({ id: 'b30h', kind: 'court', plan: 'rent', stage: 'owned' }, rows, '2028-02-10', { 'deedowl.owned.v1': { b30h: { boughtOn: '2027-12-20', months: [] } } });
    expect(dealPacketText(at.d, at.p, at.now)).toContain('This record starts at the deed, not the sale day: the wait before the deed was holding time, not missed rent.');
  });

  it('before the deed, the tracking step waits for the deed', () => {
    const s = seed({ id: 'b30c', kind: 'court', plan: 'rent', stage: 'closed', name: '9 Oak St' }, won, '2027-03-10');
    const t = stageTasks(s.d, 'closed', s.p, s.now).find((x) => x.key === 'owned')!;
    expect(t.label).toBe('Once you have the deed, start tracking 9 Oak St’s real rent and costs');
    expect(t.produces).toMatch(/from the first full month after the deed/);
    const tr = seed({ id: 'b30c', kind: 'trustee', plan: 'rent', stage: 'closed', name: '9 Oak St' }, [sale('2026-12-15'), paid('2026-12-15')], '2027-03-10');
    expect(stageTasks(tr.d, 'closed', tr.p, tr.now).find((x) => x.key === 'owned')!.label).toBe('Start tracking 9 Oak St’s real rent and costs');
  });
});

describe('living in the property means one unit of a duplex, triplex or fourplex', () => {
  it('asks about one unit of a 2-to-4-unit building, never “my home”', () => {
    expect(LIVE_IN_ASK).toBe('Will you live in one unit of this property?');
    expect(LIVE_IN_NOTE).toBe('This applies only to a duplex, triplex or fourplex (2 to 4 units) where you live in one unit and rent out the rest. For any other property, choose No.');
    expect(LIVE_IN_YES).toBe('Yes, it has 2 to 4 units and I’ll live in one');
    expect(LIVE_IN_NO).toBe('No, I won’t live there');
    const live = QUESTIONS.find((q) => q.key === 'borrow')!.options.find((o) => o.value === 'live')!;
    expect(live.text).toBe('A home loan on a duplex, triplex or fourplex: I’d live in one unit and rent the rest');
    expect(live.why).toBe('would use a home loan and live in one unit of a duplex, triplex or fourplex');
  });

  it('the checklist and the steps speak of the other units’ rent, and the stored answer still works', () => {
    const items = checklistFor({ state: 'NV', county: 'Clark', kind: 'listing', plan: 'rent' }, { liveIn: true }).flatMap((g) => g.items);
    expect(items.find((x) => x.id === 'landlord')!.text).toBe('Read Nevada’s landlord-tenant rules before you rent out the other units.');
    expect(items.find((x) => x.id === 'insurance')!.text).toMatch(/you’ll live in one unit and rent the others/);
    expect(items.map((x) => x.text).join(' ')).not.toMatch(/a room|homeowner’s insurance/);
    // A deal saved with home: 'live' before this wording keeps its answer.
    const s = seed({ id: 'lv1', kind: 'listing', plan: 'rent', stage: 'owned', name: '4 Plex Way', home: 'live' }, offer([{ when: '2026-11-20', what: 'Closing', who: 'Title', resolved: true }]), '2026-12-08', { 'deedowl.owned.v1': { lv1: { boughtOn: '2026-11-20', months: [] } } });
    const month = stageTasks(s.d, 'owned', s.p, s.now).find((x) => x.key === 'month')!;
    expect(month.label).toBe('4 Plex Way’s first full month ends Dec 31, 2026: then record the other units’ rent and its costs');
    expect(month.produces).toBe('what living in your unit actually cost that month after the other units’ rent, against what you planned');
    const run = stageTasks({ ...s.d, stage: 'researching' }, 'researching', s.p, s.now).map((t) => `${t.label} ${t.produces}`).join(' | ');
    expect(run).not.toMatch(/your home|a room|space you’ll rent out/);
  });
});
