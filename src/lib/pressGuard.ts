/**
 * Guards a step's answer buttons against a double-click: the first click answers the step, the page then shows the
 * next step, and the second click of the same double-click would land on that next step's button (which can sit in
 * the same place on a phone). A press is refused when it comes within `gapMs` of an accepted press on a different
 * step. Pressing the same step again, or any step after the gap, goes through.
 */
export function pressGuard(gapMs = 400, clock: () => number = () => Date.now()): (step: string) => boolean {
  let at = -Infinity;
  let last = '';
  return (step) => {
    const now = clock();
    if (now - at < gapMs && step !== last) return false;
    at = now;
    last = step;
    return true;
  };
}
