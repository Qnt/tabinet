import { art as local } from './art';

declare global {
  var __cardArt: typeof local;
}

// Quick save may install the overlay before the renderer arrives.
export const renderer = () => (import.meta.env.SHARED_ART ? globalThis.__cardArt : local);
