import { NextResponse, type NextRequest } from "next/server"
import { parseRepoInput } from "@/lib/github-url"
import { GitHubError, getRepo, getReleases } from "@/lib/github"
import type { ApiErrorCode, ApiErrorPayload, ReleasesPage } from "@/lib/types"

export const dynamic = "force-dynamic"

function errorResponse(
  status: number,
  code: ApiErrorCode,
  error: string,
  resetAt?: string,
) {
  const payload: ApiErrorPayload = resetAt
    ? { error, code, resetAt }
    : { error, code }
  return NextResponse.json(payload, {
    status,
    headers: { "Cache-Control": "no-store" },
  })
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const parsed = parseRepoInput(params.get("repo") ?? "")
  if (!parsed) {
    return errorResponse(
      400,
      "invalid_input",
      "Enter a GitHub repository URL or an owner/repo reference.",
    )
  }

  const page = Math.max(1, Math.floor(Number(params.get("page")) || 1))
  const perPage = Math.min(
    100,
    Math.max(1, Math.floor(Number(params.get("per_page")) || 20)),
  )

  try {
    const [repo, releasesResult] = await Promise.all([
      getRepo(parsed.owner, parsed.repo),
      getReleases(parsed.owner, parsed.repo, page, perPage),
    ])

    const body: ReleasesPage = {
      repo,
      releases: releasesResult.releases,
      page,
      perPage,
      hasMore: releasesResult.hasMore,
    }
    return NextResponse.json(body, {
      headers: {
        "Cache-Control":
          "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
      },
    })
  } catch (cause) {
    if (cause instanceof GitHubError) {
      const status =
        cause.code === "not_found"
          ? 404
          : cause.code === "rate_limited"
            ? 429
            : 502
      return errorResponse(status, cause.code, cause.message, cause.resetAt)
    }
    return errorResponse(
      500,
      "server_error",
      "Something went wrong while fetching releases.",
    )
  }
}
