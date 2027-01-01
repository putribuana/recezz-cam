import styles from './Icon.module.css';

/** Simple filled shapes. A shape inside another one is a hole. */
const SHAPES = {
  flash: 'M13.9 2 4.9 13.4 10.6 13.4 9.3 22 19.1 9.9 12.9 9.9z',
  flashOff:
    'M13.9 2 9.55 7.5 15.9 13.85 19.1 9.9 12.9 9.9zM7.75 9.8 4.9 13.4 10.6 13.4 9.3 22 14.07 16.12zM3.4 2.3 21.7 20.6 20.6 21.7 2.3 3.4z',
  home: 'M12 2.6 2.2 11a1 1 0 0 0 .65 1.76H5V20a1.4 1.4 0 0 0 1.4 1.4h3.2V15h4.8v6.4h3.2A1.4 1.4 0 0 0 19 20v-7.24h2.15A1 1 0 0 0 21.8 11z',
  save: 'M10.4 3h3.2v8.1h4.1L12 17.4l-5.7-6.3h4.1zM4 18.4h16v2.8H4z',
  share: 'M12 2.2 17.7 8.5h-4.1v8.1h-3.2V8.5H6.3zM4 12.6h2.8v5.8h10.4v-5.8H20v8.6H4z',
  switchCamera:
    'M9.1 3h5.8a1.4 1.4 0 0 1 1.2.65L17.2 5.4h3a2.2 2.2 0 0 1 2.2 2.2v11.2a2.2 2.2 0 0 1-2.2 2.2H3.8a2.2 2.2 0 0 1-2.2-2.2V7.6a2.2 2.2 0 0 1 2.2-2.2h3l1.1-1.75A1.4 1.4 0 0 1 9.1 3zM6.98 12.21A5.1 5.1 0 0 1 15.14 9.08L15.97 8.02 16.18 12.66 13.2 11.56 14.03 10.5A3.3 3.3 0 0 0 8.75 12.53zM17.02 13.99A5.1 5.1 0 0 1 8.86 17.12L8.03 18.18 7.82 13.54 10.8 14.64 9.97 15.7A3.3 3.3 0 0 0 15.25 13.67z',
};

export function Icon({ name }: { name: keyof typeof SHAPES }) {
  return (
    <svg className={styles.icon} aria-hidden="true" viewBox="0 0 24 24">
      <path d={SHAPES[name]} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
