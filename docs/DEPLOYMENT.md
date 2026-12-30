# Deployment

Soundcheck is a static build on **Cloudflare Pages**, deployed by GitHub
Actions. There are two sites:

| | URL | Deployed by |
| --- | --- | --- |
| **dev** | `https://dev.soundcheck-live.pages.dev` | every pull request, and every merge |
| **production** | `https://soundcheck-live.pages.dev` | every merge to `main` |

Dev is a *preview* deployment pinned to the branch alias `dev`. `dev` is not the
project's production branch, so nothing on the pull-request path can reach the
live site.

## How the pipeline is put together

Three workflows deploy, each defining one thing, layered so no work happens twice.

```
pull request ──▶ dev.yml ──▶ ci.yml (install, typecheck, unit, build, e2e
                    │                and, beside it, the database from nothing)
                    ├──────▶ known vulnerabilities in dependencies
                    └──────▶ migrate dev, then deploy to dev  ← that build

push to main ──▶ prod.yml ──▶ dev.yml ──▶ ci.yml   (one build)
                     └──────▶ migrate dev, then deploy to dev
                     └──────▶ migrate live, then deploy ← the same build

every Monday ──▶ backup.yml (save, encrypt, restore, compare)
twice a day ───▶ keep-online.yml (reads a little, so nothing is paused)
```

- **[`ci.yml`](../.github/workflows/ci.yml)** — `workflow_call` only. Nothing
  triggers it directly, so it can never run alongside a deploy that already
  contains it. It installs once, builds once, and uploads `dist` as the
  artifact both deploys use.
- **[`dev.yml`](../.github/workflows/dev.yml)** — the dev deployment, defined
  once, entered either by a pull request or by `prod.yml` on merge.
- **[`prod.yml`](../.github/workflows/prod.yml)** — calls `dev.yml`, then
  ships the same artifact to production.
- **[`backup.yml`](../.github/workflows/backup.yml)** and
  **[`keep-online.yml`](../.github/workflows/keep-online.yml)** — separate from all
  that; see [DATABASE.md](DATABASE.md#backups).

What this buys:

- **One build per commit.** The deploy jobs never install or run vite — they
  apply migrations and download the artifact CI tested. Production serves the exact
  bytes the e2e suite ran against.
- **One workflow per event.** A pull request runs `dev.yml` and nothing else; a
  merge runs `prod.yml` and nothing else.
- **One run per branch state.** Pushing three commits to a pull request in
  quick succession cancels the superseded runs (`concurrency`), so only the
  last one is built.
- **Serialised deploys.** Dev deploys queue rather than cancel, so one pull
  request can't fail another's run. Production is grouped and never cancelled
  mid-flight.
- **No e2e rebuild.** Under CI, Playwright's web server is `vite preview`
  alone; the build step already produced `dist`.
- **Cached browser.** Chromium is restored from cache keyed on
  `package-lock.json`; only the system libraries are reinstalled.
- **A dev site that stays one deployment.** Every dev deploy prunes the ones it
  superseded, so the project doesn't accumulate a deployment per commit.

## Link previews

`dist/_worker.js` is a script that Cloudflare runs before it sends a page, to put
in what chat apps show under the link (see [`worker/`](../worker/)). It is part of
the build, so it needs no deployment of its own.
It runs for every page, since a band can be at any address. Numbers are looked up as an
event, a setlist and a song at the same time, since only the database knows which it is.
[`public/_routes.json`](../public/_routes.json) lists the files that it leaves alone,
and which are served without limits. The free plan of Cloudflare has 100,000 runs a day.
A phone that has the app does not use any: it opens pages from its own copy.

The same script answers `/api/`, for adding songs. That needs three keys, which are
secrets of the Pages project: see [ADDING.md](ADDING.md#setting-it-up-on-the-live-site).

The free plan runs it 100,000 times a day, and a phone needs it only until it has
its own copy of the app. If that ever runs out, **Settings → Runtime → Fail
open / closed** on the Pages project should say *Fail open*: the app then keeps
opening, and only the previews and adding songs are gone.

To see a preview before merging, send yourself a link to the dev site. Chat apps
remember what they saw for a link, so add something like `?2` to look again.

## One-time setup

### 1. Create the Pages project — done

The project `soundcheck-live` exists, created through the Cloudflare API. It is
a Direct Upload project, which is what `wrangler pages deploy` expects. Doing
this as a step in the deploy workflows would fail on every run after the first.

To recreate it from scratch:

```bash
npm i -g wrangler
wrangler login
wrangler pages project create soundcheck-live --production-branch main
```

**On the name.** A `pages.dev` subdomain is global, and `soundcheck.pages.dev`
belongs to someone else — a project named `soundcheck` gets a suffixed
subdomain like `soundcheck-eo3.pages.dev` instead, which no longer matches its
own name. `soundcheck-live` owns `soundcheck-live.pages.dev` outright, so every
URL in the workflows derives from `CF_PAGES_PROJECT` and there is nothing to
keep in sync. Cloudflare only reveals whether a subdomain is free by creating
the project and handing you the result, so a rename means: create the new
project, confirm `.result.subdomain` matches, repoint `CF_PAGES_PROJECT` in
`dev.yml` and `prod.yml`, delete the old one.

### 2. Create the API token

Cloudflare dashboard → **My Profile → API Tokens → Create Token → Custom
token**:

- Permissions: **Account → Cloudflare Pages → Edit**
- Account resources: **Include → your account**

The same token is used for deploying and for pruning old dev deployments.

### 3. Add the GitHub secrets

Repository → **Settings → Secrets and variables → Actions → New repository
secret**:

| Secret | Where to find it |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | the token from step 2 |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare dashboard sidebar, or `wrangler whoami` |
| `SUPABASE_DEV_DB_PASSWORD`, `SUPABASE_PROD_DB_PASSWORD`, `BACKUP_PASSWORD` | [DATABASE.md](DATABASE.md#passwords) |

Repository secrets, not environment secrets — `dev.yml` needs them on the pull
request path, which has no environment.

### 4. Optional: guard production

`prod.yml` deploys through a GitHub environment named `production`, created
automatically on first run. To require a human before anything goes live:
**Settings → Environments → production → Required reviewers**. The dev deploy
still runs; only the production job waits.

### 5. Guard main

**Settings → Rules → Rulesets → New branch ruleset**, set to *Active*, targeting
the default branch, with:

- **Require a pull request before merging**, 0 approvals
- **Require status checks to pass**: `CI / Test & build`, `CI / Database` and
  `Dependencies`, with **Require branches to be up to date before merging**, so
  that what was tested is exactly what lands on `main`
- **Require code scanning results**: CodeQL, security alerts *High or higher*.
  Needs **Settings → Advanced Security → CodeQL analysis → Default** first.

Renaming one of those jobs in a workflow means renaming it here too, or every
pull request waits for a check that never comes.

## When "Dependencies" fails

A package the app uses, or one that a package uses, has a published
vulnerability. It may have nothing to do with the pull request it stops.

```bash
npm audit          # what, and how bad
npm audit fix      # updates what can be updated safely
```

Run the tests and commit `package-lock.json`. If there is no fix yet, either wait
for one or raise `--audit-level` in
[`dev.yml`](../.github/workflows/dev.yml) for the time being. That is also the
place to make it stricter: `moderate` or `low`.

## Custom domain

Cloudflare dashboard → Pages → the project → **Custom domains**. Nothing in the
workflows changes; `--branch=main` remains what publishes to production.

## Manual deploy

**Actions → Deploy to production → Run workflow**. It re-runs CI, dev, and
production from `main` — the same path a merge takes, so a manual deploy can't
ship something a merge wouldn't.

## Forked pull requests

Secrets are not exposed to forks, so the deploy job is skipped there. CI still
runs in full; the fork just doesn't get a dev URL.
