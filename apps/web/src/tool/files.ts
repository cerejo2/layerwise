/** Saving what the page makes: the slicer files, the report, the share clip. */

/** Safe in a file name on every system; accents stay. */
export const fileSafe = (s: string) =>
  [...s.normalize('NFC')]
    .filter((c) => c >= ' ')
    .join('')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '') || 'part';

/** Hands the file to the browser's downloads. */
export function saveFile(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The part's name as the files carry it. */
export function partFileBase(label: string): string {
  return fileSafe(label.replace(/\.(stl|3mf|obj)$/i, ''));
}
