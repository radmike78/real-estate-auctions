import { workStorage as localStorage } from './workStorage';
// The evidence log for a deal: for each thing to verify, where the answer came from, when it was checked, what
// was found, what's still open, and who handles it by when. Plus the decision it supports. Kept in this browser.

export interface EvidenceArea {
  key: string;
  title: string;
  what: string;
}

/** What to verify before committing to any property, whatever the sale type. */
export const EVIDENCE_AREAS: EvidenceArea[] = [
  { key: 'sale', title: 'Sale and ownership', what: 'The parcel, who is selling, and exactly what interest is being sold, from the official notice or listing.' },
  { key: 'title', title: 'Title and liens', what: 'A title professional’s review of recorded liens and which survive this kind of sale in this state.' },
  { key: 'occupancy', title: 'Occupancy and leases', what: 'Who lives there, any leases and deposits, and the lawful path to possession.' },
  { key: 'condition', title: 'Condition and repairs', what: 'Inspections and written bids: roof, systems, sewer or septic, foundation.' },
  { key: 'use', title: 'Use and permits', what: 'Zoning, permit history, access and any rental license your city requires.' },
  { key: 'insurance', title: 'Insurance and flood zone', what: 'A written quote for this property, exclusions, and the FEMA flood zone.' },
  { key: 'income', title: 'Income and holding costs', what: 'For a rental, rent from leases signed nearby; for every plan, tax after purchase, HOA, utilities and other costs.' },
  { key: 'terms', title: 'Financing and sale terms', what: 'Cash ready, loan conditions, deposits, payment deadlines and any way out.' },
  { key: 'exit', title: 'Exit and reserves', what: 'A downside case that still works, cash reserves, and a fallback plan.' },
];

/** A lien certificate isn't the property: the same nine areas (same saved keys), asked about the lien instead. */
const LIEN_AREAS: Record<string, Pick<EvidenceArea, 'title' | 'what'>> = {
  sale: { title: 'Sale and certificate', what: 'The parcel, the official sale terms and the lien being sold, from the treasurer’s official list.' },
  title: { title: 'Title and other liens', what: 'Recorded liens and taxes ahead of yours, from a title report on the parcel.' },
  occupancy: { title: 'The parcel itself', what: 'What’s on the land and its access, and whether you’d accept owning it if the lien is never paid.' },
  condition: { title: 'Redemption and payoff', what: 'How the owner pays it off, the interest rate it earns, and how long you may wait.' },
  use: { title: 'Later taxes', what: 'Later years’ taxes you may pay to protect the lien, and how they’re added to it.' },
  insurance: { title: 'Enforcing an unpaid lien', what: 'When and how you could foreclose or ask for a deed, and an attorney’s estimate of the cost.' },
  income: { title: 'Interest and records', what: 'How the interest you earn is taxed, and the records to keep.' },
  terms: { title: 'Payment and deadlines', what: 'Cash ready, the payment deadline and method, and the official sale rules.' },
  exit: { title: 'Exit and reserves', what: 'What you’d do if it’s never paid, and cash you won’t need while you wait.' },
};

/** The evidence areas for a kind of sale: a lien certificate's are about the lien. */
/** A 2-to-4-unit building you'll live in one unit of: the same nine areas, with the two investor ones asked about living there. */
const HOME_AREAS: Record<string, Pick<EvidenceArea, 'title' | 'what'>> = {
  income: { title: 'Monthly costs', what: 'Tax after purchase, HOA, insurance, utilities, and the rent from the other units.' },
  exit: { title: 'Savings and a fallback', what: 'Cash left after closing for repairs and surprises, and what you’d do if your plans change.' },
};

/** The evidence areas for a kind of sale: a lien certificate's are about the lien; a home's about living there. */
export const areasFor = (kind?: string, home = false): EvidenceArea[] => (kind === 'lien' ? EVIDENCE_AREAS.map((a) => ({ ...a, ...LIEN_AREAS[a.key] })) : home ? EVIDENCE_AREAS.map((a) => ({ ...a, ...(HOME_AREAS[a.key] ?? {}) })) : EVIDENCE_AREAS);

export interface EvidenceRow {
  source: string;
  checked: string; // YYYY-MM-DD
  finding: string;
  open: string;
  owner: string;
  done: boolean;
}

export type Gate = '' | 'investigate' | 'pass' | 'proceed';

export const GATES: { key: Exclude<Gate, ''>; label: string; when: string }[] = [
  { key: 'investigate', label: 'Investigate', when: 'Something that could change the decision isn’t verified yet.' },
  { key: 'pass', label: 'Pass', when: 'The risk, price or cash needed no longer fits your buy box.' },
  { key: 'proceed', label: 'Proceed with professional review', when: 'The evidence supports your numbers, and your professionals have answered the questions specific to this deal.' },
];

export interface EvidenceLog {
  rows: Record<string, EvidenceRow>;
  gate: Gate;
}

const KEY = 'deedowl.evidence.v1';
const EMPTY_ROW: EvidenceRow = { source: '', checked: '', finding: '', open: '', owner: '', done: false };
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');

/** One deal's log, cleaned so old or hand-edited storage can't break the page. */
export function cleanLog(v: unknown): EvidenceLog {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const rowsIn = (o.rows && typeof o.rows === 'object' ? o.rows : {}) as Record<string, unknown>;
  const rows: Record<string, EvidenceRow> = {};
  for (const a of EVIDENCE_AREAS) {
    const r = (rowsIn[a.key] && typeof rowsIn[a.key] === 'object' ? rowsIn[a.key] : {}) as Record<string, unknown>;
    const checked = str(r.checked, 10);
    rows[a.key] = { source: str(r.source, 300), checked: /^\d{4}-\d{2}-\d{2}$/.test(checked) ? checked : '', finding: str(r.finding, 600), open: str(r.open, 600), owner: str(r.owner, 200), done: r.done === true };
  }
  const gate = GATES.some((g) => g.key === o.gate) ? (o.gate as Gate) : '';
  return { rows, gate };
}

function loadAll(): Record<string, unknown> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export const loadLog = (dealId: string): EvidenceLog => cleanLog(Object.prototype.hasOwnProperty.call(loadAll(), dealId) ? loadAll()[dealId] : undefined);

/** Forget a deal's log, when the deal is removed. */
export function removeLog(dealId: string) {
  try {
    const all = loadAll();
    if (!(dealId in all)) return;
    delete all[dealId];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable */
  }
}

/** True when nothing has been entered: such logs aren't stored, so the list doesn't grow with unopened deals. */
export const isEmptyLog = (log: EvidenceLog) => !log.gate && Object.values(log.rows).every((r) => !r.done && !r.source && !r.checked && !r.finding && !r.open && !r.owner);

export function saveLog(dealId: string, log: EvidenceLog) {
  try {
    const all = loadAll();
    if (isEmptyLog(log)) delete all[dealId];
    else all[dealId] = log;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable: the log lasts for this visit */
  }
  // Several editors can show the same deal (My deals, and each roadmap step): tell the others to reload.
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVIDENCE_EVENT, { detail: dealId }));
}

/** Fired after a deal's log is saved; `detail` is the deal id. */
export const EVIDENCE_EVENT = 'deedowl:evidence';

export const emptyRow = (): EvidenceRow => ({ ...EMPTY_ROW });

/** The log as plain text, to download or print. */
export function logText(name: string, log: EvidenceLog, kind?: string, home = false): string {
  const gate = GATES.find((g) => g.key === log.gate);
  const lines = [`Evidence log: ${name}`, 'DeedOwl educational worksheet. A checkmark records your review; it does not clear title or certify a deal.', ''];
  for (const a of areasFor(kind, home)) {
    const r = log.rows[a.key] ?? EMPTY_ROW;
    lines.push(`${r.done ? '[x]' : '[ ]'} ${a.title}: ${a.what}`, `    Source: ${r.source}`, `    Date checked: ${/^\d{4}-\d{2}-\d{2}$/.test(r.checked) ? new Date(`${r.checked}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : r.checked}`, `    Finding: ${r.finding}`, `    Open question: ${r.open}`, `    Who / by when: ${r.owner}`, '');
  }
  lines.push(`Decision: ${gate ? `${gate.label} (${gate.when})` : 'not decided'}`);
  return lines.join('\n');
}
