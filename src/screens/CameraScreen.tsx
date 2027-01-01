import { type MouseEvent, useEffect, useRef } from 'react';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { PhotoStrip } from '../components/PhotoStrip';
import { CONFIG } from '../config';
import { type CameraChoice, type CameraStatus, useCamera } from '../hooks/useCamera';
import { type Shot, usePhotoSession } from '../hooks/usePhotoSession';
import type { PhotoFrame } from '../types';
import styles from './CameraScreen.module.css';

const MESSAGES: Record<Exclude<CameraStatus, 'ready'>, string> = {
  starting: 'Allow the camera to start.',
  reopening: 'One moment.',
  blocked: 'The camera is blocked. Allow it next to the address bar, then try again.',
  missing: 'No camera found. Connect one, then try again.',
  busy: 'Another app is using the camera. Close it, then try again.',
  failed: 'The camera is not working. Try again.',
};

interface CameraScreenProps {
  frame: PhotoFrame;
  choice: CameraChoice;
  onChoose: (choice: CameraChoice) => void;
  onChangeFrame: () => void;
  onHome: () => void;
  onDone: (shots: Shot[]) => void;
}

export function CameraScreen({ frame, choice, onChoose, onChangeFrame, onHome, onDone }: CameraScreenProps) {
  const video = useRef<HTMLVideoElement>(null);
  const camera = useCamera(video, choice);
  const ready = camera.status === 'ready';
  const waiting = camera.status === 'starting' || camera.status === 'reopening';
  const { count, shots, start } = usePhotoSession({
    video,
    ready,
    light: camera.hasFlash && choice.flash ? camera.light : undefined,
    onDone,
    onFail: camera.fail,
  });
  const counting = count !== null;
  const urls = shots.map((shot) => shot.url);

  // Browsers load a font when it is first used, which is too late for the first number.
  useEffect(() => {
    document.fonts.load('1em Anton', '321').catch(() => {});
  }, []);

  // The strip sits where "Use this frame" was one screen ago, so the second half of a double click lands on it.
  const changeFrame = (event: MouseEvent) => {
    if (event.detail < 2) onChangeFrame();
  };

  return (
    <main className={styles.screen}>
      <Header onHome={onHome} />

      <div className={styles.preview}>
        <video
          key={camera.key}
          ref={video}
          className={`${styles.video} ${camera.side === 'user' ? styles.mirror : ''}`}
          aria-label="Camera view"
          playsInline
          muted
        />
        {camera.status === 'ready' ? (
          <span className={styles.guide} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
        ) : (
          <div className={styles.message} role="status">
            <p>{MESSAGES[camera.status]}</p>
            {!waiting && <Button onClick={camera.retry}>Try again</Button>}
          </div>
        )}
        {counting && (
          <div className={styles.countdown} role="timer" aria-live="assertive">
            {/* The keys restart the animation for every number and every flash. */}
            {count > 0 ? (
              <span key={`${shots.length}-${count}`} className={styles.number}>
                {count}
              </span>
            ) : (
              <span key="flash" className={styles.flash} />
            )}
          </div>
        )}
        {counting ? (
          <div className={styles.strip} role="group" aria-label={`${shots.length} of ${CONFIG.shots} photos taken`}>
            <PhotoStrip frame={frame} photos={urls} />
          </div>
        ) : (
          <button type="button" className={styles.strip} aria-label="Change frame" onClick={changeFrame}>
            <PhotoStrip frame={frame} photos={[]} />
          </button>
        )}
      </div>

      <div className={styles.controls}>
        <button type="button" className={styles.frameButton} aria-label="Change frame" disabled={counting} onClick={changeFrame}>
          <img src={frame.preview} alt="" />
        </button>
        <div className={styles.thumbnails} role="group" aria-label="Photos taken so far">
          {Array.from({ length: CONFIG.shots }, (_, i) => (
            <span key={i} className={styles.thumbnail}>
              {urls[i] && <img src={urls[i]} alt="" />}
            </span>
          ))}
        </div>
        <div className={styles.tools}>
          {ready && camera.hasFlash && (
            <button
              type="button"
              className={styles.tool}
              aria-label="Flash"
              aria-pressed={choice.flash}
              disabled={counting}
              onClick={() => onChoose({ ...choice, flash: !choice.flash })}
            >
              <Icon name={choice.flash ? 'flash' : 'flashOff'} />
            </button>
          )}
          {camera.canSwitch && (
            <button
              type="button"
              className={styles.tool}
              aria-label={choice.side === 'user' ? 'Switch to rear camera' : 'Switch to front camera'}
              disabled={counting}
              // Not `disabled`, which would take the keyboard focus away on every switch.
              aria-disabled={waiting}
              onClick={() => !waiting && onChoose({ ...choice, side: choice.side === 'user' ? 'environment' : 'user' })}
            >
              <Icon name="switchCamera" />
            </button>
          )}
        </div>
        <Button className={styles.take} disabled={counting || !ready} onClick={start}>
          Take photo
        </Button>
      </div>
    </main>
  );
}
