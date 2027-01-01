import { type MouseEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { FRAMES } from '../data/frames';
import { useDragDown } from '../hooks/useDragDown';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import type { PhotoFrame } from '../types';
import styles from './FrameScreen.module.css';

interface FrameScreenProps {
  selected: PhotoFrame;
  /** The visitor chose this frame. Before that it is only the suggestion that laptops show. */
  picked: boolean;
  onSelect: (frame: PhotoFrame) => void;
  onUse: () => void;
  onHome: () => void;
}

/** Laptops show the choice beside the title. Phones show it in a sheet that a tap on a frame opens and a pull closes. */
export function FrameScreen({ selected, picked, onSelect, onUse, onHome }: FrameScreenProps) {
  const phone = usePhoneLayout();
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const use = useRef<HTMLButtonElement>(null);
  /** The card that opened the sheet. */
  const card = useRef<HTMLButtonElement>(null);
  const byKeyboard = useRef(false);

  const close = useCallback(() => {
    // The closed sheet cannot hold the focus, so it goes back to where the visitor was.
    if (sheet.current?.contains(document.activeElement)) card.current?.focus({ preventScroll: true });
    setOpen(false);
  }, []);
  const { offset, handlers } = useDragDown(close);
  const closed = phone && !open;

  useEffect(() => {
    if (!phone || !open) return;
    if (byKeyboard.current) use.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && close();
    addEventListener('keydown', closeOnEscape);
    return () => removeEventListener('keydown', closeOnEscape);
  }, [phone, open, close]);

  const select = (frame: PhotoFrame, event: MouseEvent<HTMLButtonElement>) => {
    card.current = event.currentTarget;
    // Enter and the space bar send a click without a count.
    byKeyboard.current = event.detail === 0;
    onSelect(frame);
    setOpen(true);
  };

  return (
    <main className={`${styles.screen} ${open ? styles.open : ''} ${picked ? styles.picked : ''}`}>
      <Header onHome={onHome} />
      <h1 className={styles.title}>Choose a frame</h1>
      <div className={styles.grid} role="group" aria-label={`${FRAMES.length} frames`}>
        {FRAMES.map((frame) => (
          <button
            key={frame.id}
            type="button"
            className={styles.card}
            aria-label={`Frame ${frame.name}`}
            aria-pressed={frame.id === selected.id && (picked || !phone)}
            onClick={(event) => select(frame, event)}
          >
            <img src={frame.preview} alt="" draggable={false} />
            <span className={styles.label}>{frame.name}</span>
          </button>
        ))}
      </div>
      <div
        ref={sheet}
        className={`${styles.choice} ${offset > 0 ? styles.dragged : ''}`}
        style={offset > 0 ? { transform: `translateY(${offset}px)` } : undefined}
        inert={closed}
        {...(phone ? handlers : {})}
      >
        <button type="button" className={styles.handle} aria-label="Close preview" onClick={close} />
        <img className={styles.chosen} src={selected.preview} alt="" draggable={false} />
        <p className={styles.name} aria-live="polite">
          {selected.name}
        </p>
        <Button ref={use} className={styles.use} onClick={onUse}>
          Use this frame
        </Button>
      </div>
    </main>
  );
}
