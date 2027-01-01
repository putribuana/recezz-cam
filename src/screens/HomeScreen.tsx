import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { FRAMES } from '../data/frames';
import styles from './HomeScreen.module.css';

const PHOTOS = ['/samples/photo-1.svg', '/samples/photo-2.svg', '/samples/photo-3.svg'];
const CARICATURES = ['/samples/caricature-1.webp', '/samples/caricature-2.webp', '/samples/caricature-3.webp'];

/** The order the design uses for the moving row, which differs from the picker. */
const ROW = ['claw-machine', 'bloom-and-read', 'space-cat-portal', 'big-mouth-gang', 'sticker-bomb', 'geometric-play', 'block-rocket'].map(
  (id) => FRAMES.find((frame) => frame.id === id)!,
);

/** A small picture inside the headline that flips through three images. */
function HeadlinePicture({ images }: { images: string[] }) {
  return (
    <span className={styles.picture}>
      {images.map((src) => (
        <img key={src} src={src} alt="" />
      ))}
    </span>
  );
}

export function HomeScreen({ onStart }: { onStart: () => void }) {
  return (
    <main className={styles.screen}>
      <Header />
      <h1 className={styles.headline} aria-label="Take a photo. Get a caricature too.">
        <span className={styles.line}>
          Take a <br className={styles.phoneBreak} />
          <HeadlinePicture images={PHOTOS} /> photo.
        </span>
        <span className={styles.line}>
          Get a <HeadlinePicture images={CARICATURES} /> <br className={styles.phoneBreak} />
          caricature <br className={styles.phoneBreak} />
          too.
        </span>
      </h1>
      <Button className={styles.start} onClick={onStart}>
        Take photo
      </Button>
      <div className={styles.row} aria-hidden="true">
        {/* Two identical halves, so sliding by half the width loops without a jump. */}
        <div className={styles.track}>
          {[0, 1, 2, 3].flatMap((copy) =>
            ROW.map((frame) => <img key={`${copy}-${frame.id}`} src={frame.preview} alt="" draggable={false} />),
          )}
        </div>
      </div>
    </main>
  );
}
