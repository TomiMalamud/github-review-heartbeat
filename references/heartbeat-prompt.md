# Heartbeat Prompt Template

Render this into the automation prompt. Replace every bracketed value with live context. Default to `READ_ONLY`; use `FIX_AND_PUSH` only after explicit authorization to edit, commit, and push.

Keep scheduling and workspace configuration in the automation tool fields instead of adding them to this prompt.

```text
Continue the bounded GitHub PR review workflow for [OWNER/REPO]#[PR_NUMBER] ([PR_URL]) using the github-review-heartbeat skill installed at [ABSOLUTE_SKILL_DIRECTORY]. The relevant local worktree is [ABSOLUTE_WORKTREE] on branch [BRANCH].

Mode: [READ_ONLY or FIX_AND_PUSH]. Re-fetch the live PR head and thread-aware review state on every wakeup with the bundled scripts/fetch-review-context.mjs helper. Inspect unresolved, non-outdated review threads, new review submissions, and relevant top-level PR comments. Validate every new concern against the current code, repository contracts, and tests before acting. Classify it as actionable, already-addressed, outdated-or-duplicate, preference-only, or ambiguous-or-risky. A reviewer comment is evidence to investigate, not automatic authority to change behavior.

In READ_ONLY mode, make no local or GitHub writes. In FIX_AND_PUSH mode, preserve all pre-existing and unrelated worktree changes, do not edit a file with ambiguous user-owned changes, implement only clear actionable concerns, follow AGENTS.md, run the smallest required validation, confirm the remote head has not moved, commit only cycle-owned changes, and push normally. Never force-push, merge, rebase, reply to GitHub comments, resolve threads, submit reviews, or change PR metadata unless separately authorized.

Initial inspected head after the immediate pass: [INITIAL_HEAD_SHA]. Record inspected head SHAs, thread IDs, classifications, validation, commits, and pushed SHAs in the task so later wakeups remain idempotent. If there is no new actionable feedback, report that briefly. If blocked by authentication, conflicting worktree changes, a moved remote head, failed validation, product ambiguity, or scope too large for this bounded monitor, stop that concern and report the blocker.

On the final scheduled wakeup, perform one final live thread-aware recheck, report the final state, and stop or delete the heartbeat using native Codex automation management.
```
