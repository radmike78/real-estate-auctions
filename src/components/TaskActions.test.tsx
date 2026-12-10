import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import TaskActions from './TaskActions';
import { saveDeals, type Deal } from '../lib/analyze';
import { EMPTY_PACKET, loadPacket, savePacket, type PacketData } from '../lib/dealPacket';
import { dealNextTask, unsettleStep, type PlanTask } from '../lib/dealStage';
import { dealProgress } from '../lib/roadmapState';

class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

beforeEach(() => {
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
  (globalThis as unknown as { window?: unknown }).window ??= { dispatchEvent: () => true };
  (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent ??= class { constructor(public type: string) {} };
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const base: Omit<Deal, 'id' | 'name' | 'kind' | 'plan'> = { state: 'NV', county: 'Clark', notes: '', done: [], updatedAt: '2026-10-06T00:00:00Z', stage: 'contract' };

/** Presses the task's button with this label, as the packet and My plan do (TaskActions has no hooks: it's called as a function). */
function press(task: PlanTask, dealId: string, label: string) {
  const key = `analyzed:${dealId}`;
  const edit = (f: (p: PacketData) => PacketData) => savePacket(key, f(loadPacket(key)));
  const root = TaskActions({ task, dealId, edit, after: () => {} }) as ReactElement<{ children: ReactNode }>;
  const buttons = ([] as ReactNode[]).concat(root.props.children).filter((c): c is ReactElement<{ children: ReactNode; onClick: (e: unknown) => void }> => isValidElement(c));
  const b = buttons.find((x) => x.props.children === label);
  expect(b, `no “${label}” button`).toBeTruthy();
  b!.props.onClick({ currentTarget: {} });
}

describe('TaskActions', () => {
  // (The buttons share one double-click guard that reads the clock: the tests run in date order, so each press is later than the last.)
  it('lows163 item 14: on an SID payoff ticked for a day still to come, “I paid” re-dates it to today and “No SID affidavit” removes it', () => {
    const tx = { ...base, id: 'ta14', name: '9 Fir', kind: 'taxSale', plan: 'flip' } as Deal;
    saveDeals([tx]);
    const now = new Date('2026-11-16T19:00:00Z');
    vi.setSystemTime(now);
    const rows = [{ when: '2026-11-02', what: 'Sale day', who: 'T', resolved: true }, { when: '2026-11-02', what: 'Payment deadline', who: 'Me', resolved: true }, { when: '2026-11-18', what: 'SID certificate payoff (affidavit filed)', who: 'City of Henderson', resolved: true }, { when: '', what: 'Treasurer’s deed recorded', who: '' }];
    savePacket('analyzed:ta14', { ...EMPTY_PACKET, dates: rows });
    const t = dealNextTask(tx, loadPacket('analyzed:ta14'), now, 'contract');
    expect(t.label).toMatch(/It’s marked paid on Nov 18, 2026, a day still to come/);
    press(t, 'ta14', t.tick!.label);
    expect(loadPacket('analyzed:ta14').dates.find((x) => /^SID certificate payoff/.test(x.what))).toMatchObject({ when: '2026-11-16', resolved: true, who: 'City of Henderson' });
    expect(dealNextTask(tx, loadPacket('analyzed:ta14'), now, 'contract').label).not.toMatch(/a day still to come/);
    // The other answer: no affidavit after all removes that row.
    savePacket('analyzed:ta14', { ...EMPTY_PACKET, dates: rows });
    vi.setSystemTime(new Date(now.getTime() + 5000));
    const t2 = dealNextTask(tx, loadPacket('analyzed:ta14'), now, 'contract');
    press(t2, 'ta14', t2.undo!.label);
    expect(loadPacket('analyzed:ta14').dates.some((x) => /^SID certificate payoff/.test(x.what))).toBe(false);
  });

  it('lows163 item 13: the packet’s “going ahead” tick carries the inspect step, so setting My plan’s step back unticks it', () => {
    const d = { ...base, id: 'ta13', name: '12 Oak St', kind: 'listing', plan: 'rent' } as Deal;
    saveDeals([d]);
    const now = new Date('2026-12-10T19:00:00Z');
    vi.setSystemTime(now);
    const rows = [{ when: '2026-11-30', what: 'Contract signed', who: 'Agent', resolved: true }, { when: '2026-12-01', what: 'Earnest money due', who: 'Escrow', resolved: true }, { when: '2026-12-08', what: 'Inspection period ends', who: 'Agent' }, { when: '2027-01-05', what: 'Closing', who: 'Title' }];
    savePacket('analyzed:ta13', { ...EMPTY_PACKET, dates: rows });
    const t = dealNextTask(d, loadPacket('analyzed:ta13'), now, 'contract');
    expect(t.tick?.step).toBe('inspect');
    press(t, 'ta13', t.tick!.label);
    expect(dealProgress('analyzed:ta13').done).toContain('inspect');
    expect(loadPacket('analyzed:ta13').dates.find((x) => x.what === 'Inspection period ends')).toMatchObject({ resolved: true, step: 'inspect' });
    unsettleStep('analyzed:ta13', 'inspect');
    expect(loadPacket('analyzed:ta13').dates.find((x) => x.what === 'Inspection period ends')!.resolved).toBeFalsy();
    // A row already marked for the step (one you ticked yourself, “~inspect”) keeps the only marker: the press adds none.
    savePacket('analyzed:ta13', { ...EMPTY_PACKET, dates: [...rows.slice(0, 2), { when: '2026-12-03', what: 'Option period ends', who: 'Me', resolved: true, step: '~inspect' }, ...rows.slice(2)] });
    vi.setSystemTime(new Date(now.getTime() + 5000));
    const t2 = dealNextTask(d, loadPacket('analyzed:ta13'), now, 'contract');
    expect(t2.tick?.step).toBe('inspect');
    press(t2, 'ta13', t2.tick!.label);
    expect(loadPacket('analyzed:ta13').dates.find((x) => x.what === 'Inspection period ends')!.resolved).toBe(true);
    expect(loadPacket('analyzed:ta13').dates.filter((x) => x.step === 'inspect')).toEqual([]);
  });

  it('lows163 item 7: a Nevada trustee or HOA win whose payment date passed opens by asking whether you paid', () => {
    for (const kind of ['trustee', 'hoa'] as const) {
      const d = { ...base, id: `ta7${kind}`, name: '45 Desert Rose Ln', kind, plan: 'flip' } as Deal;
      saveDeals([d]);
      const now = new Date('2026-12-10T19:00:00Z');
      const p = { ...EMPTY_PACKET, dates: [{ when: '2026-12-09', what: 'Sale day', who: 'Seller', resolved: true }, { when: '2026-12-09', what: 'Payment deadline', who: 'Seller' }] };
      savePacket(`analyzed:${d.id}`, p);
      const t = dealNextTask(d, loadPacket(`analyzed:${d.id}`), now, 'contract');
      expect(t.label).toMatch(/^Did you pay for 45 Desert Rose Ln\? Payment was due Dec 9, 2026\. If you haven’t paid, contact /);
      expect(t.label).toContain(kind === 'trustee' ? 'contact the trustee and an attorney today: the trustee can resell it' : 'contact the HOA’s foreclosure agent and an attorney today.');
    }
  });

  it('lows163 item 8: the typed recording date’s button doesn’t ask again for the date the step already asked about', () => {
    const tr = { ...base, id: 'ta8', name: '45 Desert Rose Ln', kind: 'trustee', plan: 'flip' } as Deal;
    saveDeals([tr]);
    const now = new Date('2026-12-20T19:00:00Z');
    vi.setSystemTime(now);
    const p = { ...EMPTY_PACKET, dates: [{ when: '2026-12-09', what: 'Sale day', who: 'Trustee', resolved: true }, { when: '2026-12-09', what: 'Payment deadline', who: 'Trustee', resolved: true }, { when: '2026-12-15', what: 'Deed recorded', who: 'Trustee' }] };
    savePacket('analyzed:ta8', p);
    const t = dealNextTask(tr, loadPacket('analyzed:ta8'), now, 'contract');
    expect(t.label).toMatch(/^You entered Dec 15, 2026 as the recording date for 45 Desert Rose Ln’s deed\. If that’s the date on the recorded deed, press “The deed is recorded”/);
    const confirm = vi.fn(() => true);
    vi.stubGlobal('window', { dispatchEvent: () => true, confirm });
    press(t, 'ta8', 'The deed is recorded: mark it');
    expect(confirm).not.toHaveBeenCalled();
    expect(loadPacket('analyzed:ta8').dates.find((x) => x.what === 'Deed recorded')).toMatchObject({ when: '2026-12-15', resolved: true });
    // (A task that didn't ask about that date still asks.)
    savePacket('analyzed:ta8', p);
    vi.setSystemTime(new Date(now.getTime() + 5000));
    press({ ...t, advance: { ...t.advance!, confirmed: undefined } }, 'ta8', 'The deed is recorded: mark it');
    expect(confirm).toHaveBeenCalledTimes(1);
  });
});
