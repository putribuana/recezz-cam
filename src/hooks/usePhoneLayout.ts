import { useSyncExternalStore } from 'react';

/** The same condition as the phone rules in the stylesheets. */
const query = matchMedia('(max-width: 767px), (max-aspect-ratio: 1/1)');

const subscribe = (onChange: () => void) => {
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** True on phones and in portrait windows. */
export const usePhoneLayout = () => useSyncExternalStore(subscribe, () => query.matches);
