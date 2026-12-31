import { stepParas } from '../lib/dealStage';

/** X1k (CL10-10): a step's text as short paragraphs on the page (stepParas); a short step stays as it is. */
export default function StepText({ text, state }: { text: string; state?: string }) {
  const parts = stepParas(text, state);
  if (parts.length < 2) return <>{text}</>;
  return <>{parts.map((x, i) => <span key={i} className="step-para">{x}</span>)}</>;
}
