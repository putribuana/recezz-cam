import { useSyncExternalStore } from 'react';

const subscribe = (onChange: () => void) => {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
};

/** True while the visitor looks at another tab or app, or has locked the phone. */
export const usePageHidden = () => useSyncExternalStore(subscribe, () => document.hidden);
