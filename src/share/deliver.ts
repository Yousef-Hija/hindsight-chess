/** Gets a finished file out of the app: saving, copying, and the device's own share sheet. */

/**
 * Saves a file through the browser. A page that hosts the app and has its own way to save can listen for
 * "hindsight:save" on the window and cancel it.
 */
export function download(blob: Blob, name: string): void {
  if (!dispatchEvent(new CustomEvent('hindsight:save', { cancelable: true, detail: { blob, name } }))) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // The browser reads the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const canCopyImages = (): boolean => typeof ClipboardItem !== 'undefined' && Boolean(navigator.clipboard?.write);

export const copyImage = (png: Blob): Promise<void> => navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);

const asFile = (blob: Blob, name: string): File => new File([blob], name, { type: blob.type });

export function canShare(blob: Blob, name: string): boolean {
  try {
    return Boolean(navigator.canShare?.({ files: [asFile(blob, name)] }));
  } catch {
    return false;
  }
}

/** Resolves quietly when the reader closes the share sheet. */
export async function share(blob: Blob, name: string, title: string): Promise<void> {
  try {
    await navigator.share({ files: [asFile(blob, name)], title });
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) throw e;
  }
}

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / 1024 / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
