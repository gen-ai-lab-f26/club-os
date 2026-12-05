// Loads the sample data. Everything in both files is made up.
//
// seed.json is the v2 sample club the page starts with: projects, steps, rules, people,
// Docket's plan, a spotted project and one question. Its `today` is the sample's date.
// data.json is the old sample chat and keyword rules. The backend and its tests still use it.
const load = async (name) => (await fetch(new URL('../' + name, import.meta.url))).json();
export const seed = await load('seed.json');
export const data = await load('data.json');
