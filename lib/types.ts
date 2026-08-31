export interface GitHubAuthor {
  login: string
  avatarUrl: string
  htmlUrl: string
}

export interface ReleaseAsset {
  name: string
  size: number
  downloadUrl: string
}

export interface Release {
  id: number
  tagName: string
  name: string | null
  body: string | null
  htmlUrl: string
  publishedAt: string | null
  createdAt: string
  isPrerelease: boolean
  isDraft: boolean
  author: GitHubAuthor | null
  assets: ReleaseAsset[]
}

export interface RepoInfo {
  owner: string
  repo: string
  description: string | null
  stars: number
  htmlUrl: string
  ownerAvatarUrl: string
}

export interface ReleasesPage {
  repo: RepoInfo
  releases: Release[]
  page: number
  perPage: number
  hasMore: boolean
}

export interface UnseenRelease {
  id: number
  tagName: string
  name: string | null
  publishedAt: string | null
}

export interface SavedRepo {
  owner: string
  repo: string
  savedAt: number
  lastSeenReleaseId?: number
  lastNotifiedReleaseId?: number
  latestReleaseId?: number
  latestTagName?: string
  latestName?: string | null
  unreadCount?: number
  unseenReleases?: UnseenRelease[]
}

export type ApiErrorCode =
  | "invalid_input"
  | "not_found"
  | "rate_limited"
  | "network"
  | "server_error"

export interface ApiErrorPayload {
  error: string
  code: ApiErrorCode
  resetAt?: string
}

export interface RepoSearchResult {
  fullName: string
  owner: string
  repo: string
  description: string | null
  stars: number
  avatarUrl: string
}
