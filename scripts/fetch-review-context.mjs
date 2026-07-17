#!/usr/bin/env node

import { spawnSync } from "node:child_process";

const usage = `Usage:
  node scripts/fetch-review-context.mjs [PR_NUMBER_OR_URL] [--repo OWNER/REPO]

Examples:
  node scripts/fetch-review-context.mjs
  node scripts/fetch-review-context.mjs 123 --repo owner/repository
  node scripts/fetch-review-context.mjs https://github.com/owner/repository/pull/123`;

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function runGh(args) {
  const result = spawnSync("gh", args, {
    encoding: "utf8",
    maxBuffer: 50 * 1024 * 1024,
  });

  if (result.error) {
    fail(`Unable to run gh: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const detail = result.stderr.trim() || result.stdout.trim();
    fail(`gh ${args.slice(0, 2).join(" ")} failed${detail ? `: ${detail}` : ""}`);
  }

  return result.stdout;
}

function parseArguments(argv) {
  let prRef;
  let repository;

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];

    if (value === "--help" || value === "-h") {
      process.stdout.write(`${usage}\n`);
      process.exit(0);
    }

    if (value === "--repo" || value === "-R") {
      repository = argv[index + 1];
      if (!repository) {
        fail("--repo requires OWNER/REPO");
      }
      index += 1;
      continue;
    }

    if (value.startsWith("--repo=")) {
      repository = value.slice("--repo=".length);
      continue;
    }

    if (value.startsWith("-")) {
      fail(`Unknown option: ${value}\n\n${usage}`);
    }

    if (prRef) {
      fail(`Unexpected argument: ${value}\n\n${usage}`);
    }
    prRef = value;
  }

  if (repository && !/^[^/]+\/[^/]+$/.test(repository)) {
    fail("--repo must use OWNER/REPO format");
  }

  return { prRef, repository };
}

function graphql(query, variables) {
  const args = ["api", "graphql", "-f", `query=${query}`];

  for (const [key, value] of Object.entries(variables)) {
    if (value !== null && value !== undefined) {
      args.push("-F", `${key}=${value}`);
    }
  }

  return JSON.parse(runGh(args));
}

async function fetchConnection({ query, variables, select }) {
  const nodes = [];
  let cursor = null;

  do {
    const response = graphql(query, { ...variables, cursor });
    const connection = select(response);
    if (!connection) {
      fail("GitHub returned no pull request for the resolved repository and number");
    }
    nodes.push(...connection.nodes);
    cursor = connection.pageInfo.hasNextPage ? connection.pageInfo.endCursor : null;
  } while (cursor);

  return nodes;
}

const { prRef, repository: repositoryArgument } = parseArguments(
  process.argv.slice(2)
);

const viewArgs = ["pr", "view"];
if (prRef) {
  viewArgs.push(prRef);
}
if (repositoryArgument) {
  viewArgs.push("--repo", repositoryArgument);
}
viewArgs.push(
  "--json",
  [
    "baseRefName",
    "baseRefOid",
    "headRefName",
    "headRefOid",
    "isDraft",
    "number",
    "reviewDecision",
    "state",
    "title",
    "updatedAt",
    "url",
  ].join(",")
);

const pullRequest = JSON.parse(runGh(viewArgs));
const urlMatch = pullRequest.url.match(
  /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/\d+\/?$/
);

if (!urlMatch) {
  fail(`Unable to resolve OWNER/REPO from PR URL: ${pullRequest.url}`);
}

const repository = repositoryArgument ?? `${urlMatch[1]}/${urlMatch[2]}`;
const [owner, name] = repository.split("/");
const commonVariables = { owner, name, number: pullRequest.number };

const reviewThreadsQuery = `
  query($owner: String!, $name: String!, $number: Int!, $cursor: String) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        reviewThreads(first: 100, after: $cursor) {
          nodes {
            id
            isResolved
            isOutdated
            path
            line
            originalLine
            startLine
            originalStartLine
            diffSide
            startDiffSide
            subjectType
            resolvedBy { login }
            comments(first: 100) {
              nodes {
                id
                fullDatabaseId
                url
                body
                state
                createdAt
                updatedAt
                path
                line
                originalLine
                startLine
                originalStartLine
                outdated
                author { login }
                commit { oid }
                originalCommit { oid }
              }
              pageInfo { hasNextPage endCursor }
            }
          }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
`;

const reviewThreads = await fetchConnection({
  query: reviewThreadsQuery,
  variables: commonVariables,
  select: (response) =>
    response.data.repository?.pullRequest?.reviewThreads ?? null,
});

const threadCommentsQuery = `
  query($threadId: ID!, $cursor: String) {
    node(id: $threadId) {
      ... on PullRequestReviewThread {
        comments(first: 100, after: $cursor) {
          nodes {
            id
            fullDatabaseId
            url
            body
            state
            createdAt
            updatedAt
            path
            line
            originalLine
            startLine
            originalStartLine
            outdated
            author { login }
            commit { oid }
            originalCommit { oid }
          }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
`;

for (const thread of reviewThreads) {
  if (!thread.comments.pageInfo.hasNextPage) {
    delete thread.comments.pageInfo;
    continue;
  }

  const firstPage = thread.comments.nodes;
  const remainingComments = await fetchConnection({
    query: threadCommentsQuery,
    variables: { threadId: thread.id },
    select: (response) => response.data.node?.comments ?? null,
  });

  thread.comments.nodes = [...firstPage, ...remainingComments.slice(100)];
  delete thread.comments.pageInfo;
}

const reviewsQuery = `
  query($owner: String!, $name: String!, $number: Int!, $cursor: String) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        reviews(first: 100, after: $cursor) {
          nodes {
            id
            url
            state
            body
            submittedAt
            updatedAt
            author { login }
            commit { oid }
          }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
`;

const reviews = await fetchConnection({
  query: reviewsQuery,
  variables: commonVariables,
  select: (response) => response.data.repository?.pullRequest?.reviews ?? null,
});

const commentsQuery = `
  query($owner: String!, $name: String!, $number: Int!, $cursor: String) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        comments(first: 100, after: $cursor) {
          nodes {
            id
            fullDatabaseId
            url
            body
            createdAt
            updatedAt
            author { login }
          }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
`;

const comments = await fetchConnection({
  query: commentsQuery,
  variables: commonVariables,
  select: (response) => response.data.repository?.pullRequest?.comments ?? null,
});

process.stdout.write(
  `${JSON.stringify(
    {
      repository,
      pullRequest,
      reviewThreads,
      reviews,
      comments,
      fetchedAt: new Date().toISOString(),
    },
    null,
    2
  )}\n`
);
