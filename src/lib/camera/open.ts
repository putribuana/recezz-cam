import { wait } from '../wait';

/** The side of the phone a camera is on, in the words of the browser: `user` is the front. */
export type Side = 'user' | 'environment';

/** Some phones need a moment to let go of one camera before they can open the other. Milliseconds. */
const TRY_AGAIN_AFTER = [200, 600];
/** Such a phone says no at once. A webcam that hangs takes 10 seconds, and trying that again only keeps the visitor waiting. */
const SLOW_FAILURE = 2000;

async function open(wanted: MediaTrackConstraints, signal: AbortSignal, pauses = TRY_AGAIN_AFTER): Promise<MediaStream> {
  signal.throwIfAborted();
  const asked = performance.now();
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { ...wanted, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
  } catch (error) {
    const [pause, ...rest] = pauses;
    const passing = ['NotReadableError', 'AbortError'].includes((error as Error).name) && performance.now() - asked < SLOW_FAILURE;
    if (!pause || !passing) throw error;
    await wait(pause, signal);
    return open(wanted, signal, rest);
  }
}

const listCameras = async () =>
  (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'videoinput') as InputDeviceInfo[];

/**
 * The main camera on the back of an Android phone, undefined on everything else.
 *
 * Chrome lists the rear cameras from last to first. Asked for just any of them, it opens the wide or
 * the zoom lens on many phones, and that one may have no light. The main camera has the lowest number.
 */
export function mainRearCamera(cameras: Pick<MediaDeviceInfo, 'label' | 'deviceId'>[]): string | undefined {
  return cameras
    .map(({ label, deviceId }) => ({ deviceId, number: /^camera2? (\d+), facing back$/.exec(label)?.[1] }))
    .filter(({ number }) => number !== undefined)
    .sort((a, b) => Number(a.number) - Number(b.number))[0]?.deviceId;
}

/**
 * Kept from when the front camera was open. Only then every browser tells the names, and iPhones may
 * refuse a camera that is not asked for right in the tap, so there is no time to look it up.
 */
let mainRear: string | undefined;

/** Opens the camera on this side, or the front camera when there is none on the back. */
export async function openCamera(side: Side, signal: AbortSignal): Promise<MediaStream> {
  if (side === 'user') return open({ facingMode: 'user' }, signal);
  try {
    return await open(mainRear ? { deviceId: { exact: mainRear } } : { facingMode: { exact: 'environment' } }, signal);
  } catch (error) {
    if ((error as Error).name !== 'OverconstrainedError') throw error;
    return open({ facingMode: 'user' }, signal);
  }
}

/** The side this camera is on. Webcams do not tell, and count as the front. */
export const sideOf = (camera: MediaStreamTrack): Side =>
  camera.getSettings().facingMode === 'environment' ? 'environment' : 'user';

/** Looks around while this camera is open: is there one on the other side too? Not on a laptop, however many webcams it has. */
export async function findOtherSide(camera: MediaStreamTrack, asked: Side): Promise<boolean> {
  const cameras = await listCameras();
  mainRear = mainRearCamera(cameras);
  const { facingMode, deviceId } = camera.getSettings();
  // A webcam, or a device that gave the camera on the wrong side because it has no other.
  if (facingMode !== asked) return false;
  const other: Side = asked === 'user' ? 'environment' : 'user';
  return cameras.some((device) => {
    // Firefox tells the side of a camera only while it is open.
    const sides = device.getCapabilities?.().facingMode;
    return sides ? sides.includes(other) : device.deviceId !== deviceId;
  });
}

/** Whether this is a rear camera with a light. iPhones offer it from iOS 17.4, Firefox does not. */
export function hasFlash(camera: MediaStreamTrack): boolean {
  // Browsers say `true`; the standard has since changed to a list of the possible values.
  const { torch } = (camera.getCapabilities?.() ?? {}) as { torch?: boolean | boolean[] };
  return sideOf(camera) === 'environment' && [torch].flat().includes(true);
}

/** Turns the light of the rear camera on or off. A light that fails is no reason to go without the photo. */
export function setLight(camera: MediaStreamTrack, on: boolean) {
  // Alone in its request: Chrome refuses a light together with a size, and on its own it leaves the size as it is.
  const light = { torch: on } as MediaTrackConstraintSet;
  camera.applyConstraints({ advanced: [light] }).catch((error) => console.warn('The flash did not work', error));
}
