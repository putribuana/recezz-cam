import { afterEach, describe, expect, it, vi } from 'vitest';
import { findOtherSide, hasFlash, mainRearCamera, openCamera, setLight } from '../src/lib/camera/open';

interface Device {
  label: string;
  /** What the browser tells about a camera that is not open. Firefox tells nothing. */
  sides?: string[];
  kind?: string;
}

const FRONT: Device = { label: 'camera 1, facing front', sides: ['user'] };
const REAR: Device = { label: 'camera 0, facing back', sides: ['environment'] };
const WIDE: Device = { label: 'camera 2, facing back', sides: ['environment'] };
const WEBCAM: Device = { label: 'USB camera', sides: [] };

const listed = (devices: Device[]) =>
  devices.map(({ label, sides, kind = 'videoinput' }) => ({ kind, label, deviceId: label, ...(sides && { getCapabilities: () => ({ facingMode: sides }) }) }));

/** A browser with these cameras. Every answer to a request is a name of an error, or the stream. */
const browser = (devices: Device[], ...answers: string[]) => {
  const getUserMedia = vi.fn(async (_: MediaStreamConstraints) => {
    const name = answers.shift();
    if (name) throw Object.assign(new Error(name), { name });
    return 'stream';
  });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia, enumerateDevices: async () => listed(devices) } });
  return { asked: () => getUserMedia.mock.calls.map(([{ video }]) => video as MediaTrackConstraints) };
};

const track = (facingMode?: string, capabilities?: object, label = '') =>
  ({
    getSettings: () => ({ facingMode, deviceId: label }),
    ...(capabilities && { getCapabilities: () => capabilities }),
  }) as unknown as MediaStreamTrack;

const signal = () => new AbortController().signal;
/** The rear camera is only asked for once the front camera has been open. */
const afterFront = () => findOtherSide(track('user'), 'user');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('mainRearCamera', () => {
  it('takes the lowest number, however Chrome lists the cameras', () => {
    expect(mainRearCamera(listed([FRONT, { label: 'camera 10, facing back' }, WIDE, REAR]) as MediaDeviceInfo[])).toBe(REAR.label);
  });

  it('knows the names of Chrome before version 139', () => {
    const [wide, main] = ['camera2 2, facing back', 'camera2 0, facing back'];
    expect(mainRearCamera(listed([{ label: wide }, { label: main }]) as MediaDeviceInfo[])).toBe(main);
  });

  it('leaves infrared cameras, iPhones and hidden names to the browser', () => {
    const others = ['camera 0, facing back, infrared', 'Back Camera', 'Kamera Belakang', ''];
    expect(mainRearCamera(listed(others.map((label) => ({ label }))) as MediaDeviceInfo[])).toBeUndefined();
  });
});

describe('openCamera', () => {
  it('asks for the front camera as before', async () => {
    const { asked } = browser([FRONT, WIDE, REAR]);
    await openCamera('user', signal());
    expect(asked()).toEqual([{ facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 } }]);
  });

  it('asks for the main rear camera by its id, and elsewhere for the rear side', async () => {
    const android = browser([FRONT, WIDE, REAR]);
    await afterFront();
    await openCamera('environment', signal());
    expect(android.asked()).toMatchObject([{ deviceId: { exact: REAR.label } }]);

    const iPhone = browser([{ label: 'Kamera Depan' }, { label: 'Kamera Belakang' }]);
    await afterFront();
    await openCamera('environment', signal());
    expect(iPhone.asked()).toMatchObject([{ facingMode: { exact: 'environment' } }]);
  });

  it('asks at once, because iPhones may refuse a camera that is asked for after the tap', () => {
    const { asked } = browser([FRONT, REAR]);
    void openCamera('environment', signal());
    expect(asked()).toHaveLength(1);
  });

  it('takes the front camera when there is none on the back', async () => {
    const { asked } = browser([WEBCAM], 'OverconstrainedError');
    await expect(openCamera('environment', signal())).resolves.toBe('stream');
    expect(asked()[1]).toMatchObject({ facingMode: 'user' });
  });

  it('tries again when the phone has not let go of the other camera yet', async () => {
    vi.useFakeTimers();
    const { asked } = browser([FRONT, REAR], 'NotReadableError', 'AbortError');
    const stream = openCamera('environment', signal());
    await vi.runAllTimersAsync();
    await expect(stream).resolves.toBe('stream');
    expect(asked()).toHaveLength(3);
  });

  it('gives up after three times, and at once when the visitor says no', async () => {
    vi.useFakeTimers();
    const busy = browser([FRONT], ...Array<string>(9).fill('NotReadableError'));
    const failure = expect(openCamera('user', signal())).rejects.toThrow('NotReadableError');
    await vi.runAllTimersAsync();
    await failure;
    expect(busy.asked()).toHaveLength(3);

    const blocked = browser([FRONT], 'NotAllowedError');
    await expect(openCamera('environment', signal())).rejects.toThrow('NotAllowedError');
    expect(blocked.asked()).toHaveLength(1);
  });

  it('does not wait again for a webcam that hangs', async () => {
    vi.useFakeTimers();
    const getUserMedia = vi.fn(() => new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('Timeout starting video source'), { name: 'AbortError' })), 10_000)));
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const failure = expect(openCamera('user', signal())).rejects.toThrow('Timeout');
    await vi.runAllTimersAsync();
    await failure;
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('does not open a camera for a screen that has closed', async () => {
    vi.useFakeTimers();
    const { asked } = browser([FRONT], 'NotReadableError');
    const closing = new AbortController();
    const failure = expect(openCamera('user', closing.signal)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(100);
    closing.abort();
    await vi.runAllTimersAsync();
    await failure;
    expect(asked()).toHaveLength(1);

    const gone = browser([FRONT, REAR]);
    await expect(openCamera('environment', closing.signal)).rejects.toThrow();
    expect(gone.asked()).toHaveLength(0);
  });
});

describe('findOtherSide', () => {
  it('finds the other camera of a phone from both sides', async () => {
    browser([FRONT, WIDE, REAR]);
    expect(await findOtherSide(track('user', {}, FRONT.label), 'user')).toBe(true);
    expect(await findOtherSide(track('environment', {}, REAR.label), 'environment')).toBe(true);
  });

  it('works without knowing the sides of closed cameras', async () => {
    browser([{ label: 'a' }, { label: 'b' }]);
    expect(await findOtherSide(track('user', {}, 'a'), 'user')).toBe(true);
  });

  it('is false on laptops, also with a second webcam, an infrared camera or a microphone', async () => {
    browser([WEBCAM, WEBCAM]);
    expect(await findOtherSide(track(undefined, {}, WEBCAM.label), 'user')).toBe(false);
    browser([FRONT, { label: 'IR camera', sides: ['user'] }, WEBCAM]);
    expect(await findOtherSide(track('user', {}, FRONT.label), 'user')).toBe(false);
    browser([{ label: 'a' }, { label: 'b', kind: 'audioinput' }]);
    expect(await findOtherSide(track('user', {}, 'a'), 'user')).toBe(false);
  });

  it('is false when the browser gave the camera on the other side than asked', async () => {
    browser([{ label: 'a' }, { label: 'b' }]);
    expect(await findOtherSide(track('user', {}, 'a'), 'environment')).toBe(false);
  });
});

describe('hasFlash', () => {
  it('is for the rear camera only', () => {
    expect(hasFlash(track('environment', { torch: true }))).toBe(true);
    expect(hasFlash(track('user', { torch: true }))).toBe(false);
    expect(hasFlash(track(undefined, { torch: true }))).toBe(false);
  });

  it('reads the value of the browsers and of the newer standard', () => {
    expect(hasFlash(track('environment', { torch: [false, true] }))).toBe(true);
    expect(hasFlash(track('environment', { torch: [false] }))).toBe(false);
    expect(hasFlash(track('environment', {}))).toBe(false);
    expect(hasFlash(track('environment'))).toBe(false);
  });
});

describe('setLight', () => {
  it('asks for nothing but the light, and carries on when it fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const applyConstraints = vi.fn(async () => Promise.reject(new Error('no light')));
    setLight({ applyConstraints } as unknown as MediaStreamTrack, true);
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    warn.mockRestore();
  });
});
