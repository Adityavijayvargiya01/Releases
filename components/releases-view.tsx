"use client"

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react"
import Image from "next/image"
import {
  ArrowClockwise,
  BookmarkSimple,
  CaretDown,
  GithubLogo,
  Star,
  WarningCircle,
  XLogo,
} from "@phosphor-icons/react"

import { ReleaseCard } from "@/components/release-card"
import { RepoForm } from "@/components/repo-form"
import { SavedRepos } from "@/components/saved-repos"
import { ThemePicker, type ThemeId, THEMES } from "@/components/theme-picker"
import { TimelineSkeleton } from "@/components/timeline-skeleton"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import {
  formatRepoName,
  parseRepoInput,
  repoCompareKey,
  repoReleasesUrl,
} from "@/lib/github-url"
import { cn } from "@/lib/utils"
import {
  recallRepo,
  recallStaleRepo,
  rememberRepo,
} from "@/lib/client-repo-cache"
import { formatCompactNumber } from "@/lib/format"
import { useLastVisit } from "@/lib/use-last-visit"
import { prefetchBookmarkedRepos } from "@/lib/prefetch-bookmarks"
import { useMounted } from "@/lib/use-mounted"
import { useSavedRepos } from "@/lib/use-saved-repos"
import type { ApiErrorPayload, ReleasesPage } from "@/lib/types"

type Status = "idle" | "loading" | "success" | "error"

const PER_PAGE = 20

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
  const savedRepos = useSavedRepos()
  const lastVisit = useLastVisit()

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
      const url = `/api/releases?repo=${encodeURIComponent(formatRepoName(parsed))}&per_page=${PER_PAGE}`
      const syncUrl = () => {
        window.history.replaceState(
          null,
          "",
          `/?repo=${encodeURIComponent(formatRepoName(parsed))}`,
        )
      }

      async function fetchPage(signal: AbortSignal): Promise<{
        page: ReleasesPage | null
        error: ApiErrorPayload | null
      }> {
        const response = await fetch(url, { signal })
        const payload: unknown = await response.json()
        if (!response.ok) {
          return { page: null, error: payload as ApiErrorPayload }
        }
        return { page: payload as ReleasesPage, error: null }
      }

      if (!options?.force) {
        // Tier 1: fresh memory — paint instantly, zero network.
        const fresh = recallRepo(key)
        if (fresh) {
          abortRef.current?.abort()
          setData(fresh)
          setError(null)
          setStatus("success")
          syncUrl()
          return
        }
        // Tier 2: stale (expired memory or persisted disk) — paint now,
        // refresh silently in the background. Repeat visits never stare at
        // a skeleton.
        const stale = recallStaleRepo(key)
        if (stale) {
          abortRef.current?.abort()
          const controller = new AbortController()
          abortRef.current = controller
          setData(stale)
          setError(null)
          setStatus("success")
          syncUrl()
          try {
            const { page } = await fetchPage(controller.signal)
            if (!page || controller.signal.aborted) return
            setData(page)
            rememberRepo(key, page)
          } catch {
            // Stale view stays up; the next open retries the refresh.
          }
          return
        }
      }

      // Tier 3: cold — full loading state.
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      setStatus("loading")
      setError(null)

      try {
        const { page, error } = await fetchPage(controller.signal)
        if (!page) {
          setError(error)
          setStatus("error")
          return
        }
        setData(page)
        rememberRepo(key, page)
        setStatus("success")
        syncUrl()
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
    [],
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

  // Restore the repository from a ?repo= link on first paint. State updates
  // are deferred to a microtask so the effect body stays render-clean.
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

  // Warm the session cache for bookmarked repos while the boot splash
  // plays, so opening one later is instant. Fire-and-forget, no state.
  useEffect(() => {
    if (savedRepos.repos.length > 0) {
      prefetchBookmarkedRepos(savedRepos.repos)
    }
  }, [savedRepos.repos])

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  // Clamp repo header description to 2 lines by default; only genuinely
  // overflowing descriptions become tappable to expand.
  const description = data?.repo.description
  const descriptionRef = useRef<HTMLButtonElement>(null)
  // Reset expanded state when navigating to a different repo.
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
      toast.success("Added to bookmarks")
    }
  }

  // The sidebar only exists once the user bookmarks at least one repo; until
  // then the single centered column keeps the landing view focused.
  const hasSidebar = mounted && savedRepos.repos.length > 0

  const savedReposProps: ComponentProps<typeof SavedRepos> = {
    repos: savedRepos.repos,
    hydrated: mounted,
    activeKey,
    lastVisit,
    onOpen: (saved) => {
      const name = formatRepoName(saved)
      setInputValue(name)
      void loadRepo(name)
    },
    onRemove: (saved) => {
      savedRepos.remove(saved.owner, saved.repo)
      toast.success("Removed from bookmarks")
    },
    onReorder: (fromIndex, toIndex) => savedRepos.reorder(fromIndex, toIndex),
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="fixed top-[max(0.75rem,env(safe-area-inset-top,0px))] right-[max(0.75rem,env(safe-area-inset-right,0px))] z-40 flex items-center gap-1.5 lg:hidden">
        <ThemePicker value={theme} onChange={handleThemeChange} />
      </div>
      <main className="flex min-w-0 w-full flex-1 lg:pl-[26rem] lg:pr-[22rem]">
        <aside className="fixed top-6 bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] left-0 z-30 hidden w-[22rem] shrink-0 flex-col px-6 pb-3 max-lg:hidden lg:flex">
          <div className="animate-rise flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain text-left">
            <h1 className="font-display font-extrabold text-4xl leading-snug tracking-tight text-balance sm:text-5xl sm:leading-snug">
              Github Changelogs But Better
            </h1>
            <p className="text-xs font-medium text-pretty leading-relaxed text-muted-foreground sm:text-sm">
              Many open-source projects skip a changelog page and publish
              release notes on GitHub instead. Introducing Releases, a fast,
              cached changelog viewer for any GitHub repository, with
              instant search, a clean release timeline, and bookmarks so you
              can track repos just the way you want.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1 pb-1">
            <a
              href="https://x.com/adityavijay01"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="X — @adityavijay01"
              className="inline-flex touch-manipulation items-center justify-center rounded-lg p-1.5 text-primary transition-colors hover:bg-primary/10 active:scale-[0.97]"
            >
              <XLogo weight="duotone" className="size-6" aria-hidden />
            </a>
            <a
              href="https://github.com/Adityavijayvargiya01"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub — Adityavijayvargiya01"
              className="inline-flex touch-manipulation items-center justify-center rounded-lg p-1.5 text-primary transition-colors hover:bg-primary/10 active:scale-[0.97]"
            >
              <GithubLogo weight="duotone" className="size-6" aria-hidden />
            </a>
          </div>
          <div className="flex shrink-0 items-center gap-3 py-3 text-foreground">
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

        <aside className="fixed top-6 bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] right-0 z-30 hidden w-[22rem] shrink-0 flex-col px-4 pb-3 max-lg:hidden lg:flex">
          <div className="flex-1 overflow-y-auto overscroll-contain">
            <SavedRepos {...savedReposProps} variant="sidebar" />
          </div>
        </aside>

        <div className="min-w-0 flex-1 px-4 pt-6 sm:px-6 lg:px-8">
          <div className="w-full min-w-0 max-w-3xl overflow-x-hidden">
            <div className="mb-8 flex flex-col gap-5 text-left lg:hidden">
              <h1 className="font-display font-extrabold text-4xl leading-snug tracking-tight text-balance">
                Github Changelogs But Better
              </h1>
              <p className="text-xs font-medium text-pretty leading-relaxed text-muted-foreground sm:text-sm">
                Many open-source projects skip a changelog page and publish
                release notes on GitHub instead. Introducing Releases, a fast,
                cached changelog viewer for any GitHub repository, with
                instant search, a clean release timeline, and bookmarks so you
                can track repos just the way you want.
              </p>
            </div>
            <section className="flex flex-col gap-8">
              {/* relative z-20: the .animate-rise fill creates stacking contexts on
                  every section, so without this the release timeline below paints
                  over the search dropdown (later DOM wins at equal z). */}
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
                  className="animate-rise flex flex-col lg:hidden"
                  style={{ animationDelay: "140ms" }}
                >
                  <SavedRepos {...savedReposProps} variant="strip" />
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
                              // Re-check overflow on click; if truncated, toggle.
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
