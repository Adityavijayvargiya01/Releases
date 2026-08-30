import { NextResponse, type NextRequest } from "next/server"
import { GitHubError, searchRepositories } from "@/lib/github"
import type { RepoSearchResult } from "@/lib/types"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") ?? "").trim()
  if (query.length < 2) {
    return NextResponse.json({ results: [] })
  }

  try {
    const results = await searchRepositories(query.slice(0, 200))
    const body: { results: RepoSearchResult[] } = { results }
    return NextResponse.json(body, {
      headers: {
        "Cache-Control": "public, max-age=30, s-maxage=120, stale-while-revalidate=600",
      },
    })
  } catch (cause) {
    if (cause instanceof GitHubError) {
      const status = cause.code === "rate_limited" ? 429 : 502
      return NextResponse.json(
        { error: cause.message, code: cause.code },
        { status, headers: { "Cache-Control": "no-store" } },
      )
    }
    return NextResponse.json(
      { error: "Repository search failed.", code: "server_error" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    )
  }
}
