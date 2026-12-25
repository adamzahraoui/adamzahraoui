import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN is missing. Skipping the GitHub refresh.');
  process.exit(0);
}

const { username } = JSON.parse(await readFile(new URL('config.json', import.meta.url)));
const directory = new URL('data/', import.meta.url);
const target = new URL('github.json', directory);
const temporary = new URL(`github.${process.pid}.tmp`, directory);

async function graphql(query, variables) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'neon-profile-cards',
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json();
  if (!response.ok || payload.errors?.length || !payload.data) {
    throw new Error(payload.errors?.map(({ message }) => message).join('; ')
      || payload.message || `GitHub returned HTTP ${response.status}`);
  }
  return payload.data;
}

const activityQuery = `query ($login: String!) {
  user(login: $login) {
    login
    followers { totalCount }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date weekday contributionCount } }
      }
    }
  }
}`;
const repositoriesQuery = `query ($login: String!, $cursor: String) {
  user(login: $login) {
    repositories(first: 50, after: $cursor, privacy: PUBLIC, ownerAffiliations: [OWNER]) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        id isFork stargazerCount
        languages(first: 100, orderBy: {field: SIZE, direction: DESC}) {
          edges { size node { name } }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
}`;
const languagesQuery = `query ($id: ID!, $cursor: String!) {
  node(id: $id) {
    ... on Repository {
      languages(first: 100, after: $cursor, orderBy: {field: SIZE, direction: DESC}) {
        edges { size node { name } }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}`;

const { user } = await graphql(activityQuery, { login: username });
if (!user) throw new Error(`GitHub user ${username} was not found.`);
const activity = user.contributionsCollection;
const languages = new Map();
let cursor = null;
let repos = 0;
let stars = 0;
do {
  const { user: { repositories } } = await graphql(repositoriesQuery, { login: username, cursor });
  repos = repositories.totalCount;
  for (const repository of repositories.nodes) {
    stars += repository.stargazerCount;
    if (repository.isFork) continue;
    let page = repository.languages;
    while (page) {
      for (const { size, node: { name } } of page.edges) {
        languages.set(name, (languages.get(name) ?? 0) + size);
      }
      if (!page.pageInfo.hasNextPage) break;
      const { node } = await graphql(languagesQuery, { id: repository.id, cursor: page.pageInfo.endCursor });
      page = node.languages;
    }
  }
  cursor = repositories.pageInfo.hasNextPage ? repositories.pageInfo.endCursor : null;
} while (cursor);

const data = {
  username: user.login,
  stats: {
    commits: activity.totalCommitContributions,
    pullRequests: activity.totalPullRequestContributions,
    issues: activity.totalIssueContributions,
    stars,
    repos,
    followers: user.followers.totalCount,
  },
  languages: [...languages.entries()].sort(([a], [b]) => a.localeCompare(b)),
  calendar: activity.contributionCalendar,
};

await mkdir(directory, { recursive: true });
await writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`);
await rename(temporary, target);
console.log(`Saved GitHub data for @${user.login}.`);
