"use client"

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react"
import Image from "next/image"
import {
  ArrowClockwise,
  BookmarkSimple,
  CaretDown,
  GithubLogo,
  RssSimple,
  Star,
  WarningCircle,
  XLogo,
} from "@phosphor-icons/react"

import { LatestChanges, collectLatestChanges } from "@/components/latest-changes"
import { NotifyToggle } from "@/components/notify-toggle"
import { ReleaseCard } from "@/components/release-card"
import { RepoForm } from "@/components/repo-form"
import { SavedRepos } from "@/components/saved-repos"
import { ThemePicker, type ThemeId, THEMES } from "@/components/theme-picker"
import { TimelineSkeleton } from "@/components/timeline-skeleton"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import {
  combinedFeedPath,
  formatRepoName,
  parseRepoInput,
  repoAtomUrl,
  repoCompareKey,
  repoReleasesUrl,
} from "@/lib/github-url"
import { cn } from "@/lib/utils"
import { formatCompactNumber } from "@/lib/format"
import { useBookmarkUpdates } from "@/lib/use-bookmark-updates"
import { useMounted } from "@/lib/use-mounted"
import { useNotifyPreference } from "@/lib/use-notify-preference"
import { useSavedRepos } from "@/lib/use-saved-repos"
import type { ApiErrorPayload, Release, ReleasesPage } from "@/lib/types"

type Status = "idle" | "loading" | "success" | "error"

const PER_PAGE = 20
const CLIENT_REPO_TTL_MS = 5 * 60 * 1000

const clientRepoCache = new Map<
  string,
  { data: ReleasesPage; storedAt: number }
>()

function rememberRepo(key: string, data: ReleasesPage) {
  clientRepoCache.set(key, { data, storedAt: Date.now() })
  if (clientRepoCache.size > 12) {
    const oldest = [...clientRepoCache.entries()].sort(
      (a, b) => a[1].storedAt - b[1].storedAt,
    )[0]
    if (oldest) clientRepoCache.delete(oldest[0])
  }
}

function isReleaseNew(release: Release, releases: Release[], seenId?: number) {
  if (seenId == null || release.isDraft) return false
  const published = releases.filter((item) => !item.isDraft)
  const index = published.findIndex((item) => item.id === release.id)
  const seenIndex = published.findIndex((item) => item.id === seenId)
  if (index === -1) return false
  if (seenIndex === -1) return true
  return index < seenIndex
}

export function ReleasesView() {
  const [status, setStatus] = useState<Status>("idle")
  const [data, setData] = useState<ReleasesPage | null>(null)
  const [error, setError] = useState<ApiErrorPayload | null>(null)
  const [inputValue, setInputValue] = useState("")
  const [invalidInput, setInvalidInput] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [booted, setBooted] = useState(false)
  const [descriptionClamped, setDescriptionClamped] = useState(false)
  const [descriptionExpanded, setDescriptionExpanded] = useState(false)
  const [theme, setTheme] = useState<ThemeId>("blue")
  const mounted = useMounted()

  const abortRef = useRef<AbortController | null>(null)
  const bootedRef = useRef(false)
  const sessionSeenRef = useRef<number | undefined>(undefined)
  const savedRepos = useSavedRepos()
  const notify = useNotifyPreference()

  useBookmarkUpdates({
    repos: savedRepos.repos,
    notifyEnabled: notify.enabled,
    patch: savedRepos.patch,
  })

  useEffect(() => {
    queueMicrotask(() => {
      const storedTheme = window.localStorage.getItem("releases-theme")
      if (THEMES.some((option) => option.id === storedTheme)) {
        const nextTheme = storedTheme as ThemeId
        setTheme(nextTheme)
        document.documentElement.dataset.theme = nextTheme
      }
    })
  }, [])

  function handleThemeChange(nextTheme: ThemeId) {
    setTheme(nextTheme)
    document.documentElement.dataset.theme = nextTheme
    window.localStorage.setItem("releases-theme", nextTheme)
  }

  const activeKey =
    data ? repoCompareKey({ owner: data.repo.owner, repo: data.repo.repo }) : null

  const loadRepo = useCallback(
    async (input: string, options?: { force?: boolean }) => {
      const parsed = parseRepoInput(input)
      if (!parsed) {
        setInvalidInput(true)
        return
      }
      setInvalidInput(false)

      const key = repoCompareKey(parsed)
      sessionSeenRef.current = savedRepos.get(parsed.owner, parsed.repo)?.lastSeenReleaseId

      if (!options?.force) {
        const cached = clientRepoCache.get(key)
        if (cached && Date.now() - cached.storedAt < CLIENT_REPO_TTL_MS) {
          abortRef.current?.abort()
          setData(cached.data)
          setError(null)
          setStatus("success")
          const latest =
            cached.data.releases.find((release) => !release.isDraft) ??
            cached.data.releases[0]
          if (latest && savedRepos.has(parsed.owner, parsed.repo)) {
            savedRepos.markSeen(parsed.owner, parsed.repo, latest.id)
          }
          window.history.replaceState(
            null,
            "",
            `/?repo=${encodeURIComponent(formatRepoName(parsed))}`,
          )
          return
        }
      }

      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      setStatus("loading")
      setError(null)

      try {
        const response = await fetch(
          `/api/releases?repo=${encodeURIComponent(formatRepoName(parsed))}&per_page=${PER_PAGE}`,
          { signal: controller.signal },
        )
        const payload: unknown = await response.json()
        if (!response.ok) {
          setError(payload as ApiErrorPayload)
          setStatus("error")
          return
        }
        const page = payload as ReleasesPage
        setData(page)
        rememberRepo(key, page)
        setStatus("success")
        const latest =
          page.releases.find((release) => !release.isDraft) ?? page.releases[0]
        if (latest && savedRepos.has(parsed.owner, parsed.repo)) {
          savedRepos.markSeen(parsed.owner, parsed.repo, latest.id)
        }
        const name = formatRepoName(parsed)
        window.history.replaceState(
          null,
          "",
          `/?repo=${encodeURIComponent(name)}`,
        )
      } catch (cause) {
        if (controller.signal.aborted) return
        setError({
          error:
            cause instanceof Error
              ? cause.message
              : "Something went wrong while fetching releases.",
          code: "network",
        })
        setStatus("error")
      }
    },
    [savedRepos.get, savedRepos.has, savedRepos.markSeen],
  )

  const loadMore = useCallback(async () => {
    if (!data || loadingMore) return
    setLoadingMore(true)
    try {
      const response = await fetch(
        `/api/releases?repo=${encodeURIComponent(formatRepoName(data.repo))}&page=${data.page + 1}&per_page=${data.perPage}`,
      )
      const payload: unknown = await response.json()
      if (!response.ok) {
        setError(payload as ApiErrorPayload)
        return
      }
      const next = payload as ReleasesPage
      const known = new Set(data.releases.map((release) => release.id))
      const merged: ReleasesPage = {
        ...next,
        releases: [
          ...data.releases,
          ...next.releases.filter((release) => !known.has(release.id)),
        ],
      }
      setData(merged)
      rememberRepo(repoCompareKey(data.repo), merged)
    } catch {
      setError({
        error: "Could not load more releases. Check your connection and retry.",
        code: "network",
      })
    } finally {
      setLoadingMore(false)
    }
  }, [data, loadingMore])

  useEffect(() => {
    if (bootedRef.current) return
    bootedRef.current = true
    queueMicrotask(() => {
      const repo = new URLSearchParams(window.location.search).get("repo")
      if (repo) {
        setInputValue(repo)
        void loadRepo(repo)
      }
      setBooted(true)
    })
  }, [loadRepo])

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  const description = data?.repo.description
  const descriptionRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    setDescriptionExpanded(false)
    setDescriptionClamped(false)
  }, [description])
  useEffect(() => {
    if (!description || descriptionExpanded) return
    const raf = requestAnimationFrame(() => {
      const el = descriptionRef.current
      if (!el) return
      setDescriptionClamped(el.scrollHeight > el.clientHeight + 1)
    })
    const observer = new ResizeObserver(() => {
      const el = descriptionRef.current
      if (el) setDescriptionClamped(el.scrollHeight > el.clientHeight + 1)
    })
    if (descriptionRef.current) observer.observe(descriptionRef.current)
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [descriptionExpanded, description])

  const saved = data
    ? savedRepos.has(data.repo.owner, data.repo.repo)
    : false

  function handleSavedToggle() {
    if (!data) return
    if (savedRepos.has(data.repo.owner, data.repo.repo)) {
      savedRepos.remove(data.repo.owner, data.repo.repo)
      toast.success("Removed from bookmarks")
    } else {
      savedRepos.save(data.repo.owner, data.repo.repo)
      const latest =
        data.releases.find((release) => !release.isDraft) ?? data.releases[0]
      if (latest) {
        savedRepos.markSeen(data.repo.owner, data.repo.repo, latest.id)
      }
      toast.success("Added to bookmarks \u2014 we will watch for new releases")
    }
  }

  async function copyCombinedFeed() {
    const path = combinedFeedPath(savedRepos.repos)
    const url = `${window.location.origin}${path}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Combined Atom feed copied")
    } catch {
      toast.error("Could not copy the feed URL")
    }
  }

  async function copyRepoAtom() {
    if (!data) return
    try {
      await navigator.clipboard.writeText(repoAtomUrl(data.repo))
      toast.success("GitHub Atom feed copied")
    } catch {
      toast.error("Could not copy the feed URL")
    }
  }

  const hasSidebar = mounted && savedRepos.repos.length > 0
  const latestChanges = collectLatestChanges(savedRepos.repos)

  const savedReposProps: ComponentProps<typeof SavedRepos> = {
    repos: savedRepos.repos,
    hydrated: mounted,
    activeKey,
    onOpen: (savedRepo) => {
      const name = formatRepoName(savedRepo)
      setInputValue(name)
      void loadRepo(name)
    },
    onRemove: (savedRepo) => {
      savedRepos.remove(savedRepo.owner, savedRepo.repo)
      toast.success("Removed from bookmarks")
    },
    onReorder: (fromIndex, toIndex) => savedRepos.reorder(fromIndex, toIndex),
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex min-w-0 w-full flex-1 overflow-x-hidden lg:pl-72">
        <aside className="fixed top-6 bottom-3 left-0 z-30 hidden w-72 shrink-0 flex-col px-5 pb-3 max-lg:hidden lg:flex">
            <div className="flex-1 overflow-y-auto">
              {hasSidebar ? (
                <div className="mb-5">
                  <LatestChanges
                    changes={latestChanges}
                    onOpen={(owner, repo) => {
                      const name = formatRepoName({ owner, repo })
                      setInputValue(name)
                      void loadRepo(name)
                    }}
                  />
                </div>
              ) : null}
              <SavedRepos {...savedReposProps} variant="sidebar" />
            </div>
            <div className="flex shrink-0 items-center gap-1 pl-1 pr-3 pb-1">
              <a
                href="https://x.com/adityavijay01"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="X \u2014 @adityavijay01"
                className="inline-flex items-center justify-center rounded-lg p-1.5 text-primary transition-colors hover:bg-primary/10"
              >
                <XLogo weight="duotone" className="size-6" aria-hidden />
              </a>
              <a
                href="https://github.com/Adityavijayvargiya01"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub \u2014 Adityavijayvargiya01"
                className="inline-flex items-center justify-center rounded-lg p-1.5 text-primary transition-colors hover:bg-primary/10"
              >
                <GithubLogo weight="duotone" className="size-6" aria-hidden />
              </a>
              {hasSidebar ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="size-8 rounded-lg p-0 text-primary hover:bg-primary/10"
                  title="Copy combined Atom feed for bookmarks"
                  aria-label="Copy combined Atom feed for bookmarks"
                  onClick={() => void copyCombinedFeed()}
                >
                  <RssSimple weight="bold" className="size-4" aria-hidden />
                </Button>
              ) : null}
              <NotifyToggle notify={notify} />
            </div>
            <div className="flex shrink-0 items-center gap-3 px-3 py-3 text-foreground">
              <svg
                viewBox="0 0 256 256"
                aria-hidden
                className="size-6 shrink-0 rounded-[6px] text-primary shadow-sm"
              >
                <rect width="256" height="256" rx="56" fill="currentColor" />
                <path
                  fill="var(--primary-foreground)"
                  d="M104,64A32,32,0,1,0,64,95v66a32,32,0,1,0,16,0V95A32.06,32.06,0,0,0,104,64ZM56,64A16,16,0,1,1,72,80,16,16,0,0,1,56,64ZM88,192a16,16,0,1,1-16-16A16,16,0,0,1,88,192Zm120-31V110.63a23.85,23.85,0,0,0-7-17L163.31,56H192a8,8,0,0,0,0-16H144a8,8,0,0,0-8,8V96a8,8,0,0,0,16,0V67.31L189.66,105a8,8,0,0,1,2.34,5.66V161a32,32,0,1,0,16,0Zm-8,47a16,16,0,1,1,16-16A16,16,0,0,1,200,208Z"
                />
              </svg>
              <span className="font-jakarta text-[18px] font-semibold tracking-tight">Releases</span>
              <ThemePicker value={theme} onChange={handleThemeChange} />
            </div>
          </aside>

        <div className="min-w-0 flex-1 px-4 sm:px-6">
          <div className="mx-auto w-full max-w-3xl">
            <section className="flex flex-col gap-8 pt-12 sm:pt-16">
              <div className="animate-rise flex flex-col gap-3 text-center">
                <h1 className="font-display font-bold text-3xl tracking-tight text-balance sm:text-4xl">
                  GitHub Changelogs, beautifully readable
                </h1>
                <p className="mx-auto max-w-lg text-xs text-pretty leading-relaxed text-muted-foreground sm:text-sm">
                  Many open-source projects skip a changelog page and publish
                  release notes on GitHub instead. Introducing Releases, a fast,
                  cached changelog viewer for any GitHub repository, with
                  instant search, a clean release timeline, and bookmarks so you
                  can track repos just the way you want.
                </p>
              </div>

              <div
                className="animate-rise relative z-20"
                style={{ animationDelay: "80ms" }}
              >
                <RepoForm
                  value={inputValue}
                  onChange={(value) => {
                    setInputValue(value)
                    setInvalidInput(false)
                  }}
                  onSubmit={loadRepo}
                  loading={status === "loading"}
                  invalid={invalidInput}
                />
                {invalidInput ? (
                  <p role="alert" className="mt-2 text-xs text-destructive">
                    That does not look like a GitHub repository. Try
                    owner/repo or a github.com URL.
                  </p>
                ) : null}
              </div>

              {hasSidebar ? (
                <div
                  className="animate-rise flex flex-col gap-2 lg:hidden"
                  style={{ animationDelay: "140ms" }}
                >
                  <LatestChanges
                    changes={latestChanges}
                    onOpen={(owner, repo) => {
                      const name = formatRepoName({ owner, repo })
                      setInputValue(name)
                      void loadRepo(name)
                    }}
                  />
                  <SavedRepos {...savedReposProps} variant="strip" />
                  <div className="flex items-center justify-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 rounded-full px-3 text-xs"
                      onClick={() => void copyCombinedFeed()}
                    >
                      <RssSimple weight="bold" aria-hidden />
                      Copy feed
                    </Button>
                    <NotifyToggle notify={notify} />
                  </div>
                </div>
              ) : null}
            </section>

            <section
              aria-live="polite"
              aria-busy={status === "loading"}
              className="mt-10"
            >
              {status === "loading" ? <TimelineSkeleton /> : null}

              {status === "error" && error ? (
                <div className="animate-fade flex flex-col gap-3">
                  <Alert variant="destructive">
                    <WarningCircle aria-hidden />
                    <AlertTitle>Could not load releases</AlertTitle>
                    <AlertDescription>
                      {error.error}
                      {error.code === "rate_limited" && error.resetAt ? (
                        <> Resets {new Date(error.resetAt).toLocaleTimeString()}.</>
                      ) : null}
                    </AlertDescription>
                  </Alert>
                  {activeKey ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="self-start"
                      onClick={() =>
                        void loadRepo(inputValue || activeKey, { force: true })
                      }
                    >
                      <ArrowClockwise aria-hidden />
                      Retry
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {status === "idle" && booted ? (
                <div className="animate-fade flex flex-col items-center gap-2 rounded-4xl border border-dashed border-border py-14 text-center">
                  <p className="font-heading text-sm font-medium">
                    No repository loaded yet
                  </p>
                  <p className="max-w-xs text-xs text-muted-foreground">
                    Paste a GitHub repository link above, or pick one of the
                    examples to see it in action.
                  </p>
                </div>
              ) : null}

              {status === "success" && data ? (
                <div className="flex flex-col gap-6">
                  <div className="animate-rise flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                      <Image
                        src={data.repo.ownerAvatarUrl}
                        alt=""
                        width={48}
                        height={48}
                        className="size-12 shrink-0 rounded-full ring-1 ring-foreground/10"
                        unoptimized
                      />
                      <div className="flex min-w-0 flex-col gap-1">
                        <a
                          href={data.repo.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate font-jakarta text-lg font-bold tracking-tight hover:underline"
                        >
                          {formatRepoName(data.repo)}
                        </a>
                      {data.repo.description ? (
                        <button
                          ref={descriptionRef}
                          type="button"
                          onClick={() => {
                            if (descriptionClamped || !descriptionExpanded) {
                              const el = descriptionRef.current
                              const isOverflowing = el
                                ? el.scrollHeight > el.clientHeight + 1
                                : descriptionClamped
                              if (isOverflowing || descriptionExpanded) {
                                setDescriptionExpanded((value) => !value)
                              }
                            }
                          }}
                          aria-expanded={
                            descriptionClamped ? descriptionExpanded : undefined
                          }
                          title={
                            !descriptionExpanded
                              ? data.repo.description
                              : undefined
                          }
                          className={cn(
                            "text-left text-sm leading-relaxed text-muted-foreground transition-colors",
                            !descriptionExpanded
                              ? "line-clamp-2 hover:text-foreground"
                              : "",
                            !descriptionExpanded && "cursor-pointer",
                          )}
                        >
                          {data.repo.description}
                        </button>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          No description on GitHub.
                        </p>
                      )}
                      </div>
                    </div>
                    <div className="flex w-full shrink-0 items-center justify-between gap-2 sm:w-auto sm:justify-normal">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-foreground"
                        title={`${data.repo.stars.toLocaleString()} stars on GitHub`}
                      >
                        <Star weight="fill" className="size-3.5" aria-hidden />
                        {formatCompactNumber(data.repo.stars)}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-10 rounded-full sm:h-8"
                        onClick={() => void copyRepoAtom()}
                      >
                        <RssSimple weight="bold" aria-hidden />
                        Atom
                      </Button>
                      <Button
                        variant={saved ? "default" : "outline"}
                        size="sm"
                        className="h-10 rounded-full sm:h-8"
                        aria-pressed={Boolean(saved)}
                        onClick={handleSavedToggle}
                      >
                        <BookmarkSimple
                          weight={saved ? "fill" : "regular"}
                          aria-hidden
                        />
                        {saved ? "Bookmarked" : "Bookmark"}
                      </Button>
                    </div>
                  </div>

                  {data.releases.length === 0 ? (
                    <div className="animate-fade flex flex-col items-center gap-2 rounded-4xl border border-dashed border-border py-14 text-center">
                      <p className="font-heading text-sm font-medium">
                        No releases yet
                      </p>
                      <p className="max-w-xs text-xs text-muted-foreground">
                        This repository has not published any GitHub releases.{" "}
                        <a
                          href={repoReleasesUrl(data.repo)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-2"
                        >
                          Check on GitHub
                        </a>
                      </p>
                    </div>
                  ) : (
                    <ol className="relative flex flex-col gap-6">
                      {data.releases.map((release, index) => (
                        <li
                          key={release.id}
                          className="relative pl-8 last:before:hidden before:absolute before:top-8 before:bottom-[-56px] before:left-[7px] before:w-px before:bg-border"
                        >
                          <span
                            aria-hidden
                            className="absolute top-6 left-0 size-[15px] rounded-full border-2 border-background bg-primary"
                          />
                          <ReleaseCard
                            release={release}
                            isLatest={index === 0}
                            index={index}
                            isNew={isReleaseNew(
                              release,
                              data.releases,
                              sessionSeenRef.current,
                            )}
                          />
                        </li>
                      ))}
                    </ol>
                  )}

                  {data.hasMore && data.releases.length > 0 ? (
                    <Button
                      variant="outline"
                      className="mx-auto min-h-11 rounded-2xl sm:min-h-9"
                      disabled={loadingMore}
                      onClick={() => void loadMore()}
                    >
                      {loadingMore ? (
                        <ArrowClockwise className="animate-spin" aria-hidden />
                      ) : (
                        <CaretDown aria-hidden />
                      )}
                      {loadingMore ? "Loading" : "Load more releases"}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </section>
          </div>
        </div>
      </main>

    </div>
  )
}
