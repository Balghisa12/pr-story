// Probe used by isMain.test.mjs (not a *.test.mjs, so vitest won't collect it).
// Prints whether it considers itself the entry script.
import { isMain } from '../is-main.mjs';

console.log(isMain(import.meta.url) ? 'MAIN' : 'NOT_MAIN');
