// Loads data.json, the one file with all the sample data. Everything in it is made up.
// The backend reads the same file for its keyword rules and tests.
//
// Statuses: not_started, asked, confirmed, done, needs_you.
// A needs_you task points to an entry in `decisions`. `today` is the sample's date. A
// board the president starts themselves uses the real one. `keywords` and `sortRules` are only for keyword sorting.
const response = await fetch(new URL('../data.json', import.meta.url));
export const data = await response.json();
