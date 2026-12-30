// Read IndexedDB here so only the finished file crosses the thread boundary.
import { saveBackup } from '../store/backup';

self.onmessage = async ({ data }: MessageEvent<number>) => {
  try {
    self.postMessage(await saveBackup(data));
  } catch {
    self.postMessage(null);
  }
};
