import { producesParas, stepParas } from '../lib/dealStage';

/** X1k (CL10-10): a step's text as short paragraphs on the page (stepParas); a short step stays as it is. */
/*  X1u (CL20-4): a step text that carries its “You’ll have” (My deals' Next action) splits that part too, when producesParas
 *  does (an Arizona or Utah court sale's “Wait out” step); every word is kept. */
export default function StepText({ text, state }: { text: string; state?: string }) {
  const k = text.indexOf(' You’ll have ');
  const prod = k > 0 ? producesParas(text.slice(k + 1), state) : [];
  if (prod.length > 1) return <><StepText text={text.slice(0, k)} state={state} />{prod.map((x, i) => <span key={`p${i}`} className="step-para">{x}</span>)}</>;
  const parts = stepParas(text, state);
  if (parts.length < 2) return <>{text}</>;
  return <>{parts.map((x, i) => <span key={i} className="step-para">{x}</span>)}</>;
}

/** X1u (CL20-4): a step's “You’ll have” (`lead` before it, `end` after it) as short paragraphs when producesParas splits it;
 *  otherwise exactly as before: the lead, the words and the end, inline. */
export function ProducesText({ produces, state, lead, end = '' }: { produces: string; state?: string; lead: React.ReactNode; end?: string }) {
  const parts = producesParas(produces, state);
  if (parts.length < 2) return <>{lead}{produces}{end}</>;
  return <>{parts.map((x, i) => <span key={i} className="step-para">{i === 0 ? lead : null}{x}{i === parts.length - 1 ? end : null}</span>)}</>;
}
