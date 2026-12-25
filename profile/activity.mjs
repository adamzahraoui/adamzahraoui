const day = 86_400_000;

const dateAt = timestamp => new Date(timestamp).toISOString().slice(0, 10);

export const formatDay = (date, withYear = false) => new Intl.DateTimeFormat('en', {
  month: 'short', day: 'numeric', ...(withYear && { year: 'numeric' }), timeZone: 'UTC',
}).format(new Date(`${date}T00:00:00Z`));

export function sampleActivity(date) {
  const end = Date.parse(date);
  const weeks = [];
  let totalContributions = 0;
  for (let index = 0; index < 365; index++) {
    const timestamp = end - (364 - index) * day;
    const weekday = new Date(timestamp).getUTCDay();
    if (!index || weekday === 0) weeks.push({ contributionDays: [] });
    const seed = Math.imul(index + 1, 0x9e3779b1);
    const value = ((seed ^ (seed >>> 16)) >>> 0) % 23;
    const count = value < (weekday === 0 || weekday === 6 ? 17 : 12) ? 0 : (value - 11) % 12;
    totalContributions += count;
    weeks.at(-1).contributionDays.push({ date: dateAt(timestamp), weekday, contributionCount: count });
  }
  return {
    stats: { commits: 412, pullRequests: 38, issues: 17, stars: 56, repos: 24, followers: 12 },
    languages: [['TypeScript', 45], ['C', 27], ['JavaScript', 13], ['CSS', 8], ['Shell', 5], ['Other', 2]],
    calendar: { weeks, totalContributions },
  };
}

export function languageShares(languages, limit = 6) {
  const sorted = languages.filter(([, size]) => size > 0)
    .sort(([a, sizeA], [b, sizeB]) => sizeB - sizeA || a.localeCompare(b));
  const total = sorted.reduce((sum, [, size]) => sum + size, 0);
  const displayed = sorted.slice(0, sorted.length > limit ? limit - 1 : limit);
  if (displayed.length < sorted.length) {
    const remainder = sorted.slice(displayed.length).reduce((sum, [, size]) => sum + size, 0);
    displayed.push(['Other', remainder]);
  }
  return displayed.map(([language, size]) => ({ language, share: size / total }));
}

export function calendarStreaks(calendar) {
  const days = calendar.weeks.flatMap((week, index) =>
    week.contributionDays.map(entry => ({ ...entry, week: index })));
  let longest = { count: 0 };
  let running = { count: 0 };
  let current = { count: 0 };
  days.forEach((entry, index) => {
    const previous = days[index - 1];
    if (entry.contributionCount > 0) {
      const contiguous = previous && Date.parse(entry.date) - Date.parse(previous.date) === day;
      running = {
        count: contiguous ? running.count + 1 : 1,
        start: contiguous && running.count ? running.start : entry,
        end: entry,
      };
      if (running.count >= longest.count) longest = running;
    } else {
      running = { count: 0 };
    }
    // A calendar day still in progress does not break yesterday's streak.
    if (index === days.length - 2 || (index === days.length - 1 && running.count)) current = running;
  });
  return { current, longest };
}
