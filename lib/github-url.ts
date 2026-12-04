export interface ParsedRepo {
  owner: string
  repo: string
}

// GitHub username rules: max 39 chars, alphanumeric and single hyphens,
// cannot start or end with a hyphen.
const OWNER_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/

// Repository names allow alphanumerics, dots, hyphens and underscores.
const REPO_RE = /^[a-zA-Z0-9._-]{1,100}$/

const GITHUB_URL_RE = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^\s?#]+)/i
const SHORTHAND_RE = /^[a-zA-Z0-9][a-zA-Z0-9-]*\/[^\s/]+(?:\/[^\s/]*)*$/

/**
 * Accepts a GitHub repository URL ("https://github.com/owner/repo", with
 * optional .git suffix or extra path segments) or an "owner/repo" shorthand.
 * Returns null when the input cannot be a public repository reference.
 */
export function parseRepoInput(raw: string): ParsedRepo | null {
  const input = raw?.trim()
  if (!input) return null

  let segments: string[]
  const urlMatch = input.match(GITHUB_URL_RE)
  if (urlMatch) {
    segments = urlMatch[1].split("/")
  } else if (input.includes("://") || input.includes(" ") || input.includes("?")) {
    return null
  } else if (SHORTHAND_RE.test(input)) {
    segments = input.split("/")
  } else {
    return null
  }

  if (segments.length < 2) return null
  const owner = segments[0]
  let repo = segments[1]
  if (repo.endsWith(".git")) {
    repo = repo.slice(0, -4)
  }
  if (!OWNER_RE.test(owner) || !REPO_RE.test(repo) || repo === "." || repo === "..") {
    return null
  }
  return { owner, repo }
}

export function formatRepoName({ owner, repo }: ParsedRepo): string {
  return `${owner}/${repo}`
}

export function repoReleasesUrl({ owner, repo }: ParsedRepo): string {
  return `https://github.com/${owner}/${repo}/releases`
}

export function repoCompareKey({ owner, repo }: ParsedRepo): string {
  return `${owner}/${repo}`.toLowerCase()
}

/**
 * Request a right-sized avatar from GitHub's CDN instead of the default
 * 460×460 image (cuts avatar transfer size by ~95% for small thumbnails).
 */
export function sizedAvatarUrl(url: string, size: number): string {
  if (!url) return url
  try {
    const parsed = new URL(url)
    if (parsed.hostname === "avatars.githubusercontent.com") {
      parsed.searchParams.set("s", String(size))
      return parsed.toString()
    }
    if (
      (parsed.hostname === "github.com" || parsed.hostname === "www.github.com") &&
      parsed.pathname.endsWith(".png")
    ) {
      parsed.searchParams.set("size", String(size))
      return parsed.toString()
    }
  } catch {
    // Return original URL if it isn't an absolute URL.
  }
  return url
}

export function ownerAvatarUrl(owner: string, size = 40): string {
  return `https://github.com/${owner}.png?size=${size}`
}
