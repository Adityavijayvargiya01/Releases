import { formatRepoName } from "@/lib/github-url"
import type { Release, RepoInfo } from "@/lib/types"

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;")
}

export interface AtomEntry {
  repo: RepoInfo
  release: Release
}

export function buildAtomFeed({
  title,
  selfUrl,
  entries,
}: {
  title: string
  selfUrl: string
  entries: AtomEntry[]
}): string {
  const updated =
    entries[0]?.release.publishedAt ??
    entries[0]?.release.createdAt ??
    new Date().toISOString()

  const items = entries
    .map(({ repo, release }) => {
      const name = formatRepoName(repo)
      const headline = release.name?.trim() || release.tagName
      const published = release.publishedAt ?? release.createdAt
      const summary = (release.body ?? "").trim().slice(0, 280)
      return `  <entry>
    <id>${escapeXml(release.htmlUrl)}</id>
    <title>${escapeXml(`${name} ${release.tagName}: ${headline}`)}</title>
    <updated>${escapeXml(published)}</updated>
    <link href="${escapeXml(release.htmlUrl)}" rel="alternate" />
    <author><name>${escapeXml(release.author?.login ?? repo.owner)}</name></author>
    ${summary ? `<summary>${escapeXml(summary)}</summary>` : ""}
  </entry>`
    })
    .join("\n")

  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escapeXml(title)}</title>
  <id>${escapeXml(selfUrl)}</id>
  <updated>${escapeXml(updated)}</updated>
  <link href="${escapeXml(selfUrl)}" rel="self" />
${items}
</feed>
`
}
