import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

const STEPS = ['home', 'frame', 'camera', 'result'] as const;
export type Step = (typeof STEPS)[number];

const stepOf = (state: unknown): Step => (state as { step?: Step } | null)?.step ?? 'home';

/** The screen on show. Every step forward is a step in the browser history, so Back goes one screen back. */
export function useSteps() {
  const [step, setStep] = useState<Step>('home');

  useEffect(() => {
    history.scrollRestoration = 'manual';
    history.replaceState({ step: 'home' }, '');
    const follow = (event: PopStateEvent) => setStep(stepOf(event.state));
    addEventListener('popstate', follow);
    return () => removeEventListener('popstate', follow);
  }, []);

  // Every screen starts at its top, also when the one before was scrolled down.
  useLayoutEffect(() => {
    scrollTo(0, 0);
  }, [step]);

  const goTo = useCallback((next: Step) => {
    const distance = STEPS.indexOf(next) - STEPS.indexOf(stepOf(history.state));
    if (distance > 0) history.pushState({ step: next }, '');
    else if (distance < 0) history.go(distance);
    setStep(next);
  }, []);

  return [step, goTo] as const;
}
