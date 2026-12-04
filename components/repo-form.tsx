"use client"

import {
  memo,
  useEffect,
  useId,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react"
import Image from "next/image"
import { ArrowRight, MagnifyingGlass, Star } from "@phosphor-icons/react"

import { preloadReleaseNotes } from "@/components/release-card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { parseRepoInput, sizedAvatarUrl } from "@/lib/github-url"
import { formatCompactNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { RepoSearchResult } from "@/lib/types"

const EXAMPLES = ["vercel/next.js", "anomalyco/opencode", "imputnet/helium", "anthropics/claude-code"]

const SEARCH_DEBOUNCE_MS = 300
const MIN_QUERY_LENGTH = 2
const SEARCH_CACHE_TTL_MS = 2 * 60 * 1000

// Repeat queries within the TTL never leave the browser.
const searchCache = new Map<string, { results: RepoSearchResult[]; storedAt: number }>()

function rememberSearch(query: string, results: RepoSearchResult[]) {
  searchCache.set(query, { results, storedAt: Date.now() })
  if (searchCache.size > 30) {
    const oldest = searchCache.keys().next().value
    if (oldest) searchCache.delete(oldest)
  }
}

type SearchStatus = "idle" | "loading" | "done" | "error"

export const RepoForm = memo(function RepoForm({
  value,
  onChange,
  onSubmit,
  loading,
  invalid,
}: {
  value: string
  onChange: (value: string) => void
  onSubmit: (value: string) => void
  loading: boolean
  invalid: boolean
}) {
  const [results, setResults] = useState<RepoSearchResult[]>([])
  const [searchStatus, setSearchStatus] = useState<SearchStatus>("idle")
  const [searchError, setSearchError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const listboxId = useId()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = parseRepoInput(value)
    if (!parsed) return
    onSubmit(`${parsed.owner}/${parsed.repo}`)
  }

  // Debounced repository search. A parseable GitHub URL / owner-repo
  // reference skips the search entirely — the button handles it directly.
  useEffect(() => {
    const query = value.trim()
    const controller = new AbortController()
    const timer = setTimeout(() => {
      if (query.length < MIN_QUERY_LENGTH || parseRepoInput(query)) {
        setResults([])
        setSearchStatus("idle")
        setSearchError(null)
        setOpen(false)
        setActiveIndex(-1)
        return
      }

      const cached = searchCache.get(query)
      if (cached && Date.now() - cached.storedAt < SEARCH_CACHE_TTL_MS) {
        setResults(cached.results)
        setSearchStatus("done")
        setSearchError(null)
        setActiveIndex(cached.results.length > 0 ? 0 : -1)
        setOpen(true)
        return
      }

      void (async () => {
        setSearchStatus("loading")
        setOpen(true)
        try {
          const response = await fetch(
            `/api/search?q=${encodeURIComponent(query)}`,
            { signal: controller.signal },
          )
          const payload: unknown = await response.json()
          if (!response.ok) {
            const message =
              typeof payload === "object" &&
              payload !== null &&
              "error" in payload &&
              typeof (payload as { error: unknown }).error === "string"
                ? (payload as { error: string }).error
                : "Repository search is unavailable right now."
            setResults([])
            setSearchStatus("error")
            setSearchError(message)
            setActiveIndex(-1)
            return
          }
          const next = (payload as { results?: RepoSearchResult[] }).results ?? []
          setResults(next)
          setSearchStatus("done")
          setSearchError(null)
          setActiveIndex(next.length > 0 ? 0 : -1)
          rememberSearch(query, next)
        } catch {
          if (controller.signal.aborted) return
          setResults([])
          setSearchStatus("error")
          setSearchError("Could not search just now — check your connection.")
          setActiveIndex(-1)
        }
      })()
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [value])

  function selectResult(result: RepoSearchResult) {
    setOpen(false)
    setActiveIndex(-1)
    onChange(result.fullName)
    onSubmit(result.fullName)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open || results.length === 0) return
    if (event.key === "ArrowDown") {
      event.preventDefault()
      setActiveIndex((index) => Math.min(index + 1, results.length - 1))
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault()
      selectResult(results[activeIndex])
    } else if (event.key === "Escape") {
      setOpen(false)
    }
  }

  const showDropdown =
    open && (searchStatus === "loading" || searchStatus === "error" || searchStatus === "done")

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <MagnifyingGlass
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Search repos or paste a github.com link"
            aria-label="Search GitHub repositories or paste a repository URL"
            aria-invalid={invalid}
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls={showDropdown ? listboxId : undefined}
            aria-activedescendant={
              activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined
            }
            aria-autocomplete="list"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            className="h-11 rounded-2xl border-border bg-card pl-10 text-sm shadow-sm focus-visible:border-primary focus-visible:ring-primary/20"
            onKeyDown={handleKeyDown}
            onBlur={() => {
              // Delay so option mousedown→click can win over the blur.
              setTimeout(() => setOpen(false), 120)
            }}
            onFocus={() => {
              if (searchStatus === "done" && results.length > 0) setOpen(true)
            }}
          />
          {showDropdown ? (
            <div
              className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/5"
              onMouseDown={(event) => event.preventDefault()}
            >
              {searchStatus === "loading" ? (
                <p className="px-4 py-3 text-xs text-muted-foreground">
                  Searching repositories…
                </p>
              ) : null}
              {searchStatus === "error" ? (
                <p className="px-4 py-3 text-xs text-destructive">
                  {searchError ?? "Repository search is unavailable."}
                </p>
              ) : null}
              {searchStatus === "done" && results.length === 0 ? (
                <p className="px-4 py-3 text-xs text-muted-foreground">
                  No repositories match “{value.trim()}”.
                </p>
              ) : null}
              {results.length > 0 ? (
                <ul
                  id={listboxId}
                  role="listbox"
                  aria-label="Repository search results"
                  className="max-h-80 overflow-y-auto p-1.5"
                >
                  {results.map((result, index) => (
                    <li
                      key={result.fullName}
                      id={`${listboxId}-${index}`}
                      role="option"
                      aria-selected={index === activeIndex}
                    >
                      <button
                        type="button"
                        onPointerEnter={preloadReleaseNotes}
                        onClick={() => selectResult(result)}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors duration-150",
                          index === activeIndex
                            ? "bg-accent"
                            : "hover:bg-accent/60",
                        )}
                      >
                        <Image
                          src={sizedAvatarUrl(result.avatarUrl, 64)}
                          alt=""
                          width={28}
                          height={28}
                          className="size-7 shrink-0 rounded-full ring-1 ring-foreground/10"
                          unoptimized
                        />
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate font-jakarta text-xs font-semibold">
                            {result.fullName}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
                            {result.description ?? "No description"}
                          </span>
                        </span>
                        <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                          <Star weight="fill" className="size-3.5" aria-hidden />
                          {formatCompactNumber(result.stars)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
        <Button
          type="submit"
          disabled={!canSubmit(value, loading)}
          className="h-11 w-full rounded-2xl px-5 sm:w-auto"
        >
          View releases
          <ArrowRight data-icon="inline-end" aria-hidden />
        </Button>
      </form>
      <div className="flex flex-wrap items-center gap-1.5">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            disabled={loading}
            onPointerEnter={preloadReleaseNotes}
            onFocus={preloadReleaseNotes}
            onClick={() => {
              onChange(example)
              onSubmit(example)
            }}
            className={cn(
              "min-h-9 rounded-full border border-border bg-card px-2.5 py-1.5 font-jakarta text-xs text-muted-foreground sm:min-h-7 sm:py-1",
              "transition-colors duration-200 hover:border-foreground/25 hover:text-foreground",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              "disabled:pointer-events-none disabled:opacity-50",
            )}
          >
            {example}
          </button>
        ))}
      </div>
    </div>
  )
})

function canSubmit(value: string, loading: boolean): boolean {
  return parseRepoInput(value) !== null && !loading
}
