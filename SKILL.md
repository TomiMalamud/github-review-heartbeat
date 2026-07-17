---
name: github-review-heartbeat
description: Set up and run bounded Codex heartbeats that monitor GitHub pull request feedback, verify each concern against the current code, and report or remediate clear concerns safely. Use whenever the user asks to monitor, watch, keep checking, babysit, or repeatedly address PR reviews or reviewer comments. Default to read-only monitoring; fix, commit, and push only when the user explicitly authorizes those writes. When timing is omitted, check immediately and then every 5 minutes for 30 minutes.
compatibility: Requires Codex heartbeat automation management and an authenticated GitHub CLI (`gh`). Fix-and-push mode also requires a local worktree for the PR branch. No other skill is required.
---

# GitHub Review Heartbeat

Create a short-lived Codex heartbeat for one pull request, then use every wakeup as a bounded and idempotent review cycle. The heartbeat owns scheduling; this skill owns review judgment, local safety, validation, and optional remediation.

This skill is self-contained. Read [references/github-review-context.md](references/github-review-context.md) before the first cycle and use the bundled `scripts/fetch-review-context.mjs` helper for thread-aware GitHub state.

## Default Contract

When the user does not override timing:

- Inspect the PR once immediately.
- Create six scheduled checks at 5-minute intervals, covering minutes 5 through 30.
- Do not overlap cycles. If the previous cycle is still active, let it finish and skip duplicate work.
- Do not begin a new fix after the 30-minute window. Validation already in progress may finish normally.
- On the final wakeup, perform one last live recheck and stop or delete the heartbeat.

Interpret explicit cadence or duration as an override. Convert the requested window into a finite heartbeat count; never create an unbounded monitor.

## Authorization Contract

Default to `READ_ONLY`. Requests such as "monitor reviews", "watch this PR", or "tell me if reviewers find anything" authorize inspection and reporting, not local or GitHub writes.

Use `FIX_AND_PUSH` only when the user explicitly asks to fix or address valid feedback and authorizes committing and pushing. If the user authorizes fixes but forbids either commits or pushes, keep the work local and report the resulting state.

Even in `FIX_AND_PUSH`, authorization stays narrow. It does not include force-pushes, merges, rebases, GitHub replies, thread resolution, review submissions, or PR metadata changes.

## Setup Workflow

1. Establish scope.
   - Resolve the working directory, repository, current branch, and pull request.
   - Prefer an explicitly provided PR URL or number. Otherwise resolve the PR for the current branch.
   - Confirm that the PR is open and that its head branch matches the intended local worktree before entering `FIX_AND_PUSH`.
   - Read the repository's `AGENTS.md` and relevant validation or testing standards before editing.

2. Confirm capabilities.
   - Use Codex's native automation management tool to create, view, update, and delete the heartbeat.
   - Attach the heartbeat to the current task rather than creating a standalone cron job.
   - If native heartbeat automation is unavailable, report that activation is blocked. Do not emulate it with shell loops, cron, background processes, or manual automation-file edits.
   - Confirm `gh auth status` succeeds before inspecting private or authenticated GitHub state.

3. Prevent duplicates.
   - Inspect existing automations for a heartbeat matching the repository and PR.
   - Update a matching heartbeat rather than creating a second active monitor.
   - Never edit persisted automation configuration files directly.

4. Run the immediate review cycle.
   - Capture the live PR head SHA and pre-existing worktree status.
   - Fetch complete review context using the bundled helper.
   - Apply the cycle workflow below in the authorized mode.
   - In `FIX_AND_PUSH`, finish any safe, already-present actionable feedback before scheduling subsequent checks.

5. Create the heartbeat.
   - Read [references/heartbeat-prompt.md](references/heartbeat-prompt.md) and render its prompt with the repository, PR, worktree, branch, mode, skill location, and post-immediate-cycle head SHA.
   - Keep schedule and workspace configuration in automation tool fields, not in the prompt.
   - For the default timing, create a finite heartbeat with six 5-minute checks.
   - Give it a concise PR-specific name such as `Monitor PR #123 reviews`.
   - Tell the user the PR, cadence, duration, mode, initial result, and planned stop time without exposing raw scheduling syntax.

## One Review Cycle

### 1. Snapshot live state

- Confirm the PR is still open and capture its current head SHA.
- In `FIX_AND_PUSH`, confirm the local branch and upstream still map to that PR.
- Capture `git status --short` and the current diff before editing.
- Preserve every pre-existing change. If feedback touches a file with ambiguous user-owned edits, do not edit or push that file.
- Leave unrelated dirty files untouched and continue only when the review fix can be isolated safely.

### 2. Fetch complete review context

- Run the bundled helper from the installed skill directory:

  ```bash
  node scripts/fetch-review-context.mjs <PR_NUMBER_OR_URL> --repo <OWNER/REPO>
  ```

- Re-fetch on every cycle. The helper returns current PR metadata, paginated review threads, review submissions, and top-level PR comments.
- Use thread IDs plus the current head SHA as deduplication keys; do not rely only on a previous prose summary.
- Ignore resolved and outdated threads unless a current unresolved comment explicitly revives the concern.

### 3. Decide whether each concern is real

Treat feedback as actionable only when all applicable checks hold:

1. **Current:** It applies to the current head and code path, not an outdated diff.
2. **Substantiated:** Code flow, a repository contract, an invariant, a test, or authoritative API behavior supports it.
3. **Unaddressed:** The current code has not already fixed it elsewhere.
4. **Correct:** The requested direction will not create a regression, weaken authorization or isolation, or violate architecture.
5. **Scoped:** The fix is bounded enough for the remaining window and can be validated proportionally.

Classify each new live concern as:

- `actionable`: make the fix only when writes are authorized.
- `already-addressed`: make no change and cite current code or tests.
- `outdated-or-duplicate`: make no change and identify the superseding state.
- `preference-only`: make no change unless the user explicitly included discretionary cleanup.
- `ambiguous-or-risky`: do not guess; report the missing decision or evidence.

A reviewer comment is evidence to investigate, not automatic authority to change behavior.

### 4. Implement only explicitly authorized, clear fixes

- In `READ_ONLY`, make no local or GitHub writes.
- In `FIX_AND_PUSH`, keep each edit traceable to one concern or a tightly related cluster.
- Follow the repository's architecture, planning, and testing instructions.
- If an exec plan is required, create or update it and continue only when requirements are clear.
- Do not reply, resolve threads, submit reviews, merge, enable auto-merge, or change PR metadata unless separately authorized.

### 5. Validate locally

- Run the smallest relevant checks required by the repository for the changed behavior.
- Start with focused tests or reproduction evidence, then run required formatting, type, architecture, or documentation checks in repository-prescribed order.
- Treat formatter output as user-owned work. Never revert it; if it broadens the diff, report that expansion and do not stage unrelated files.
- Do not commit or push when required validation fails. Preserve the work and report the exact failure.

### 6. Guard against remote races

- Re-fetch the live PR head after validation and before committing.
- If the remote head differs from the inspected SHA, do not merge, rebase, force-push, or push stale work. Re-evaluate against the new head in a later cycle.
- Verify that the staged diff contains only changes owned by the current cycle.

### 7. Commit and push

Only when `FIX_AND_PUSH` explicitly includes both operations:

- Stage only files or hunks owned by the review fix.
- Use a concise commit message tied to the corrected behavior.
- Push the current branch normally. Never force-push.
- If the push is rejected or the remote moved, stop and re-evaluate rather than rewriting history.
- Record addressed thread IDs, inspected head SHA, validation, commit SHA, and pushed head SHA in the task so retries remain idempotent.

### 8. Recheck after a push

- Re-fetch live thread state after a successful push.
- Confirm whether each targeted concern is addressed by the current code.
- Leave GitHub replies and thread resolution untouched unless separately authorized.

## Stop Conditions

Stop changes for the current cycle and report the blocker when:

- GitHub authentication is unavailable.
- The PR is closed, merged, or no longer maps to the local branch.
- A relevant file has ambiguous pre-existing changes.
- The local and remote heads diverge during the cycle.
- Required validation fails.
- Feedback conflicts with another reviewer or product invariant.
- A required plan exposes unresolved product ambiguity or the work exceeds the bounded window.
- A safe commit cannot exclude unrelated changes.

At the end of the window, always perform a final live recheck. Delete the heartbeat with native automation management; if deletion fails, pause it with the same tool and report its remaining state.

## Cycle Report

Keep each update compact:

```markdown
**PR review heartbeat**
- Head inspected: `<sha>`
- New live concerns: `<count>`
- Classification: `<thread id>: actionable | already-addressed | outdated-or-duplicate | preference-only | ambiguous-or-risky`
- Changes: `<commit sha and summary>` or `none`
- Validation: `<commands and outcomes>`
- Push: `<new head sha>` or `not attempted: <reason>`
- Monitor: `<remaining window or completed and stopped>`
```
