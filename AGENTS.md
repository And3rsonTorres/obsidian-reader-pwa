<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## GitHub Anti-Abuse & Pacing Rules

Before performing git pushes or GitHub write actions (creating repos, PRs, releases, tags, or API calls):
1. Do NOT create multiple repositories in parallel or back-to-back; wait 2–5 minutes between creations and only make a repo public once real code is ready (no README-only stubs).
2. Do NOT batch-push across multiple repositories in a loop; space pushes to separate repos by at least 1–2 minutes.
3. Bundle closely related changes into one PR/release instead of rapid-fire branch → PR → merge → release → delete loops; wait for CI to finish between merges.
4. Always run lint, typecheck, tests, and build locally before pushing. Never force-push revert `main` on a public repo—use `git revert <sha>` instead.
5. Check `git diff --cached --stat` and staged file sizes first. Stop and ask before committing any single code/data file >1 MB, media asset >5 MB, or >10,000 generated/scraped lines.
6. Never commit secrets (`.env`, API keys, DB credentials, `ghp_`/`gho_`/`github_pat_` tokens).
7. Any script calling the GitHub API must set a clear `User-Agent`, respect `X-RateLimit-Remaining` and `Retry-After`, and stop immediately (no tight retry loops) on HTTP 401/403/429.
