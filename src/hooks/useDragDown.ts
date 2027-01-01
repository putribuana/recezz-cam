import { type PointerEvent, useRef, useState } from 'react';

/** Smaller moves are taps, so buttons inside the sheet keep working. */
const SLOP = 6;
/** Letting go this far down, as a share of the sheet, closes it. */
const FAR = 0.3;
/** So does a quick flick, in pixels per millisecond. */
const FAST = 0.5;
/** A finger that rests this long before it lets go does not flick any more. Milliseconds. */
const REST = 80;

/** Lets a sheet at the bottom of the screen follow the finger down, and closes it when it is pulled far or fast enough. */
export function useDragDown(onClose: () => void) {
  const [offset, setOffset] = useState(0);
  const drag = useRef<{ startY: number; lastY: number; lastTime: number; speed: number; moving: boolean } | null>(null);

  const end = (event: PointerEvent<HTMLElement>) => {
    const { current } = drag;
    drag.current = null;
    if (!current?.moving) return;
    setOffset(0);
    if (event.type !== 'pointerup') return;
    const pulled = event.clientY - current.startY;
    const flicked = pulled > SLOP && current.speed > FAST && event.timeStamp - current.lastTime < REST;
    if (flicked || pulled > event.currentTarget.offsetHeight * FAR) onClose();
  };

  return {
    offset,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (!event.isPrimary || event.button !== 0) return;
        drag.current = { startY: event.clientY, lastY: event.clientY, lastTime: event.timeStamp, speed: 0, moving: false };
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const { current } = drag;
        if (!current) return;
        const pulled = event.clientY - current.startY;
        if (!current.moving) {
          if (Math.abs(pulled) < SLOP) return;
          current.moving = true;
          // From here on the sheet gets every move, also outside it, and the button under the finger gets no click.
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        current.speed = (event.clientY - current.lastY) / Math.max(1, event.timeStamp - current.lastTime);
        current.lastY = event.clientY;
        current.lastTime = event.timeStamp;
        setOffset(Math.max(0, pulled));
      },
      onPointerUp: end,
      onPointerCancel: end,
    },
  };
}
