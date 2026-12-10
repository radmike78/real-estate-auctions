import { useEffect, useRef, useState } from 'react';
import { areasFor, emptyRow, EVIDENCE_EVENT, GATES, loadLog, logText, saveLog, type EvidenceLog as Log, type EvidenceRow } from '../lib/evidence';
import { downloadText, fileName } from '../lib/download';
import { loadDeals } from '../lib/analyze';
import { finishedDeal, liveIn } from '../lib/dealStage';

/** A saved deal that's a home you'll live in. */
const homeOf = (dealId: string) => { const d = loadDeals().find((x) => `analyzed:${x.id}` === dealId); return !!d && liveIn(d); };

/** For one deal: what you verified, where it came from and what's still open, then the decision it supports. */
export default function EvidenceLog({ dealId, name, kind, initiallyOpen = false, onPass, record }: { dealId: string; name: string; /** The kind of sale (a lien certificate's areas differ). */ kind?: string; initiallyOpen?: boolean; /** Offered after choosing Pass: move the property to Passed. */ onPass?: () => void; /** Past the sale or the purchase: what the decision came before (“you won”, “you bought”…). The choice is then shown as a kept record, not asked again; the saved choice is left as it is. */ record?: string }) {
  const [log, setLog] = useState<Log>(() => loadLog(dealId));
  const areas = areasFor(kind, homeOf(dealId));
  const [passedNow, setPassedNow] = useState(false);
  // Focus the confirmation once, when it appears (not on every re-render while you type elsewhere).
  const passedRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (passedNow) passedRef.current?.focus(); }, [passedNow]);
  useReloadOnSave(dealId, setLog);
  // Saved on every change, so another editor of the same deal (a roadmap step) never works from an old copy.
  const update = (f: (l: Log) => Log) => {
    const next = f(loadLog(dealId));
    saveLog(dealId, next);
    setLog(next);
  };
  const done = areas.filter((a) => log.rows[a.key]?.done).length;
  /* (A ticked area's question is closed, as Your next action says.) */ const openCount = areas.filter((a) => (log.rows[a.key]?.open ?? '').trim() && !log.rows[a.key]?.done).length;
  /* (A finished deal — sold, or redeemed and repaid — has nothing left to answer: its open questions are part of the record.) */ const finished = (() => { const d = loadDeals().find((x) => `analyzed:${x.id}` === dealId); return !!d && finishedDeal(d); })();
  const set = (key: string, patch: Partial<EvidenceRow>) => update((l) => ({ ...l, rows: { ...l.rows, [key]: { ...(l.rows[key] ?? emptyRow()), ...patch } } }));
  const gate = GATES.find((g) => g.key === log.gate);
  return (
    <details className="evidence-log" open={initiallyOpen}>
      <summary>Verify: evidence log ({done} of {areas.length} checked{openCount ? `, ${openCount} open question${openCount === 1 ? '' : 's'}${finished ? ' kept as a record' : ''}` : ''}){gate ? ` · ${gate.label}` : ''}</summary>
      <p className="muted small">For each area, record where the answer came from and when. A checkmark records your review; it doesn’t clear title or certify a deal. Get qualified local help for anything legal or title-related.</p>
      <ol className="evidence-areas">
        {areas.map((a) => {
          const r = log.rows[a.key] ?? emptyRow();
          return (
            <li key={a.key}>
              <label className="evidence-done">
                <input type="checkbox" checked={r.done} onChange={() => set(a.key, { done: !r.done })} />
                <span><strong>{a.title}</strong> <span className="muted">{a.what}</span></span>
              </label>
              <div className="evidence-fields">
                <label className="field"><span>Source</span><input type="text" maxLength={300} value={r.source} placeholder="Document, office or person" onChange={(e) => set(a.key, { source: e.target.value })} /></label>
                <label className="field"><span>Date checked</span><input type="date" value={r.checked} onChange={(e) => set(a.key, { checked: e.target.value })} /></label>
                <label className="field"><span>Finding</span><input type="text" maxLength={600} value={r.finding} onChange={(e) => set(a.key, { finding: e.target.value })} /></label>
                <label className="field"><span>Open question</span><input type="text" maxLength={600} value={r.open} onChange={(e) => set(a.key, { open: e.target.value })} /></label>
                <label className="field"><span>Who handles it, by when</span><input type="text" maxLength={200} value={r.owner} onChange={(e) => set(a.key, { owner: e.target.value })} /></label>
              </div>
              <p className="muted small status-slot" role="status">{r.done && r.open.trim() ? `This area is ticked, so its question counts as closed. If it still needs an answer, untick “${a.title}”.` : ''}</p>
            </li>
          );
        })}
      </ol>
      {record ? (
        <fieldset className="evidence-gate">
          <legend>Decision</legend>
          <p className="evidence-gate-record"><strong>Your decision before {record}:</strong> {gate?.label ?? 'none recorded'}. <span className="muted">Kept as your record.</span></p>
        </fieldset>
      ) : (
      <fieldset className="evidence-gate">
        <legend>Decision</legend>
        {GATES.map((g) => (
          <label key={g.key}>
            <input type="radio" name={`gate-${dealId}`} checked={log.gate === g.key} onChange={() => update((l) => ({ ...l, gate: g.key }))} />
            <span><strong>{g.label}</strong> <span className="muted">{g.when}</span></span>
          </label>
        ))}
        {passedNow && log.gate === 'pass' ? <p role="status" tabIndex={-1} ref={passedRef}><strong>Moved to Passed.</strong> My plan moves on to your next property.</p>
          : log.gate === 'pass' && onPass && <p><button type="button" className="btn btn-secondary" onClick={() => { onPass(); setPassedNow(true); }}>Move it to Passed</button></p>}
      </fieldset>
      )}
      {log.gate === 'proceed' && openCount > 0 && !finished && <p className="caution" role="status">You still have {openCount} open question{openCount === 1 ? '' : 's'}. Resolve them before you commit money.</p>}
      <button type="button" className="btn btn-secondary" onClick={() => downloadText(fileName(`evidence log ${name}`, 'txt'), logText(name, log, kind, homeOf(dealId)))}>Download the log</button>
    </details>
  );
}

/**
 * One area of one deal's evidence log, inside a roadmap step: the property it's about, and the same fields as the
 * full log, saved to it. `askFinding` reminds the reader to record what they found when they mark the step done.
 */
export function EvidenceArea({ dealId, dealName, area, askFinding, kind }: { dealId: string; dealName: string; area: string; askFinding?: boolean; /** The deal's kind of sale (a lien certificate's areas differ). */ kind?: string }) {
  const a = areasFor(kind, homeOf(dealId)).find((x) => x.key === area);
  const [log, setLog] = useState<Log>(() => loadLog(dealId));
  useReloadOnSave(dealId, setLog);
  if (!a) return null;
  const r = log.rows[a.key] ?? emptyRow();
  // Built from what's stored now, so edits made in another editor of this deal are kept.
  const set = (patch: Partial<EvidenceRow>) => {
    const l = loadLog(dealId);
    const next = { ...l, rows: { ...l.rows, [a.key]: { ...(l.rows[a.key] ?? emptyRow()), ...patch } } };
    saveLog(dealId, next);
    setLog(next);
  };
  return (
    <div className="evidence-step">
      <h4>For {dealName}: {a.title}</h4>
      <p className="muted">{a.what} This saves to the deal’s evidence log in <a href="#/deals">My deals</a>.</p>
      <div className="evidence-fields">
        <label className="field"><span>Source</span><input type="text" maxLength={300} value={r.source} placeholder="Document, office or person" onChange={(e) => set({ source: e.target.value })} /></label>
        <label className="field"><span>Date checked</span><input type="date" value={r.checked} onChange={(e) => set({ checked: e.target.value })} /></label>
        <label className="field"><span>Finding</span><input type="text" maxLength={600} value={r.finding} onChange={(e) => set({ finding: e.target.value })} /></label>
        <label className="field"><span>Open question</span><input type="text" maxLength={600} value={r.open} onChange={(e) => set({ open: e.target.value })} /></label>
        <label className="field"><span>Who handles it, by when</span><input type="text" maxLength={200} value={r.owner} onChange={(e) => set({ owner: e.target.value })} /></label>
      </div>
      <label className="evidence-done"><input type="checkbox" checked={r.done} onChange={() => set({ done: !r.done })} /> <span>I’ve reviewed this area for this deal</span></label>
      <p className="muted small status-slot" role="status">{r.done && r.open.trim() ? 'This area is ticked, so its question counts as closed. If it still needs an answer, untick it.' : ''}</p>
      {askFinding && !r.finding.trim() && <p className="caution" role="status">You marked this step done. Write what you found above, so this deal’s evidence log shows it.</p>}
    </div>
  );
}

/** Reload this deal's log when another editor saves it. */
function useReloadOnSave(dealId: string, setLog: (l: Log) => void) {
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail === dealId) setLog(loadLog(dealId));
    };
    window.addEventListener(EVIDENCE_EVENT, on);
    return () => window.removeEventListener(EVIDENCE_EVENT, on);
  }, [dealId, setLog]);
}

/** The decision on its own, where the deal packet asks for it; the same choice as the log's, kept in sync. */
export function DecisionGate({ dealId, onPass, record = false, passed = false, before = 'you bought', movedNow = false }: { /** What the record came before ("you won", "you were picked"…). */ before?: string; dealId: string; /** Offered after choosing Pass: move the property to Passed. */ onPass?: () => void; /** Bought: the choice is shown as a record, not asked again. */ record?: boolean; /** Moved to Passed: that is the decision. */ passed?: boolean; /** Just moved to Passed with this gate's button (the page then shows the record): say so. */ movedNow?: boolean }) {
  const [log, setLog] = useState<Log>(() => loadLog(dealId));
  useReloadOnSave(dealId, setLog);
  const choose = (gate: Log['gate']) => { const next = { ...loadLog(dealId), gate }; saveLog(dealId, next); setLog(next); };
  const [moved, setMoved] = useState(false);
  if (record && !passed && !log.gate) return null;
  const movedLine = <p role="status"><strong>Moved to Passed.</strong> My plan moves on to your next property.</p>;
  if (record) return <><p className="evidence-gate-record"><strong>{passed ? 'Your decision:' : `Your decision before ${before}:`}</strong> {passed ? (log.gate === 'proceed' ? `${GATES.find((g) => g.key === log.gate)?.label ?? log.gate}; it’s now Passed` : 'Pass (you moved it to Passed)') : GATES.find((g) => g.key === log.gate)?.label ?? 'none recorded'}.</p>{passed && (moved || movedNow) && movedLine}</>;
  return (
    <fieldset className="evidence-gate">
      <legend>Your decision</legend>
      {GATES.map((g) => (
        <label key={g.key}>
          <input type="radio" name={`gate-${dealId}-decision`} checked={log.gate === g.key} onChange={() => choose(g.key)} />
          <span><strong>{g.label}</strong> <span className="muted">{g.when}</span></span>
        </label>
      ))}
      {moved && log.gate === 'pass' ? movedLine
        : log.gate === 'pass' && onPass && <p><button type="button" className="btn btn-secondary" onClick={() => { onPass(); setMoved(true); }}>Move it to Passed</button> <span className="muted small">My plan then stops asking for research on it.</span></p>}
    </fieldset>
  );
}
