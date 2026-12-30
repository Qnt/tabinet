import { art } from '../engine/art';

export default defineUnlistedScript(() => {
  globalThis.__cardArt = art;
});
