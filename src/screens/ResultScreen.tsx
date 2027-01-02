import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Logo } from '../components/Logo';
import { PhotoStrip } from '../components/PhotoStrip';
import { CONFIG } from '../config';
import { useCaricatures } from '../hooks/useCaricatures';
import { useKeepsake } from '../hooks/useKeepsake';
import type { Shot } from '../hooks/usePhotoSession';
import type { Keepsake } from '../lib/strip/composeStrip';
import { save, share } from '../lib/strip/handOver';
import type { PhotoFrame } from '../types';
import styles from './ResultScreen.module.css';

/** After this long the waiting text explains why. */
const PATIENCE_MS = 10_000;

function Waiting() {
  const [long, setLong] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLong(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, []);
  return <p className={styles.status}>{long ? 'Still drawing. The first visit takes longer.' : 'Drawing your caricature'}</p>;
}

interface ActionProps {
  name: 'save' | 'share';
  /** Does the work and returns the word to show for a moment afterwards, if any. */
  run: () => Promise<string | null>;
}

/** Save and Share: both say what happened on the button itself. */
function Action({ name, run }: ActionProps) {
  const idle = name === 'save' ? 'Save' : 'Share';
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 1800);
    return () => clearTimeout(timer);
  }, [note]);

  const act = async () => {
    if (busy) return;
    setBusy(true);
    try {
      setNote(await run());
    } catch (error) {
      console.error(error);
      setNote('Try again');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button tone={name === 'save' ? 'blue' : 'outline'} className={styles[name]} aria-disabled={busy} onClick={act}>
      <Icon name={name} />
      <span aria-live="polite">{note ?? idle}</span>
    </Button>
  );
}

const NOTES = { shared: null, cancelled: null, copied: 'Copied', saved: 'Saved' };

function Actions({ keepsake, onHome }: { keepsake: () => Promise<Keepsake>; onHome: () => void }) {
  return (
    <div className={styles.actions}>
      <Button tone="outline" className={styles.home} onClick={onHome}>
        <Icon name="home" />
        Home
      </Button>
      <Action
        name="save"
        run={async () => {
          save(await keepsake());
          return 'Saved';
        }}
      />
      <Action name="share" run={async () => NOTES[await share(await keepsake())]} />
    </div>
  );
}

interface ResultScreenProps {
  frame: PhotoFrame;
  shots: Shot[];
  caricatures: Promise<HTMLCanvasElement[]>;
  onRetake: () => void;
  onHome: () => void;
}

export function ResultScreen({ frame, shots, caricatures: work, onRetake, onHome }: ResultScreenProps) {
  const caricatures = useCaricatures(work);
  const [printed, setPrinted] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const waiting = caricatures.state === 'drawing';

  // Without a caricature the keepsake has the original strip only.
  const sets = useMemo(() => {
    if (caricatures.state === 'drawing') return null;
    const photos = shots.map((shot) => shot.photo);
    return caricatures.state === 'done' ? [photos, caricatures.drawings.map((drawing) => drawing.canvas)] : [photos];
  }, [caricatures, shots]);
  const keepsake = useKeepsake(frame, sets);

  const done = printed && !waiting;

  return (
    <main className={styles.screen} style={{ '--print-time': `${CONFIG.printMs}ms` } as CSSProperties}>
      <Header onHome={onHome} />
      <div className={styles.stage}>
        <div className={styles.booth}>
          <div className={styles.printer} aria-hidden="true">
            <Logo className={styles.brand} />
            <span className={done ? styles.light : `${styles.light} ${styles.busy}`} />
          </div>

          {/* Both strips, tight together. They wait for the drawing, then come down out of the printer. */}
          <div className={styles.outlet}>
            <div className={styles.wait} aria-live="polite">
              {waiting && <Waiting />}
            </div>
            {!waiting && (
              <div className={styles.paper} onAnimationEnd={() => setPrinted(true)}>
                <PhotoStrip frame={frame} photos={shots.map((shot) => shot.url)} label="Original photo strip" />
                {caricatures.state === 'done' ? (
                  <PhotoStrip
                    frame={frame}
                    photos={caricatures.drawings.map((drawing) => drawing.url)}
                    label="Caricature strip, same clothing colours as the original"
                  />
                ) : (
                  <div className={styles.problem}>
                    <p>{caricatures.message}</p>
                    <Button className={styles.retake} onClick={onRetake}>
                      Try again
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className={styles.below}>{done && <Actions keepsake={keepsake} onHome={onHome} />}</div>
        </div>
      </div>
    </main>
  );
}
