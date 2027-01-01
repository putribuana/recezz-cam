import type { CSSProperties } from 'react';
import { FRAME_SIZE } from '../data/frames';
import type { PhotoFrame } from '../types';
import styles from './PhotoStrip.module.css';

interface PhotoStripProps {
  frame: PhotoFrame;
  /** Picture URLs, top to bottom. Missing ones leave the window empty. */
  photos: (string | undefined)[];
  /** Describes the finished strip. Leave out when the strip is decoration. */
  label?: string;
}

/** A frame with its three photo windows. Fills the width of its parent. */
export function PhotoStrip({ frame, photos, label }: PhotoStripProps) {
  const { x, y, w, h, r } = frame.window;
  return (
    <span className={styles.strip} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {y.map((top, i) => (
        <span
          key={top}
          className={styles.window}
          style={
            {
              left: `${(x / FRAME_SIZE.w) * 100}%`,
              top: `${(top / FRAME_SIZE.h) * 100}%`,
              width: `${(w / FRAME_SIZE.w) * 100}%`,
              height: `${(h / FRAME_SIZE.h) * 100}%`,
              '--radius': `${(r / FRAME_SIZE.w) * 100}cqw`,
            } as CSSProperties
          }
        >
          {photos[i] && <img src={photos[i]} alt="" />}
        </span>
      ))}
      <img className={styles.frame} src={frame.preview} alt="" draggable={false} />
    </span>
  );
}
