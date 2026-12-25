import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as icons from 'simple-icons';
import { Card, circle, escape, roundRect, textWidth } from './svg.mjs';
import { tracePortrait } from './trace.mjs';
import { calendarStreaks, formatDay, languageShares, sampleActivity } from './activity.mjs';

const config = JSON.parse(await readFile(new URL('config.json', import.meta.url)));
const date = new Date().toISOString().slice(0, 10);
const themes = ['dark', 'light'];
const cardDirectory = new URL('cards/', import.meta.url);
const number = value => new Intl.NumberFormat('en').format(value);
const [full, half] = [1280, 630];
const brandPaths = new Map(Object.values(icons).map(entry => [entry.slug, entry.path]));

let cached;
try {
  cached = JSON.parse(await readFile(new URL('data/github.json', import.meta.url)));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const sample = cached?.username?.toLowerCase() !== config.username.toLowerCase();
const activity = sample ? sampleActivity(date) : cached;
const { calendar, stats } = activity;

const shapes = {
  pin: 'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13Z M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  repo: 'M5 3h15v15H7a2 2 0 0 0 0 4h13M5 3v17m4-13h6m-6 4h6m-5 7v-3h4v3',
  mail: 'M2 5h20v14H2ZM2 5l10 8 10-8',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c-5 5-5 15 0 20m0-20c5 5 5 15 0 20',
  linkedin: 'M2 2h20v20H2ZM7 10v7m0-10h.01M11 17v-7m0 3c0-4 6-4 6 0v4',
  arrow: 'M5 19 19 5m-9 0h9v9',
  code: 'M9 6 3 12l6 6m6-12 6 6-6 6m-1-15-4 18',
};

function icon(card, key, x, y, size, start, end, weight = 2) {
  const brand = brandPaths.get(key);
  const scale = size / 24;
  card.tube(brand ?? shapes[key] ?? shapes.code, start, end, {
    transform: `translate(${x} ${y}) scale(${scale})`, scale,
    weight: brand ? Math.min(1.45, weight) : weight,
  });
}

function heading(card, title, note = '') {
  card.shell();
  card.write(title, 36, 53, { size: 33, style: 'heading', start: 0.10, end: 0.38 });
  if (note) card.write(note, card.width - 36, 48, { size: 17, color: 'muted', anchor: 'end', start: 0.22, end: 0.54 });
  card.tube(`M36 70H${card.width - 36}`, 0.27, 0.8, { weight: 1.45 });
}

function dataHeading(card, title, note) {
  heading(card, title, sample ? 'Sample data' : note);
}

function wrap(items, size, width, separator = ' ') {
  const lines = [];
  let line = '';
  for (const item of items) {
    const next = line ? `${line}${separator}${item}` : item;
    if (line && textWidth(next, size, 'mono') > width) {
      lines.push(line);
      line = item;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function headerCard(portrait) {
  const card = new Card(`${config.fullName} · ${config.name}. ${config.role}. ${config.location}. @${config.username}`, full, 440);
  card.shell();
  const scale = Math.min(455 / portrait.width, 404 / portrait.height);
  const x = 46 + (455 - portrait.width * scale) / 2;
  const y = 19 + (404 - portrait.height * scale) / 2;
  const [left, top] = portrait.origin ?? [0, 0];
  const transform = `translate(${x} ${y}) scale(${scale}) translate(${-left} ${-top})`;
  portrait.paths.forEach((line, index) => {
    const outline = line.kind === 'outline';
    const start = line.start ?? 0.12 + index * 3.25 / Math.max(1, portrait.paths.length - 1);
    const end = line.end ?? start + (outline ? 1.05 : 0.66);
    card.tube(line.path, start, end, {
      transform, scale,
      fill: line.fill,
      weight: line.weight ?? (outline ? 2.9 : 1.95),
      opacity: line.opacity ?? (outline ? 1 : 0.88),
    });
  });
  const name = config.name.toLocaleUpperCase('en');
  card.letters(name, 510, 257, {
    size: 226, gap: 13, maxWidth: 714, start: 0.94, step: 0.47, draw: 0.95,
    weight: 3.3, fill: 'var(--faint)',
  });
  card.write(config.role, 513, 318, { style: 'heading', size: 32, start: 3.42, end: 4.33, type: true, maxWidth: 720 });
  icon(card, 'pin', 512, 344, 22, 4.12, 4.56);
  card.write(config.location, 545, 362, { size: 21, color: 'muted', start: 4.28, end: 4.63, maxWidth: 370 });
  card.write(`@${config.username}`, 1231, 362, { size: 21, anchor: 'end', color: 'tube', start: 4.28, end: 4.63 });
  return card;
}

function aboutCard() {
  const entries = config.about;
  const card = new Card(`About. ${entries.map(entry => `${entry.when}: ${entry.what}`).join('. ')}`,
    full, 109 + entries.length * 57);
  heading(card, 'About');
  if (entries.length > 1) card.tube(`M56 120V${120 + (entries.length - 1) * 57}`, 0.67, 1.56, { weight: 2.25 });
  entries.forEach(({ when, what }, index) => {
    const y = 120 + index * 57;
    const start = 0.86 + index * 2.2 / Math.max(1, entries.length);
    card.tube(circle(56, y, 9), start, start + 0.38, {
      fill: index ? 'none' : 'var(--soft)', weight: 2.1,
    });
    card.write(when, 88, y + 7, { size: 19, color: 'tube', start: start + 0.13, end: start + 0.42, type: true, maxWidth: 155 });
    card.write(what, 260, y + 8, { size: 25, style: 'heading', start: start + 0.30, end: start + 0.95, type: true, maxWidth: 975 });
  });
  return card;
}

function stackCard() {
  const stack = config.stack.slice(0, 16);
  const card = new Card(`Stack. ${stack.map(([name]) => name).join(', ')}`,
    full, 114 + Math.ceil(stack.length / 8) * 126);
  heading(card, 'Stack', `${stack.length} tools I reach for`);
  stack.forEach(([name, slug], index) => {
    const x = 36 + (index % 8) * 152;
    const y = 95 + Math.floor(index / 8) * 126;
    const start = 0.78 + index * 0.24;
    card.background.push(`<rect x="${x}" y="${y}" width="142" height="113" rx="12" fill="var(--bg)" stroke="var(--edge)"/>`);
    card.tube(roundRect(x, y, 142, 113, 12), start, start + 0.43, { weight: 1.8 });
    icon(card, slug, x + 52, y + 23, 38, start + 0.23, start + 1.0);
    card.write(name, x + 71, y + 88, {
      size: 17, anchor: 'middle', start: start + 0.76, end: start + 1.05, maxWidth: 126,
    });
  });
  return card;
}

function statsCard() {
  const metrics = [
    ['Commits', stats.commits], ['PRs', stats.pullRequests], ['Issues', stats.issues],
    ['Stars', stats.stars], ['Repos', stats.repos], ['Followers', stats.followers],
  ];
  const card = new Card(`GitHub stats. ${sample ? 'Sample data. ' : ''}${metrics.map(([label, value]) => `${label} ${number(value)}`).join(', ')}. Commits, PRs and issues cover the past year.`,
    half, 366);
  dataHeading(card, 'GitHub Stats', '@' + config.username);
  card.background.push('<path d="M36 208H594M219 93V319M411 93V319" fill="none" stroke="var(--faint)" stroke-width="1.4"/>');
  metrics.forEach(([label, value], index) => {
    const x = 123 + index % 3 * 192;
    const y = index < 3 ? 157 : 275;
    const start = 0.85 + index * 0.24;
    card.letters(number(value), x, y, { size: 61, maxWidth: 155, anchor: 'middle', gap: 3, start, step: 0.10, draw: 0.54, weight: 1.95 });
    card.write(label, x, y + 34, { size: 19, color: 'muted', anchor: 'middle', start: start + 0.35, end: start + 0.74 });
  });
  card.write('Commits, PRs & issues · past year', 315, 344, { size: 15, color: 'muted', anchor: 'middle', start: 2, end: 2.3 });
  return card;
}

function languagesCard() {
  const shares = languageShares(activity.languages);
  const percentage = (share) => share < 0.001 ? '<0.1%' : `${(share * 100).toFixed(1)}%`;
  const card = new Card(`Languages by bytes in owned public repositories, excluding forks. ${sample ? 'Sample data. ' : ''}${shares.map(({ language, share }) => `${language} ${percentage(share)}`).join(', ')}`,
    half, 366);
  dataHeading(card, 'Languages', 'Public repo bytes');
  if (!shares.length) card.write('No public language data', 36, 124, { color: 'muted' });
  shares.forEach(({ language, share }, index) => {
    const y = 106 + index * 42;
    const start = 0.86 + index * 0.24;
    card.write(language, 36, y, { size: 18, start, end: start + 0.34, maxWidth: 430 });
    card.write(percentage(share), 594, y, { size: 18, color: 'muted', anchor: 'end', start: start + 0.25, end: start + 0.60 });
    card.background.push(`<path d="M40 ${y + 15}H590" stroke="var(--faint)" stroke-width="7" stroke-linecap="round"/>`);
    card.tube(`M40 ${y + 15}h${Math.max(0.5, 550 * share).toFixed(2)}`, start + 0.17, start + 0.94, { weight: 7 });
  });
  return card;
}

function streakDates(streak) {
  if (!streak.count) return '—';
  const start = formatDay(streak.start.date);
  const end = formatDay(streak.end.date);
  return start === end ? start : `${start} – ${end}`;
}

function contributionsCard() {
  const { current, longest } = calendarStreaks(calendar);
  const card = new Card(`Contributions. ${sample ? 'Sample data. ' : ''}${number(calendar.totalContributions)} over the past year. Current streak ${current.count} days, ${streakDates(current)}. Longest streak ${longest.count} days, ${streakDates(longest)}.`,
    full, 341);
  dataHeading(card, 'Contributions', 'Past year');
  const gridX = 81;
  const cell = Math.min(16, 852 / Math.max(1, calendar.weeks.length));
  const gridY = 126;
  const lastWeek = calendar.weeks.length - 1;
  const peak = Math.max(1, ...calendar.weeks.flatMap(week => week.contributionDays.map(day => day.contributionCount)));
  const levels = [0, 0.26, 0.43, 0.61, 0.84];
  let lastMonth = '';
  let lastLabel = -5;

  for (const [week, { contributionDays }] of calendar.weeks.entries()) {
    const monthChange = contributionDays.find(({ date }) => date.endsWith('-01'));
    const month = (monthChange ?? contributionDays[0])?.date.slice(0, 7);
    const x = gridX + week * cell;
    if (month && month !== lastMonth && week - lastLabel >= 4) {
      const monthLabel = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
      card.write(monthLabel, x, 109, { size: 15, color: 'muted', start: 0.65, end: 1.02 });
      lastMonth = month;
      lastLabel = week;
    }
    const groups = levels.map(() => []);
    const start = 0.76 + 3.45 * week / Math.max(1, lastWeek);
    for (const { weekday, contributionCount } of contributionDays) {
      const y = gridY + weekday * 23;
      const level = contributionCount ? Math.min(4, Math.ceil(4 * Math.sqrt(contributionCount / peak))) : 0;
      groups[level].push(roundRect(x, y, cell - 3.5, 17, 2.5));
    }
    groups.forEach((paths, level) => {
      if (!paths.length) return;
      card.tube(paths.join(''), start, start + 0.30, { weight: level ? 1.45 : 1.05, opacity: level ? 0.72 + level * 0.07 : 0.32 });
      if (level) {
        const fade = card.animate('fade', start + 0.12, start + 0.47);
        card.tubes.push({ fill: `<g opacity="${levels[level]}"><path class="${fade}" d="${paths.join('')}" fill="var(--tube)"/></g>` });
      }
    });
    const pulsePaths = groups.slice(1).flat().join('');
    if (pulsePaths) {
      const pulseStart = 4.85 + 1.65 * week / Math.max(1, lastWeek);
      const pulse = card.animate('pulse', pulseStart, pulseStart + 0.18);
      card.tubes.push({ fill: `<path class="pulse ${pulse}" d="${pulsePaths}" fill="var(--accent)"/>` });
    }
  }
  for (const [label, row] of [['Mon', 1], ['Wed', 3], ['Fri', 5]]) {
    card.write(label, 65, gridY + row * 23 + 13, { size: 15, color: 'muted', anchor: 'end', start: 0.65, end: 1.02 });
  }
  if (longest.count) {
    const startX = gridX + longest.start.week * cell;
    const endX = gridX + (longest.end.week + 1) * cell - 3.5;
    card.tube(`M${startX} 299H${endX}`, 4.92, 5.58, { weight: 3 });
    card.write('Longest streak', Math.max(155, Math.min(852, (startX + endX) / 2)), 322,
      { size: 15, anchor: 'middle', color: 'muted', start: 5.15, end: 5.65 });
  }
  card.background.push('<path d="M963 91V310" stroke="var(--faint)" stroke-width="1.5"/>');
  const metrics = [
    ['Contributions', calendar.totalContributions, calendar.weeks[0]?.contributionDays[0]?.date
      ? `Since ${formatDay(calendar.weeks[0].contributionDays[0].date, true)}` : 'Past year'],
    ['Current streak', current.count, streakDates(current)],
    ['Longest streak', longest.count, streakDates(longest)],
  ];
  metrics.forEach(([label, value, detail], index) => {
    const y = 122 + index * 82;
    const start = 1.32 + index * 0.44;
    card.letters(number(value), 993, y, { size: 47, maxWidth: 237, gap: 2, start, step: 0.11, draw: 0.55, weight: 1.7 });
    card.write(label, 993, y + 20, { size: 16, start: start + 0.35, end: start + 0.68 });
    card.write(detail, 993, y + 38, { size: 14, color: 'muted', start: start + 0.54, end: start + 0.84 });
  });
  return card;
}

function projectCard({ name, description, language, role, status, stack = [], featured }) {
  const width = featured ? full : half;
  const contentWidth = featured ? width - 76 : 550;
  const descriptionSize = featured ? 22 : 19;
  const stackSize = 20;
  const lines = wrap(description.split(/\s+/), descriptionSize, contentWidth);
  const stackLines = wrap(stack, stackSize, contentWidth, ' · ');
  const metadataY = featured ? 91 + lines.length * 28 + 7 : 156;
  const stackY = metadataY + 49;
  const height = stackLines.length ? stackY + (stackLines.length - 1) * 25 + 28 : metadataY + 28;
  const details = [
    `Main language: ${language}.`,
    role && `Role: ${role}.`,
    status && `Status: ${status}.`,
    stack.length && `Tech stack: ${stack.join(', ')}.`,
  ].filter(Boolean).join(' ');
  const card = new Card(`${name}. ${description} ${details}`, width, height);
  card.shell();
  icon(card, 'repo', 36, 29, 29, 0.52, 1.20);
  icon(card, 'arrow', width - 65, 31, 25, 0.68, 1.28);
  card.write(name, 80, 52, { style: 'heading', size: featured ? 34 : 30, start: 0.83, end: 1.30, maxWidth: width - 170 });
  const visibleLines = featured ? lines : lines.slice(0, 2);
  visibleLines.forEach((line, index) => {
    const visible = index === visibleLines.length - 1 && visibleLines.length < lines.length ? `${line.trimEnd()}…` : line;
    card.write(visible, 36, 91 + index * (featured ? 28 : 25), {
      size: descriptionSize, start: 1.24 + index * 0.18, end: 1.63 + index * 0.18, maxWidth: contentWidth,
    });
  });
  card.tube(circle(43, metadataY - 6, 5), 1.66, 2.12, { weight: 1.55 });
  card.write([language, role, status].filter(Boolean).join(' · '), 59, metadataY, {
    size: featured ? 19 : 17, color: 'muted', start: 1.78, end: 2.13, maxWidth: width - 96,
  });
  if (stackLines.length) {
    card.tube(`M36 ${metadataY + 21}H${width - 36}`, 1.88, 2.3, { weight: 1.35 });
    stackLines.forEach((line, index) => {
      card.write(line, 36, stackY + index * 25, {
        size: stackSize, color: 'muted', start: 2.08 + index * 0.16, end: 2.49 + index * 0.16, maxWidth: contentWidth,
      });
    });
  }
  return card;
}

function linkCard({ name, icon: key }) {
  const card = new Card(name, 300, 78);
  card.shell();
  icon(card, key, 24, 24, 29, 0.51, 1.2);
  card.write(name, 66, 49, { style: 'heading', size: 27, start: 0.84, end: 1.29, maxWidth: 168 });
  icon(card, 'arrow', 252, 29, 20, 0.94, 1.52);
  return card;
}

function footerCard() {
  const updated = `Lit up ${formatDay(date, true)}. It refreshes every day.`;
  const card = new Card(`${config.footer}. ${updated}`, full, 162);
  card.shell();
  card.tube('M53 77H262M1018 77H1227', 0.52, 1.28, { weight: 1.55 });
  card.letters(config.footer.toLocaleUpperCase('en'), 640, 94, {
    size: 53, maxWidth: 700, anchor: 'middle', gap: 3, start: 0.85, step: 0.077, draw: 0.67, weight: 1.95, fill: 'var(--faint)',
  });
  card.write(updated, 640, 131, { size: 18, anchor: 'middle', color: 'muted', start: 2.64, end: 3.22, type: true });
  return card;
}

const portraitSource = new URL(config.portrait, import.meta.url);
const portrait = portraitSource.pathname.endsWith('.json')
  ? JSON.parse(await readFile(portraitSource, 'utf8'))
  : await tracePortrait(fileURLToPath(portraitSource));
const projectsHeading = new Card('Selected projects', full, 93);
heading(projectsHeading, 'Projects', 'Selected repositories');
const block = (id, card, width = 100, url) => ({ id, card, width, url });
const projects = config.projects.map((project, index) =>
  block(`project-${index + 1}`, projectCard(project), project.featured ? 100 : 49, project.url));
const links = config.links.map((link, index) => block(`link-${index + 1}`, linkCard(link), 23, link.url));
const rows = [
  [block('header', headerCard(portrait))],
  [block('about', aboutCard())],
  [block('stack', stackCard())],
  [block('stats', statsCard(), 49), block('languages', languagesCard(), 49)],
  [block('contributions', contributionsCard())],
  [block('projects', projectsHeading)],
];
for (const project of projects) {
  const previous = rows.at(-1);
  if (project.width === 49 && previous.length === 1 && previous[0].width === 49) previous.push(project);
  else rows.push([project]);
}
rows.push(links, [block('footer', footerCard())]);

await mkdir(cardDirectory, { recursive: true });
const files = new Set();
for (const { id, card } of rows.flat()) {
  await Promise.all(themes.map(async theme => {
    const filename = `${id}-${theme}.svg`;
    await writeFile(new URL(filename, cardDirectory), await card.render(theme));
    files.add(filename);
  }));
}
for (const filename of await readdir(cardDirectory)) {
  if (/-(dark|light)\.svg$/.test(filename) && !files.has(filename)) await unlink(new URL(filename, cardDirectory));
}

function picture({ id, card, width, url }) {
  const path = `profile/cards/${id}`;
  const markup = [
    '<picture>',
    `<source media="(prefers-color-scheme: dark)" srcset="${path}-dark.svg">`,
    `<source media="(prefers-color-scheme: light)" srcset="${path}-light.svg">`,
    `<img src="${path}-dark.svg" width="${width}%" alt="${escape(card.title)}">`,
    '</picture>',
  ].join('');
  return url ? `<a href="${escape(url)}">${markup}</a>` : markup;
}

const readme = '<!-- Generated by npm run render. Edit profile/config.json to update your profile. -->\n\n'
  + rows.map(row => `<p align="center">\n${row.map(picture).join('\n')}\n</p>`).join('\n\n') + '\n';
await writeFile(new URL('../README.md', import.meta.url), readme);
console.log(`Rendered ${files.size} cards and README.md (${sample ? 'sample data' : 'GitHub data'}).`);
