import styles from './Header.module.css';
import { Logo } from './Logo';

interface HeaderProps {
  /** When set, the logo is a button that goes back to the start. */
  onHome?: () => void;
}

export function Header({ onHome }: HeaderProps) {
  return (
    <header className={onHome ? `${styles.header} ${styles.ruled}` : styles.header}>
      {onHome ? (
        <button type="button" className={styles.home} aria-label="RecezzCam, back to start" onClick={onHome}>
          <Logo className={styles.logo} />
        </button>
      ) : (
        <Logo className={styles.logo} />
      )}
    </header>
  );
}
