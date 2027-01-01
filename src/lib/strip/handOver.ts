import type { Keepsake } from './composeStrip';

/** Swedish dates read 2026-01-31 09:05:00, so the digits alone make a sortable local time. */
const fileName = (extension: string) => `recezzcam-${new Date().toLocaleString('sv-SE').replace(/\D/g, '')}.${extension}`;

export function save({ png }: Keepsake) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(png);
  link.download = fileName('png');
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/**
 * Opens the share menu of the phone or laptop with the picture in it. Browsers without one get the
 * picture on the clipboard, ready to paste into a chat, and if that is not allowed either it is saved.
 */
export async function share(keepsake: Keepsake): Promise<'shared' | 'cancelled' | 'copied' | 'saved'> {
  const files = [new File([keepsake.jpeg], fileName('jpg'), { type: 'image/jpeg' })];
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files, title: 'RecezzCam' });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      console.error(error);
    }
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': keepsake.png })]);
    return 'copied';
  } catch {
    save(keepsake);
    return 'saved';
  }
}
