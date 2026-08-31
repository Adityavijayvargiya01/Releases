# Releases

GitHub changelogs, beautifully readable.

Fast, cached changelog viewer for any GitHub repository with search, timeline, and bookmarks.

## Features
- **Timeline** — releases as a vertical feed with expandable notes, badges, and GitHub links
- **Search + URL** — `owner/repo` or `github.com` link, plus keyword search with autocomplete
- **Bookmarks** — save repos, reorder by holding and dragging, stored in `localStorage`
- **Latest changes** — sidebar (and mobile) feed of releases that landed since you last opened each bookmark
- **Unread cues** — badges on bookmarks, `New` on unseen notes, optional browser notifications, tab title count
- **Feeds** — copy a repo's GitHub Atom URL, or a combined `/feed.xml?repos=` feed of every bookmark
- **Caching** — ETag/304, stale-while-revalidate, in-flight dedup, per-bucket rate-limit pause

## Stack
Next.js 16 · TypeScript · Tailwind v4 · shadcn/ui · Phosphor Icons

## Getting Started
```bash
bun install
bun dev        # http://localhost:3000
bun run build && bun run start
```

## Env
```bash
# Optional — raises limits from 60/hr to 5,000/hr
GITHUB_TOKEN=
```

Create a fine-grained PAT with no scopes: https://github.com/settings/tokens

A token is strongly recommended if you bookmark more than a couple of repositories. Background unread checks and the combined Atom feed both call the GitHub API.

## Routes
- `GET /api/releases?repo=owner/repo&page=&per_page=` → `{ repo, releases, hasMore }`
- `GET /api/search?q=` → `{ results }`
- `GET /feed.xml?repos=owner/repo,owner/repo` → combined Atom feed of the latest releases

## Latest changes
Bookmarks live only in this browser. Unread state is local:

- The first successful check after bookmarking is treated as a baseline, so existing releases are not marked new.
- **Latest changes** lists unseen releases across bookmarks, newest first. Clicking one opens that repo.
- Opening a bookmarked repo marks its latest published release as seen and clears it from the feed.
- Enable the bell for an optional browser notification when a newer release appears while the tab is open or focused again.
- For updates when the app is closed, subscribe to the combined Atom feed or GitHub's own `releases.atom` in any feed reader.

## Project Structure
```
app/            # layout, page, api, fonts, icons
components/     # releases-view, latest-changes, saved-repos, release-card
lib/            # github client, url parser, stores, formatters
```

## Design
Mint `#C8DFDB` background, cream `#F2EFE7` cards, deep blue `#3368A0` primary, steel `#66A3BF` accents. Fonts: 205TF Exposure (hero), Plus Jakarta Sans (repo names), Inter, Geist Mono.

## Deploy
Set `GITHUB_TOKEN` in your host's env dashboard and deploy as a standard Next.js app.
