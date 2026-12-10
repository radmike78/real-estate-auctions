import { beforeEach, describe, expect, it } from 'vitest';
import { saveDeals, type Deal } from './analyze';
import { dealPacketText, EMPTY_PACKET, liveEvidence, packetSections, savePacket } from './dealPacket';
import { cleanLog, saveLog } from './evidence';
import { SELLERS, sellersCoverAssignments } from './states/businessAssets';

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
});

describe('lows163', () => {
  it('item 12: a bought deal’s evidence log with an open question is live, on the page and in the download', () => {
    const d: Deal = { id: 'lw12', name: '45 Desert Rose Ln', state: 'NV', county: 'Clark', kind: 'trustee', plan: 'flip', notes: '', done: [], updatedAt: '2026-12-01T00:00:00Z', stage: 'closed' };
    saveDeals([d]);
    const p = { ...EMPTY_PACKET, dates: [{ when: '2026-11-20', what: 'Sale day', who: 'Trustee', resolved: true }, { when: '2026-11-20', what: 'Payment deadline', who: 'Trustee', resolved: true }, { when: '2026-11-25', what: 'Deed recorded', who: 'Trustee', resolved: true }] };
    savePacket(`analyzed:${d.id}`, p);
    const now = new Date('2026-12-14T19:00:00Z');
    saveLog(`analyzed:${d.id}`, cleanLog({ rows: { title: { done: false, open: 'Does the SID lien survive?', owner: 'title officer' } } }));
    const ev = packetSections(d, p, now).find((s) => s.key === 'evidence')!;
    expect(liveEvidence(ev)).toBe(true);
    expect(dealPacketText(d, p, now)).toMatch(/\[partly filled in\]/);
    // Once the area is ticked, it's a record from before you bought again.
    saveLog(`analyzed:${d.id}`, cleanLog({ rows: { title: { done: true, open: 'Does the SID lien survive?', owner: 'title officer' } } }));
    expect(liveEvidence(packetSections(d, p, now).find((s) => s.key === 'evidence')!)).toBe(false);
    expect(liveEvidence({ key: 'numbers', lines: ['Open (Title and liens): x'] })).toBe(false);
  });

  it('item 10: the assignment-for-creditors sentence shows only when no state is chosen or the state’s line covers it', () => {
    expect(sellersCoverAssignments(null)).toBe(true);
    expect(sellersCoverAssignments('NV')).toBe(false);
    for (const st of ['CA', 'AZ', 'UT', 'TX'] as const) expect(sellersCoverAssignments(st), st).toBe(true);
    expect(Object.keys(SELLERS).sort()).toEqual(['AZ', 'CA', 'NV', 'TX', 'UT']);
  });
});
