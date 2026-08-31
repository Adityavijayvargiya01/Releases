import { NextResponse, type NextRequest } from "next/server"
import { buildAtomFeed, type AtomEntry } from "@/lib/atom-feed"
import { parseRepoInput } from "@/lib/github-url"
import { GitHubError, getRepo, getReleases } from "@/lib/github"

export const dynamic = "force-dynamic"

const MAX_REPOS = 24
const PER_REPO = 8
const MAX_ENTRIES = 40

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("repos") ?? ""
  const parsed = raw
    .split(",")
    .map((part) => parseRepoInput(part))
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, MAX_REPOS)

  if (parsed.length === 0) {
    return NextResponse.json(
      {
        error: "Pass a comma-separated list of owner/repo values as ?repos=",
        code: "invalid_input",
      },
      { status: 400 },
    )
  }

  const pages = await Promise.allSettled(
    parsed.map(async (repo) => {
      const [info, releases] = await Promise.all([
        getRepo(repo.owner, repo.repo),
        getReleases(repo.owner, repo.repo, 1, PER_REPO),
      ])
      return { info, releases: releases.releases }
    }),
  )

  const entries: AtomEntry[] = []
  for (const result of pages) {
    if (result.status !== "fulfilled") {
      if (result.reason instanceof GitHubError) continue
      continue
    }
    for (const release of result.value.releases) {
      if (release.isDraft) continue
      entries.push({ repo: result.value.info, release })
    }
  }

  entries.sort((a, b) => {
    const aTime = Date.parse(a.release.publishedAt ?? a.release.createdAt)
    const bTime = Date.parse(b.release.publishedAt ?? b.release.createdAt)
    return bTime - aTime
  })

  const selfUrl = new URL(request.url).toString()
  const xml = buildAtomFeed({
    title: "Releases · bookmarked repositories",
    selfUrl,
    entries: entries.slice(0, MAX_ENTRIES),
  })

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/atom+xml; charset=utf-8",
      "Cache-Control":
        "public, max-age=120, s-maxage=300, stale-while-revalidate=600",
    },
  })
}
