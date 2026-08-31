"use client"

import Image from "next/image"

import { formatRelativeTime } from "@/lib/format"
import { formatRepoName } from "@/lib/github-url"
import type { SavedRepo, UnseenRelease } from "@/lib/types"

export interface LatestChange extends UnseenRelease {
  owner: string
  repo: string
}

export function collectLatestChanges(repos: SavedRepo[], limit = 8): LatestChange[] {
  const items: LatestChange[] = []
  for (const saved of repos) {
    for (const release of saved.unseenReleases ?? []) {
      items.push({
        ...release,
        owner: saved.owner,
        repo: saved.repo,
      })
    }
  }
  items.sort((a, b) => {
    const aTime = Date.parse(a.publishedAt ?? "")
    const bTime = Date.parse(b.publishedAt ?? "")
    return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0)
  })
  return items.slice(0, limit)
}

export function LatestChanges({
  changes,
  onOpen,
}: {
  changes: LatestChange[]
  onOpen: (owner: string, repo: string) => void
}) {
  return (
    <section aria-label="Latest changes" className="flex flex-col gap-0.5">
      <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        Latest changes
      </p>
      {changes.length === 0 ? (
        <p className="px-3 pb-3 text-xs leading-relaxed text-muted-foreground">
          Caught up. Nothing new since you last opened a bookmarked repo.
        </p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {changes.map((change) => {
            const repoName = formatRepoName(change)
            const title = change.name?.trim() || change.tagName
            const when = change.publishedAt
              ? formatRelativeTime(change.publishedAt)
              : ""
            return (
              <li key={`${repoName}:${change.id}`}>
                <button
                  type="button"
                  onClick={() => onOpen(change.owner, change.repo)}
                  className="flex w-full min-w-0 items-start gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <Image
                    src={`https://github.com/${change.owner}.png`}
                    alt=""
                    width={20}
                    height={20}
                    className="mt-0.5 size-5 shrink-0 rounded-full"
                    unoptimized
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-jakarta text-xs font-medium">
                      {repoName}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {change.tagName}
                      {title !== change.tagName ? ` · ${title}` : ""}
                    </span>
                    {when ? (
                      <span className="mt-0.5 block text-[10px] text-muted-foreground/80">
                        {when}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
