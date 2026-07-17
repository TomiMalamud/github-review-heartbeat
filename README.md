# GitHub Review Heartbeat

A self-contained Codex skill that watches GitHub pull request feedback for a bounded period, verifies whether each concern is real, and optionally fixes explicitly authorized concerns safely.

It checks the PR immediately, then runs finite heartbeat cycles. Each cycle re-fetches thread-aware review state, classifies new concerns against the current code, protects pre-existing worktree changes, and guards against remote-head races.

## Install

Install globally for Codex:

```bash
npx skills add TomiMalamud/github-review-heartbeat -g -a codex
```

Install only in the current project by omitting `-g`:

```bash
npx skills add TomiMalamud/github-review-heartbeat -a codex
```

Start a new Codex task after installation so the skill is discovered.

## Requirements

- Codex with native heartbeat automation management.
- Node.js 20 or newer.
- An authenticated [GitHub CLI](https://cli.github.com/) with access to the target repository.
- A local worktree for the PR branch when using fix-and-push mode.

No other skill or GitHub plugin is required. The bundled helper uses GitHub GraphQL through `gh` to retrieve paginated review threads, review submissions, and top-level PR comments.

## Usage

Read-only monitoring is the default:

> Monitor reviews on PR #123 every 5 minutes for 30 minutes. Report what is actionable, but do not edit or push.

Writes require explicit authorization:

> Monitor PR #123 for 30 minutes. Fix legitimate review concerns, run the repository checks, commit, and push the fixes.

When timing is omitted, the skill performs one immediate inspection followed by six checks at 5-minute intervals. The final cycle rechecks live state and removes or pauses the heartbeat.

## Safety model

- Reviewer comments are evidence to investigate, not commands to apply blindly.
- Generic monitoring requests remain read-only.
- Fix-and-push mode requires explicit authorization.
- Pre-existing worktree changes are preserved.
- Validation follows the target repository's instructions.
- The PR head is rechecked before committing or pushing.
- Force-pushes, merges, rebases, replies, and thread resolution are never implied.
- Every monitor is finite and cleans itself up.

## Repository contents

- `SKILL.md`: workflow and authorization contract.
- `scripts/fetch-review-context.mjs`: self-contained, paginated GitHub review snapshot helper.
- `references/heartbeat-prompt.md`: prompt rendered into each heartbeat.
- `references/github-review-context.md`: helper usage and interpretation guidance.
- `evals/evals.json`: behavioral evaluation cases.

## License

MIT © Tomás Malamud
