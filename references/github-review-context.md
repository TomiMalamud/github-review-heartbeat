# GitHub Review Context

Use the bundled helper to obtain a fresh, thread-aware snapshot on every review cycle. It depends only on Node.js and an authenticated GitHub CLI.

## Prerequisites

```bash
node --version
gh auth status
```

The GitHub token must be able to read the target repository. Write permissions are only needed when the user explicitly selected a remediation mode that includes pushing.

## Fetch a pull request snapshot

From the installed skill directory:

```bash
node scripts/fetch-review-context.mjs 123 --repo owner/repository
```

A full PR URL works without `--repo`:

```bash
node scripts/fetch-review-context.mjs https://github.com/owner/repository/pull/123
```

When run from a checkout with a PR for the current branch, both arguments may be omitted:

```bash
node scripts/fetch-review-context.mjs
```

The helper emits one JSON document with:

- `repository`: resolved `owner/repository` name.
- `pullRequest`: current state, branches, head/base SHAs, title, review decision, and URL.
- `reviewThreads`: all review threads, their resolution/outdated state, locations, and all comments.
- `reviews`: all review submissions, including state, author, body, commit, and timestamps.
- `comments`: all top-level pull request comments.
- `fetchedAt`: snapshot timestamp.

All GraphQL connections are paginated. Keep the raw thread ID and current `headRefOid` in cycle records so repeated wakeups can distinguish already-inspected feedback from new feedback.

## Interpretation

- Treat `isResolved: true` as historical unless a new unresolved thread revives the issue.
- Treat `isOutdated: true` as non-actionable until current code independently confirms the same problem.
- A `CHANGES_REQUESTED` review can contain a top-level body without an inline thread; inspect both `reviews` and `reviewThreads`.
- Top-level `comments` may contain requirements or follow-up context even when no formal review was submitted.
- Re-fetch after any push because thread status and the PR head may change.

## Failure handling

- Authentication failure: stop and ask the user to authenticate `gh`.
- Missing PR or repository: verify the URL, number, and `--repo` value.
- GraphQL or pagination failure: do not fall back to a stale previous snapshot. Report the failure and retry on a later cycle.
- Remote head movement: discard conclusions tied only to the old diff and re-evaluate on the new head.
