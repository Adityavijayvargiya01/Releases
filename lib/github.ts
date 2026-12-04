import { after } from "next/server"
import type { Release, ReleaseAsset, RepoInfo, RepoSearchResult } from "@/lib/types"

const API_BASE = "https://api.github.com"
const API_VERSION = "2022-11-28"

export type GitHubErrorCode =
  | "network"
  | "not_found"
  | "rate_limited"
  | "server_error"

export class GitHubError extends Error {
  status: number
  code: GitHubErrorCode
  resetAt?: string

  constructor(message: string, status: number, code: GitHubErrorCode, resetAt?: string) {
    super(message)
    this.name = "GitHubError"
    this.status = status
    this.code = code
    this.resetAt = resetAt
  }
}

// ── Rate-limit bookkeeping ────────────────────────────────────────────────
// Core API and the search API have separate quota buckets (60/hr vs 10/min
// unauthenticated), so they are tracked independently. Once a bucket is
// exhausted, upstream calls pause until the reset instant.

type Bucket = "core" | "search"

const rateState: Record<
  Bucket,
  { limit: number; remaining: number | null; reset: number }
> = {
  core: { limit: 60, remaining: null, reset: 0 },
  search: { limit: 10, remaining: null, reset: 0 },
}

const pauseUntil: Record<Bucket, number> = { core: 0, search: 0 }

export function getRateSnapshot(bucket: Bucket) {
  return { ...rateState[bucket] }
}

function noteRateLimit(bucket: Bucket, response: Response) {
  const state = rateState[bucket]
  const limit = response.headers.get("x-ratelimit-limit")
  const remaining = response.headers.get("x-ratelimit-remaining")
  const reset = response.headers.get("x-ratelimit-reset")
  if (limit) state.limit = Number(limit)
  if (remaining) state.remaining = Number(remaining)
  if (reset) state.reset = Number(reset) * 1000

  if (remaining === "0" && reset) {
    pauseUntil[bucket] = Math.max(pauseUntil[bucket], Number(reset) * 1000)
  }
  const retryAfter = response.headers.get("retry-after")
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (Number.isFinite(seconds)) {
      pauseUntil[bucket] = Math.max(pauseUntil[bucket], Date.now() + seconds * 1000)
    }
  }
}

function resetAtFor(bucket: Bucket): string | undefined {
  return pauseUntil[bucket] > Date.now()
    ? new Date(pauseUntil[bucket]).toISOString()
    : rateState[bucket].reset
      ? new Date(rateState[bucket].reset).toISOString()
      : undefined
}

// ── Memory cache + ETag revalidation ──────────────────────────────────────
// Four layers keep quota use minimal without hurting latency:
//   1. Fresh entries serve straight from memory (sub-ms, zero quota).
//   2. Stale entries serve instantly via stale-while-revalidate while a
//      background refresh runs — the response never waits on the network.
//   3. Refreshes use If-None-Match — a 304 does NOT count against the
//      GitHub rate limit, so most revalidations are effectively free.
//   4. Identical concurrent requests share one in-flight promise.
// On top: when a bucket's quota is exhausted, upstream calls pause until
// reset (stale data keeps serving), and stale data also covers network or
// server failures.

interface CacheEntry {
  etag: string | null
  data: unknown
  freshUntil: number
}

const MAX_CACHE_ENTRIES = 200

const memoryCache = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<unknown>>()

function getCached(url: string): CacheEntry | undefined {
  const entry = memoryCache.get(url)
  if (!entry) return undefined
  // Refresh LRU recency on hit.
  memoryCache.delete(url)
  memoryCache.set(url, entry)
  return entry
}

function setCached(url: string, entry: CacheEntry) {
  if (memoryCache.has(url)) {
    memoryCache.delete(url)
  } else if (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = memoryCache.keys().next().value
    if (oldest) memoryCache.delete(oldest)
  }
  memoryCache.set(url, entry)
}

function scheduleBackground(task: () => Promise<unknown>) {
  try {
    after(async () => {
      try {
        await task()
      } catch {
        // Best-effort background revalidation.
      }
    })
  } catch {
    // Fallback when invoked outside a Next.js request context.
    void task().catch(() => {})
  }
}

export interface FetchMeta {
  cache?: "HIT" | "MISS" | "REVALIDATED" | "STALE"
}

function bucketFor(path: string): Bucket {
  return path.startsWith("/search/") ? "search" : "core"
}

function apiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": API_VERSION,
    // GitHub requires a User-Agent on all API requests.
    "User-Agent": "github-releases-page",
  }
  const token = process.env.GITHUB_TOKEN
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  return headers
}

async function refresh<T>(
  path: string,
  url: string,
  bucket: Bucket,
  cached: CacheEntry | undefined,
  freshSeconds: number,
): Promise<T> {
  if (Date.now() < pauseUntil[bucket]) {
    throw new GitHubError(
      "GitHub API rate limit exceeded. Try again shortly.",
      429,
      "rate_limited",
      resetAtFor(bucket),
    )
  }

  const headers = apiHeaders()
  if (cached?.etag) {
    // Conditional request: a 304 does not consume rate-limit quota.
    headers["If-None-Match"] = cached.etag
  }

  let response: Response
  try {
    response = await fetch(url, { headers, cache: "no-store" })
  } catch {
    // Network down — stale data beats a dead end.
    if (cached) return cached.data as T
    throw new GitHubError("Could not reach the GitHub API.", 0, "network")
  }

  noteRateLimit(bucket, response)

  // 304 Not Modified: free revalidation, keep serving the cached data.
  if (response.status === 304 && cached) {
    setCached(url, {
      ...cached,
      freshUntil: Date.now() + freshSeconds * 1000,
    })
    return cached.data as T
  }

  if (response.status === 404) {
    memoryCache.delete(url)
    throw new GitHubError(
      "Repository not found. It may be private, renamed, or does not exist.",
      404,
      "not_found",
    )
  }

  if (response.status === 403 || response.status === 429) {
    // Quota exhausted — stale data over an error, when we have any.
    if (cached) return cached.data as T
    throw new GitHubError(
      "GitHub API rate limit exceeded. Try again shortly.",
      response.status,
      "rate_limited",
      resetAtFor(bucket),
    )
  }

  if (!response.ok) {
    if (cached) return cached.data as T
    throw new GitHubError(
      `GitHub API returned an unexpected error (${response.status}).`,
      response.status,
      "server_error",
    )
  }

  const data = (await response.json()) as T
  setCached(url, {
    etag: response.headers.get("etag"),
    data,
    freshUntil: Date.now() + freshSeconds * 1000,
  })
  return data
}

async function ghFetch<T>(
  path: string,
  options?: { freshSeconds?: number; meta?: FetchMeta },
): Promise<T> {
  const freshSeconds = options?.freshSeconds ?? 600
  const meta = options?.meta
  const url = `${API_BASE}${path}`
  const bucket = bucketFor(path)
  const cached = getCached(url)
  const now = Date.now()

  // 1. Fresh enough to serve instantly — no network, no quota, no re-parsing.
  if (cached && now < cached.freshUntil) {
    if (meta) meta.cache = "HIT"
    return cached.data as T
  }

  // 2. Quota exhausted — never touch the network; stale data or a fast,
  //    informative error with the exact reset time.
  if (now < pauseUntil[bucket]) {
    if (cached) {
      if (meta) meta.cache = "STALE"
      return cached.data as T
    }
    throw new GitHubError(
      "GitHub API rate limit exceeded. Try again shortly.",
      429,
      "rate_limited",
      resetAtFor(bucket),
    )
  }

  // 3. Stale-while-revalidate — answer from cache now, refresh in the
  //    background. Register inflight before yielding so parallel callers
  //    share one refresh, and keep it alive with after() on serverless.
  if (cached) {
    if (!inflight.has(url)) {
      const task = refresh<T>(path, url, bucket, cached, freshSeconds).finally(
        () => {
          inflight.delete(url)
        },
      )
      inflight.set(url, task as Promise<unknown>)
      scheduleBackground(() => task)
    }
    if (meta) meta.cache = "STALE"
    return cached.data as T
  }

  // 4. Cold cache — ride an in-flight fetch or perform one.
  const existing = inflight.get(url)
  if (existing) {
    if (meta) meta.cache = "HIT"
    return existing as Promise<T>
  }

  const task = refresh<T>(path, url, bucket, undefined, freshSeconds)
  inflight.set(url, task as Promise<unknown>)
  try {
    if (meta) meta.cache = "MISS"
    return await task
  } finally {
    inflight.delete(url)
  }
}

// ── Endpoint helpers ──────────────────────────────────────────────────────

interface RawRepo {
  full_name: string
  description: string | null
  stargazers_count: number
  html_url: string
  owner: { avatar_url: string }
}

interface RawRelease {
  id: number
  tag_name: string
  name: string | null
  body: string | null
  html_url: string
  published_at: string | null
  created_at: string
  prerelease: boolean
  draft: boolean
  author: { login: string; avatar_url: string; html_url: string } | null
  assets: { name: string; size: number; browser_download_url: string }[]
}

function normalizeRepo(raw: RawRepo): RepoInfo {
  const [owner, repo] = raw.full_name.split("/")
  return {
    owner,
    repo,
    description: raw.description,
    stars: raw.stargazers_count,
    htmlUrl: raw.html_url,
    ownerAvatarUrl: raw.owner?.avatar_url ?? "",
  }
}

function normalizeRelease(raw: RawRelease): Release {
  const assets: ReleaseAsset[] = (raw.assets ?? []).map((asset) => ({
    name: asset.name,
    size: asset.size,
    downloadUrl: asset.browser_download_url,
  }))
  return {
    id: raw.id,
    tagName: raw.tag_name,
    name: raw.name,
    body: raw.body,
    htmlUrl: raw.html_url,
    publishedAt: raw.published_at,
    createdAt: raw.created_at,
    isPrerelease: raw.prerelease,
    isDraft: raw.draft,
    author: raw.author
      ? {
          login: raw.author.login,
          avatarUrl: raw.author.avatar_url,
          htmlUrl: raw.author.html_url,
        }
      : null,
    assets,
  }
}

export async function getRepo(owner: string, repo: string): Promise<RepoInfo> {
  // Metadata (description, stars) changes slowly — a 1h fresh window is safe
  // and makes repeat views of the same repo nearly free.
  const raw = await ghFetch<RawRepo>(`/repos/${owner}/${repo}`, {
    freshSeconds: 3600,
  })
  return normalizeRepo(raw)
}

export async function getReleases(
  owner: string,
  repo: string,
  page: number,
  perPage: number,
): Promise<{ releases: Release[]; hasMore: boolean }> {
  // Reuse a warm default page-1 cache entry when a caller only wants fewer
  // items (e.g. sidebar per_page=1), avoiding a duplicate upstream call.
  if (page === 1 && perPage < 20) {
    const fullUrl = `${API_BASE}/repos/${owner}/${repo}/releases?per_page=20&page=1`
    const warm = getCached(fullUrl)
    if (warm && Array.isArray(warm.data) && Date.now() < warm.freshUntil) {
      const rawFull = warm.data as RawRelease[]
      const releases = rawFull.slice(0, perPage).map(normalizeRelease)
      return { releases, hasMore: rawFull.length > perPage || rawFull.length === 20 }
    }
  }

  const query = new URLSearchParams({
    per_page: String(perPage),
    page: String(page),
  })
  const raw = await ghFetch<RawRelease[]>(
    `/repos/${owner}/${repo}/releases?${query.toString()}`,
    { freshSeconds: 600 },
  )
  const releases = (raw ?? []).map(normalizeRelease)
  // GitHub omits drafts for unauthenticated requests; a full page strongly
  // suggests there is at least one more page available.
  const hasMore = raw.length === perPage
  return { releases, hasMore }
}

interface RawSearchRepo {
  full_name: string
  description: string | null
  stargazers_count: number
  owner: { avatar_url: string } | null
}

/** Full-text repository search (GitHub search API, 10 req/min unauthenticated). */
export async function searchRepositories(
  query: string,
): Promise<RepoSearchResult[]> {
  const params = new URLSearchParams({ q: query, per_page: "6" })
  const raw = await ghFetch<{ items: RawSearchRepo[] | null }>(
    `/search/repositories?${params.toString()}`,
    { freshSeconds: 120 },
  )
  return (raw.items ?? []).map((item) => {
    const [owner, repo] = item.full_name.split("/")
    return {
      fullName: item.full_name,
      owner,
      repo,
      description: item.description,
      stars: item.stargazers_count,
      avatarUrl: item.owner?.avatar_url ?? "",
    }
  })
}
