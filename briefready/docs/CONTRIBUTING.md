# How we work together

Four people, one repo. These rules exist so that we do not overwrite each other's work.

## 1. Who owns what

| Branch | Owner | Works only in |
|---|---|---|
| `ai-verifier` | Sneha | `ai/` |
| `fastapi-db` | Kajol | `backend/` |
| `frontend-audit` | Palak | `frontend/` → `components/input`, `components/workspace`, `utils/highlight.js`, `api/`, `hooks/`, `pages/HomePage`, `pages/WorkspacePage` |
| `editor-export` | Nikita | `frontend/` → `components/brief`, `components/questions`, `components/export`, `utils/exportBrief.js`, `utils/shareLinks.js`, `pages/HistoryPage` |

**Need a change in someone else's folder?** Do not edit it. Message the owner or open a GitHub Issue
and tag them.

## 2. Daily workflow

```bash
# Start of the day: bring in everyone else's merged work
git checkout <your-branch>
git pull origin <your-branch>
git merge main                     # fix any conflicts now, while they are small

# ...do your work...

# Save and share
git add <files you changed>        # avoid a blind "git add ." so .env never slips in
git commit -m "feat(verifier): reject quotes not found in source"
git push origin <your-branch>
```

## 3. Pull requests

1. **Never push directly to `main`.**
2. Open a Pull Request from your branch into `main` when a feature works.
3. Fill in: what changed, how to test it, a screenshot for UI work.
4. Get **one review** from a teammate, then merge.
5. After a merge, everyone runs `git merge main` into their own branch.

## 4. Commit message format

`type(scope): short description`

| Type | Use for |
|---|---|
| `feat` | a new feature |
| `fix` | a bug fix |
| `docs` | documentation only |
| `test` | adding or changing tests |
| `refactor` | restructuring without changing behaviour |
| `chore` | setup, config, dependencies |

Examples: `feat(workspace): highlight quote on item click`, `fix(api): return 422 for empty input`.

## 5. Secrets and safety

- **Never commit `.env` files, API keys or database passwords.** `.gitignore` blocks them, but double-check `git status` before every commit.
- If a key is ever pushed by accident, tell the team **immediately** and rotate that key. Deleting the commit is not enough.
- Only `.env.example` files (with empty values) are committed.

## 6. Working in parallel before the backend exists

- Palak and Nikita build against `frontend/src/mocks/analyzeResponse.json` (same shape as the real API response).
- Kajol can mock `ai.pipeline.analyze_request` until Sneha's branch is merged.
- **If the response shape needs to change, update `docs/API_CONTRACT.md` first.** Sneha, Kajol and Palak must all approve that PR.

## 7. Code style

- Comment the *why*, not just the *what*. A judge or teammate should be able to follow each file.
- Python: type hints on public functions, Pydantic models at module boundaries.
- React: functional components, one component per file, props documented in a short comment on top.
- Keep functions small. If a file passes about 300 lines, split it.

## 8. Round 2 deadline checklist

The round closes **Tuesday 8 Dec, 10:00 AM IST**. Late submissions are not evaluated.

- [ ] Live frontend link opens in an **incognito window** without sign-in
- [ ] Backend deployed and `/health` responds
- [ ] GitHub repo is public and the README is current
- [ ] Tested on all 15 messages in `docs/sample_messages/`
- [ ] Updated project PDF
- [ ] List of completed features, tech details, changes from the Round 1 plan, three Round 3 improvements