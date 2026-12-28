/**
 * Phones get the share sheet, which can reach a cloud drive or another device.
 * Everything else gets a download. Neither can tell us where the file ended up.
 */
export async function saveFile(file: File): Promise<'sent' | 'cancelled'> {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'sent';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      // Some browsers offer sharing and then refuse the file type. Download it instead.
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  // Choosing a folder can take a while, and the file is read only after that.
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
  return 'sent';
}
