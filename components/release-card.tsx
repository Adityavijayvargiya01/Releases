"use client"

import { memo, useRef, useState } from "react"
import dynamic from "next/dynamic"
import Image from "next/image"
import {
  CalendarBlank,
  CaretDown,
  DownloadSimple,
  GithubLogo,
} from "@phosphor-icons/react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatDate, formatRelativeTime } from "@/lib/format"
import { sizedAvatarUrl } from "@/lib/github-url"
import { cn } from "@/lib/utils"
import type { Release, RepoInfo } from "@/lib/types"

const ReleaseNotes = dynamic(
  () => import("@/components/release-notes").then((m) => m.ReleaseNotes),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-col gap-2 py-1" aria-hidden>
        <div className="h-3 w-full rounded bg-muted/70" />
        <div className="h-3 w-5/6 rounded bg-muted/70" />
        <div className="h-3 w-2/3 rounded bg-muted/70" />
      </div>
    ),
  },
)

let releaseNotesPreloaded = false
export function preloadReleaseNotes() {
  if (releaseNotesPreloaded) return
  releaseNotesPreloaded = true
  void import("@/components/release-notes")
}

const COLLAPSED_MAX_HEIGHT = 264

function hasMoreThanLines(text: string, limit: number): boolean {
  let count = 1
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      count += 1
      if (count > limit) return true
    }
  }
  return false
}

export const ReleaseCard = memo(function ReleaseCard({
  release,
  isLatest,
  index,
  repo,
  onOpenRepo,
  isNew = false,
}: {
  release: Release
  isLatest: boolean
  index: number
  /** Renders a chip linking back to the repo. */
  repo?: RepoInfo
  onOpenRepo?: (owner: string, repo: string) => void
  /** Released after the viewer's last visit. */
  isNew?: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)

  const body = release.body?.trim() ?? ""
  const isLong =
    body.length > 720 || hasMoreThanLines(body, 24) || body.includes("![")
  const showToggle = isLong || body.includes("<!-- more -->")

  const title = release.name?.trim() || release.tagName
  const dateIso = release.publishedAt ?? release.createdAt

  return (
    <article
      className="animate-rise"
      style={{
        animationDelay: `${Math.min(index, 8) * 40}ms`,
        ...(index >= 3
          ? {
              contentVisibility: "auto",
              containIntrinsicSize: "auto 320px",
            }
          : null),
      }}
      aria-label={`${title}${isLatest ? " (latest release)" : ""}`}
    >
      <div className="rounded-4xl bg-card text-card-foreground shadow-md ring-1 ring-foreground/5 transition-shadow duration-200 ease-[var(--ease-out)] [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-lg">
        <div className="flex flex-col gap-3 p-5 sm:p-6">
          <div className="relative flex flex-wrap items-start justify-between gap-x-2 gap-y-2 pr-10 sm:gap-x-4 sm:pr-0">
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {repo && onOpenRepo ? (
                  <button
                    type="button"
                    onClick={() => onOpenRepo(repo.owner, repo.repo)}
                    title={`Open ${repo.owner}/${repo.repo}`}
                    className="mr-1 inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full bg-muted py-0.5 pr-2 pl-0.5 text-xs font-medium transition-colors hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <Image
                      src={sizedAvatarUrl(repo.ownerAvatarUrl, 40)}
                      alt=""
                      width={18}
                      height={18}
                      className="size-[18px] shrink-0 rounded-full"
                      unoptimized
                    />
                    <span className="truncate font-jakarta text-[11px]">
                      {repo.owner}/{repo.repo}
                    </span>
                  </button>
                ) : null}
                <h3 className="min-w-0 max-w-full truncate font-heading text-base font-semibold tracking-tight">
                  {title}
                </h3>
                {isNew ? <Badge>New</Badge> : null}
                {isLatest ? (
                  <Badge variant="secondary">Latest</Badge>
                ) : null}
                {release.isPrerelease ? (
                  <Badge variant="secondary">Pre-release</Badge>
                ) : null}
                {release.isDraft ? (
                  <Badge variant="outline">Draft</Badge>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span
                  className="inline-flex items-center gap-1.5"
                  title={formatDate(dateIso)}
                >
                  <CalendarBlank className="size-3.5" aria-hidden />
                  <time dateTime={dateIso}>{formatRelativeTime(dateIso)}</time>
                </span>
                {release.assets.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5">
                    <DownloadSimple className="size-3.5" aria-hidden />
                    {release.assets.length}{" "}
                    {release.assets.length === 1 ? "asset" : "assets"}
                  </span>
                ) : null}
                {release.author ? (
                  <a
                    href={release.author.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
                  >
                    <Image
                      src={sizedAvatarUrl(release.author.avatarUrl, 40)}
                      alt=""
                      width={16}
                      height={16}
                      className="size-4 rounded-full"
                      unoptimized
                    />
                    {release.author.login}
                  </a>
                ) : null}
              </div>
            </div>
            <a
              href={release.htmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="absolute top-0 right-0 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:static sm:size-8"
              aria-label={`View release ${title} on GitHub`}
            >
              <GithubLogo weight="fill" className="size-4" aria-hidden />
            </a>
          </div>

          {body ? (
            <div className="relative">
              <div
                ref={bodyRef}
                className={cn(
                  "overflow-hidden transition-[max-height] duration-500 ease-out",
                  !expanded && isLong && "max-h-(--collapsed-max)",
                )}
                style={
                  { "--collapsed-max": `${COLLAPSED_MAX_HEIGHT}px` } as React.CSSProperties
                }
              >
                <ReleaseNotes source={body} />
              </div>
              {!expanded && isLong ? (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card to-transparent" />
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground italic">
              No release notes provided.
            </p>
          )}

          {showToggle && body ? (
            <Button
              variant="ghost"
              size="sm"
              className="self-start text-muted-foreground"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? "Show less" : "Read full notes"}
              <CaretDown
                data-icon="inline-end"
                className={cn(
                  "size-3.5 transition-transform duration-300",
                  expanded && "rotate-180",
                )}
                aria-hidden
              />
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  )
})
