import { wear } from '../theme';

// Read in the head of the page, before anything is drawn: else a dark page would flash in a light browser.
export default defineUnlistedScript(() => wear());
