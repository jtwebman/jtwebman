// Replants the trees from GitHub: one tree per contribution in the last 365 days.
// Needs the GitHub CLI, signed in as jtwebman. Run: node tools/update-trees.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const query =
  '{user(login:"jtwebman"){contributionsCollection{contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}';
const reply = JSON.parse(
  execFileSync('gh', ['api', 'graphql', '-f', `query=${query}`], { encoding: 'utf8' })
);
const days = reply.data.user.contributionsCollection.contributionCalendar.weeks
  .flatMap(week => week.contributionDays)
  .slice(-365);

const site = new URL('../site/', import.meta.url);
const total = days.reduce((sum, day) => sum + day.contributionCount, 0);
const last = days.at(-1).date;

writeFileSync(
  new URL('js/contributions.js', site),
  `// Written by tools/update-trees.mjs. GitHub contributions per day, oldest first.\n` +
    `export const firstDay = '${days[0].date}';\n` +
    `export const counts = '${days.map(day => day.contributionCount).join(' ')}'.split(' ').map(Number);\n`
);

const home = new URL('index.html', site);
const asOf = new Date(`${last}T12:00:00Z`).toLocaleDateString('en-US', {
  dateStyle: 'long',
  timeZone: 'UTC',
});
writeFileSync(
  home,
  readFileSync(home, 'utf8')
    .replace(/<data id="trees"[^>]*>[^<]*/g, `<data id="trees" value="${total}">${total.toLocaleString('en-US')}`)
    .replace(/<time id="as-of"[^>]*>[^<]*/g, `<time id="as-of" datetime="${last}">${asOf}`)
);
console.log(`${total} trees over ${days.length} days, ending ${last}`);
