# Releases — GitHub changelogs, beautifully readable

> A clean, fast changelog viewer for any GitHub repository. Many open-source projects skip a dedicated changelog page and publish release notes on GitHub Releases instead — **Releases** turns them into a readable timeline.

Built with **Next.js 16 · TypeScript · Tailwind v4 · shadcn/ui** using the fixed mint/cream/blue palette `#C8DFDB` / `#F2EFE7` / `#3368A0` / `#66A3BF` and variable fonts **Inter**, **Plus Jakarta Sans**, **Geist Mono**, and **205TF Exposure**.

---

## ✨ Features

### 1. Changelog Timeline
- Fetches `GET /repos/{owner}/{repo}/releases` and renders a vertical timeline of releases.
- Each card shows: version title, **date** (relative + exact), **assets count** (with download icon), **author** (avatar + login), badges (`Latest`, `Pre-release`, `Draft`), and a GitHub link (`GithubLogo`).
- Staggered `rise-in` entrance (transitions.dev expo curve) with `prefers-reduced-motion` respect.
- Fix: connector line is continuous dot-to-dot (`before:bottom-[-56px]`), no gaps between cards.

### 2. Smart Repository Input
- Accepts **full URLs** (`https://github.com/vercel/next.js`, `.git` suffix, extra path segments) or **shorthand** (`vercel/next.js`).
- Strict validation: GitHub username (max 39, alphanumeric + single hyphens) and repo name (alphanumerics + `.` `-` `_`).
- Example chips: `vercel/next.js`, `anomalyco/opencode`, `imputnet/helium`, `anthropics/claude-code`.

### 3. Instant Repository Search
- Single combobox — typing keywords (≥2 chars, 300 ms debounce) hits `GET /search/repositories` via `GET /api/search?q=...`.
- Debounced, abortable, and client-cached (2 min TTL, 30 entries) so repeat queries never leave the browser.
- Dropdown: avatar, `owner/repo` (Plus Jakarta Sans), truncated description, star count. Full WAI-ARIA combobox (`combobox`/`listbox`/`option`, `aria-activedescendant`), keyboard navigation (`↑` `↓` `Enter` `Esc`), and `relative z-20` stacking fix so the dropdown paints above the timeline.

### 4. Repository Header
- Larger title: `font-jakarta text-lg font-bold`, avatar `size-12` with ring.
- **Description clamped to 2 lines** (`line-clamp-2`) with real overflow detection (`ResizeObserver` + `scrollHeight` check). Only genuinely truncated descriptions become tappable to expand/collapse.
- **Stars pill** — `★ 142K` (compact number) in a muted pill next to the Bookmark button.

### 5. Release Notes Rendering
- GitHub Flavored Markdown via `react-markdown` + `remark-gfm` (tables, task lists, code fences, details).
- Expand/collapse for long notes: collapsed `max-h: 264px` with `from-card` gradient fade, `Read full notes` / `Show less` toggle with rotating caret. Markdown prose styles cover headings, lists, code, tables, blockquotes, and handles light/dark via tokens.

### 6. Bookmarks — Sidebar + Drag Reordering
- **Sidebar rail** (`w-72`, sticky `top-10`, app-shell layout: fixed rail on the left, content centered in `max-w-3xl`) on `lg+`. Label `Bookmarks` (small uppercase).
- **Strip** — single-line horizontally scrollable pills on small screens, below the search bar.
- Persistence: `localStorage` key `github-releases:saved-repos` (max 24, deduplicated, case-insensitive via `repoCompareKey`), synced across tabs via `useSyncExternalStore` external store.
- **Reordering**: hold the bookmark tab itself (`cursor-grab`/`active:cursor-grabbing` on the whole row), drag to another position. A thin `bg-primary` insertion line appears before/after the target (horizontal in sidebar, vertical in strip), calculated from pointer `clientY` halves. Drop reorders via `splice`, persisted, and animated with the **View Transitions API** (`viewTransitionName: bookmark-{slug}`) when supported, falling back to instant reorder. `Illegal invocation` guard: calls `document.startViewTransition` bound correctly.
- Clicking a bookmark loads that repo (uses client session cache — see below); `×` removes it; `Bookmark`/`Bookmarked` pill toggles with sonner toast.

### 7. Bookmarks UI States
- Active repo highlighted (`bg-primary text-primary-foreground` in sidebar, bordered card in strip).
- Remove button: visible on hover/focus (desktop) / always visible (muted) on touch.

### 8. Toast Feedback
- `sonner` `Toaster` mounted `bottom-left` in `app/layout.tsx`, pinned to light theme and styled in deep blue (`--normal-bg: var(--primary)`, cream text) plus Plus Jakarta Sans `text-[15px] font-medium`.
- `Added to bookmarks` / `Removed from bookmarks` on every toggle.

### 9. Fixed Mint Theme + Typography
- **No light/dark toggle** — single fixed palette:
  - `#C8DFDB` pale mint → `background`
  - `#F2EFE7` cream → `card` / `popover`
  - `#3368A0` deep blue → `primary` (buttons, dots, pill)
  - `#66A3BF` steel blue → `ring` / `accent` / chart
  - Border is a steel hairline (`oklch(0.78 0.038 210)`) visible on both mint and cream; `dark:` variant disabled via `@custom-variant dark (&:is(.theme-disabled *))`.
- **Fonts** (all via `next/font`):
  - `Inter` — `--font-sans` (UI, body, prose)
  - `Plus_Jakarta_Sans` — `--font-jakarta` (repo names, identifiers)
  - `Geist_Mono` — `--font-geist-mono` (tags like `v1.18.25`, code blocks)
  - `205TF Exposure VAR` (`app/fonts/205TF-Exposure-ExposureVAR.ttf`, single `EXPO` axis) — `--font-display` for the hero heading (`font-display font-bold`).
- **Favicon**: Phosphor `git-pull-request` (regular weight) white on `#466a9c` rounded square, packed as multi-size ICO (`16/32/48`) + `app/icon.svg` (256×256, `rx=56`) via `sharp`.

### 10. Performance & Caching
- **Server** (`lib/github.ts`): in-memory cache with **ETag/304 revalidation** (304s don't count against the 60/hr unauthenticated limit → free), per-bucket rate-limit pause (`core` vs `search`), `retry-after` handling, **stale-while-revalidate** (past-TTL data serves instantly while background refresh runs), in-flight dedup, and per-endpoint fresh windows (`getRepo 1h`, `getReleases 10m`, `search 2m`). On exhausted quota or network failure, stale data keeps serving.
- **Browser** (`Cache-Control`): `public, max-age=60, s-maxage=300, stale-while-revalidate=600` on releases and `max-age=30, s-maxage=120` on search.
- **Client session cache** (`components/releases-view.tsx`): last 12 loaded repos cached for 5 min (`clientRepoCache`) — flipping between bookmarks is instant; re-clicking the open repo is a no-op; `loadMore` appends and updates the cache; `force: true` on retry bypasses it.
- **Search client cache**: 2-min, 30-query map in `repo-form.tsx`.

---

## 🧱 Tech Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16.3.3 (App Router, Turbopack), React 19.2 |
| Language | TypeScript 5, strict |
| Styling | Tailwind CSS v4, `tw-animate-css`, `shadcn/tailwind.css` |
| UI | shadcn/ui (`button`, `input`, `card`, `badge`, `alert`, `separator`, `skeleton`, `scroll-area`, `tooltip`, `sonner` on Base UI + Radix) |
| Icons | `@phosphor-icons/react` |
| Markdown | `react-markdown` 10 + `remark-gfm` 4 + `html-to-image` adjacent |
| Fonts | `next/font` (Inter, Plus Jakarta Sans, Geist Mono, local Exposure VAR) |
| State | `zustand` (available), `useSyncExternalStore` external stores, `nuqs` query-state ready |
| Lint | `eslint-config-next` (core-web-vitals + TypeScript), `@biomejs/biome` available |

---

## 📁 Project Structure

```
app/
  api/
    releases/route.ts   # GET ?repo=owner/repo&page=&per_page= → {repo,releases,hasMore}
    search/route.ts     # GET ?q= → {results: RepoSearchResult[]}
  fonts/
    205TF-Exposure-ExposureVAR.ttf
  favicon.ico           # git-pull-request • #466a9c (16/32/48 PNG-in-ICO)
  icon.svg              # same mark at 256×256 for modern browsers
  globals.css           # Tailwind + fixed palette + motion tokens + markdown prose
  layout.tsx            # font variables, Toaster (bottom-left), metadata
  page.tsx              # <ReleasesView />
components/
  releases-view.tsx     # orchestrator: hero + search + bookmarks + timeline states
  repo-form.tsx         # combobox + debounced search + example chips
  saved-repos.tsx       # sidebar rail (w-72) + mobile strip, hold-to-drag reorder
  release-card.tsx      # expandable notes, assets count, badges, GitHub link
  release-notes.tsx     # react-markdown wrapper (external links → _blank)
  timeline-skeleton.tsx # loading placeholder for the ol
  ui/                   # shadcn primitives + sonner (blue, Plus Jakarta Sans toast)
lib/
  github.ts             # GitHub API client with memory ETag cache + rate-limit pause
  github-url.ts         # parseRepoInput, formatRepoName, repoCompareKey
  types.ts              # Release, RepoInfo, ReleasesPage, SavedRepo, RepoSearchResult
  format.ts             # formatRelativeTime, formatDate, formatCompactNumber, formatBytes
  use-saved-repos.ts    # localStorage external store + reorder()
  use-mounted.ts        # mount guard via useSyncExternalStore
  utils.ts              # cn()
```

---

## 🚀 Getting Started

```bash
# install (bun is pinned in package.json but npm/pnpm also work)
bun install
# or: npm install

# dev
bun dev        # http://localhost:3000

# production
bun run build
bun run start

# lint / typecheck
bun run lint
bunx tsc --noEmit
```

### Environment Variables

Copy `.env.example` → `.env.local`:

```bash
# Optional — raises GitHub limits from 60/hr (unauthenticated) to 5,000/hr.
# Search limit goes 10/min → 30/min. Create a fine-grained PAT with no scopes:
# https://github.com/settings/tokens
GITHUB_TOKEN=
```

The existing `lib/github.ts:apiHeaders()` already sends `Authorization: Bearer <token>` when present. No other env vars are required.

---

## 🔌 API Routes

| Route | Method | Params | Response |
|---|---|---|---|
| `/api/releases` | `GET` | `repo=owner/repo` (required), `page=1`, `per_page=20` (clamped 1–100) | `ReleasesPage` `{repo: RepoInfo, releases: Release[], page, perPage, hasMore}` |
| `/api/search` | `GET` | `q` (≥2 chars, searched via `/search/repositories?q=&per_page=6`) | `{results: RepoSearchResult[]}` |

Errors are `ApiErrorPayload` `{error, code: "invalid_input"|"not_found"|"rate_limited"|"network"|"server_error", resetAt?}` with matching HTTP status (`400`/`404`/`429`/`502`).

GitHub pagination uses `hasMore = results.length === perPage` (drafts are omitted for unauthenticated requests, so a full page strongly suggests another page).

---

## ⚡ Caching & Rate Limits

GitHub enforces **60 req/hour unauthenticated** (per IP) on the core API and **10/min on search**. With `GITHUB_TOKEN` it becomes **5,000/hour** and **30/min**.

| Layer | TTL | Behaviour |
|---|---|---|
| Server `getRepo` | fresh 1h | metadata changes slowly |
| Server `getReleases` | fresh 10m | timeline data |
| Server `search` | fresh 2m | best-match ordering |
| Browser (`Cache-Control`) | `max-age=60` / `30` | revisits within the window don't reach the server |
| Client `clientRepoCache` | 5 min, last 12 repos | flipping bookmarks never re-hits the API |
| Client `searchCache` | 2 min, last 30 queries | repeat keystrokes are free |

On top: `If-None-Match`/`ETag` → `304 Not Modified` refreshes don't count against limits; in-flight dedup; exhausted buckets pause upstream calls until `x-ratelimit-reset` / `retry-after`; network/5xx errors serve stale; GitHub token auto-upgrades limits.

Asking GitHub for a per-token quota increase beyond `5,000` isn't offered — they point to caching. Enterprise Cloud auto-scales to `12,500/hour` with >20 users/repos. All calls are free; only hosting is billed.

---

## 🔖 Bookmarks

- Stored at `localStorage: github-releases:saved-repos` (max 24, deduplicated case-insensitively).
- Active repo is highlighted (`bg-primary`) in both sidebar and strip.
- Reorder by holding the tab (`cursor-grab` → `cursor-grabbing`) and dropping on another; a thin `bg-primary` insertion line shows before/after the target. Order is persisted and animated via the View Transitions API when supported.
- Mobile: horizontally scrollable pills; drag works the same axis.

---

## 🎨 Design System

- Mint page `#C8DFDB`, cream cards/popovers `#F2EFE7`, deep blue primary `#3368A0`, steel ring/accent `#66A3BF`, steel hairline borders. Chart tokens map 1:1 to the four palette colours. Motion uses expo-out `cubic-bezier(0.16,1,0.3,1)` in `rise-in`/`fade-in` with `prefers-reduced-motion` respected.
- Search input: `bg-card` (cream) on mint, `border-border` hairline, `focus-visible:border-primary` — reads as a distinct field.

---

## 📦 Deployment

Standard Next.js. Set `GITHUB_TOKEN` in your host's env dashboard (Vercel → Project → Settings → Environment Variables). No extra build steps; `app/favicon.ico` and `app/icon.svg` are already prerendered (`○ /icon.svg`).

---

## 📄 License

Private project (`"private": true` in `package.json`). Add a `LICENSE` file if you intend to open-source it.
