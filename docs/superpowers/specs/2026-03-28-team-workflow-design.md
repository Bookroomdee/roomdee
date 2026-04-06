# Team Workflow Design

**Date:** 2026-03-28
**Status:** Approved
**Team:** 3 fullstack developers + 1 developer lead

---

## 1. Overview

A lightweight Agile workflow for a 3-person fullstack team building a hotel booking platform. Designed to solve three core problems: visibility into who is doing what, preventing merge conflicts, and maintaining consistent code quality — all within GitHub at zero extra cost.

---

## 2. Repository & Branch Rules

Branch structure follows the existing `docs/good-practices.md` conventions:

```
main                        # protected, always deployable
feat/sub-project-2          # sub-project branch (from main)
feat/host-property-form     # feature branch (from sub-project branch)
fix/checkout-lock-ttl       # bug fix branch
```

**GitHub branch protection rules on `main`:**

- Require at least 1 PR approval (any teammate)
- Require branch to be up-to-date before merge
- No direct commits to `main`
- Build check must pass before merge

---

## 3. GitHub Projects Board

**Tool:** GitHub Projects (free, native GitHub integration)

**Columns:**

```
Backlog → This Week → In Progress → In Review → Done
```

| Column      | Meaning                                  |
| ----------- | ---------------------------------------- |
| Backlog     | All known tasks, prioritized by the lead |
| This Week   | Pulled into the sprint every Monday      |
| In Progress | Dev has an active branch open            |
| In Review   | PR is open, awaiting approval            |
| Done        | Merged to sub-project or main branch     |

**Rules:**

- Each card = 1 GitHub Issue
- Each issue is assigned to exactly 1 developer
- Each issue links to exactly 1 branch
- Closing a PR automatically closes its linked issue

---

## 4. Weekly Rhythm (Lightweight Agile)

| Day          | Activity                                                         | Duration     |
| ------------ | ---------------------------------------------------------------- | ------------ |
| Sunday 20.00 | Sprint kickoff — lead assigns issues, moves cards to "This Week" | 30 min       |
| Monday–Thu   | Async standup in group chat — Done / Doing / Blocked             | 3 lines each |
| Friday       | Sprint retro — what slowed us down? blockers for next week?      | 15 min       |

**Sprint length:** 1 week

**Standup format (async, in group chat):**

```
Done: finished property search filter UI
Doing: wiring search results to map component
Blocked: nothing
```

---

## 5. Pull Request Process

**PR etiquette:**

- Open a PR (even as draft) as soon as a branch has meaningful work
- Tag a teammate for review — do not self-merge
- Any 1 teammate approval is sufficient to merge
- Lead merges sub-project branches into `main` at the end of each sprint

**PR checklist (add as PR template):**

- [ ] Build passes (`next build`)
- [ ] No `console.log` left in code
- [ ] Follows conventions in `docs/good-practices.md`
- [ ] Linked issue updated on the GitHub Projects board

---

## 6. CI/CD

**Tool:** GitHub Actions

**Current setup — build check on every PR:**

```yaml
name: CI

on:
  pull_request:
    branches: ["main", "feat/*"]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: "npm"
      - run: npm ci
      - run: npm run build
```

- PRs cannot be merged if the build fails
- No test suite required at this stage

**Future — expand CI as tests are added:**

- Add `npm test` step once Jest tests exist
- Add Playwright E2E step for critical booking/payment flows

---

## 7. Code Quality

| Practice            | How                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------- |
| PR review           | 1 teammate approval enforced by GitHub branch protection                              |
| Conventions         | `docs/good-practices.md` — linked in every PR description                             |
| PR template         | Checklist in Section 5 above                                                          |
| Conflict prevention | Each dev owns their feature branch; communicate blocked/shared files in async standup |
| Tests               | Add incrementally as features stabilize — start with booking and payment flows        |

---

## 8. Decision Log

| Decision                         | Reason                                                             |
| -------------------------------- | ------------------------------------------------------------------ |
| GitHub Projects over Linear/Jira | Free, native GitHub integration, no context switching              |
| 1-week sprints                   | Fast iteration for startup MVP phase                               |
| Async standups                   | 3 devs across same team — no need for daily meetings               |
| Any teammate can approve PRs     | Small team, trust is high, avoids lead becoming a bottleneck       |
| Skip test suite for now          | Zero tests exist — CI overhead without payoff; add incrementally   |
| `next build` CI check            | Catches broken builds before merge with zero test-writing required |
