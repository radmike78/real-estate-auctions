import type { PlanTask } from '../lib/dealStage';

/** X1p (CL15-2, T15-2): a question that waits behind the step, shown outside its deal packet (Home, My plan, My deals,
 *  Learn): its own paragraph with its own link. The link names the deal packet, so the text doesn't say it twice. */
export const alsoShown = (also: NonNullable<PlanTask['also']>): string => (also.to === 'pros' ? also.text.replace(/ in its deal packet\.$/, '.') : also.text);

export default function AlsoNote({ also, dealId, className = 'plan-now-detail plan-now-also' }: { also: NonNullable<PlanTask['also']>; dealId: string; className?: string }) {
  return <p className={className}>{alsoShown(also)} <a href={`#/deals/packet/${dealId}/${also.to}`}>{also.to === 'pros' ? 'Record their answer in its deal packet' : 'Open its evidence log'}&nbsp;→</a></p>;
}
