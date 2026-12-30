import { install } from '../overlay/overlay';

// The code stays outside: WXT reads this file in Node while building, and only the body of the function is left out then.
export default defineUnlistedScript(() => {
  install();
});
