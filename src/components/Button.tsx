import type { ComponentProps } from 'react';
import styles from './Button.module.css';

interface ButtonProps extends ComponentProps<'button'> {
  /** `blue` is the main button of a screen, `outline` the ones beside it. */
  tone?: 'blue' | 'outline';
}

export function Button({ tone = 'blue', className = '', ...props }: ButtonProps) {
  return <button type="button" className={`${styles.button} ${styles[tone]} ${className}`} {...props} />;
}
