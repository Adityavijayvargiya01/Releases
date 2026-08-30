# Releases

GitHub changelogs, beautifully readable.

Fast, cached changelog viewer for any GitHub repository with search, timeline, and bookmarks.

## Features
- **Timeline** — releases as a vertical feed with expandable notes, badges, and GitHub links
- **Search + URL** — `owner/repo` or `github.com` link, plus keyword search with autocomplete
- **Bookmarks** — save repos, reorder by holding and dragging, stored in `localStorage`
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

## Routes
- `GET /api/releases?repo=owner/repo&page=&per_page=` → `{ repo, releases, hasMore }`
- `GET /api/search?q=` → `{ results }`

## Project Structure
```
app/            # layout, page, api, fonts, icons
components/     # releases-view, repo-form, saved-repos, release-card
lib/            # github client, url parser, stores, formatters
```

## Design
Mint `#C8DFDB` background, cream `#F2EFE7` cards, deep blue `#3368A0` primary, steel `#66A3BF` accents. Fonts: 205TF Exposure (hero), Plus Jakarta Sans (repo names), Inter, Geist Mono.

## Deploy
Set `GITHUB_TOKEN` in your host's env dashboard and deploy as a standard Next.js app.
