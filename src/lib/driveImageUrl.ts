/**
 * Extract a Google Drive file ID from common Drive share/view/thumbnail/CDN URLs.
 */
export function extractGoogleDriveFileId(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ""

  const pathMatch = trimmed.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i)
  if (pathMatch?.[1]) return pathMatch[1]

  const lh3Match = trimmed.match(/lh3\.googleusercontent\.com\/d\/([^/?#=]+)/i)
  if (lh3Match?.[1]) return lh3Match[1]

  try {
    const parsed = new URL(trimmed)
    const host = parsed.hostname.toLowerCase()
    if (host === "drive.google.com" || host.endsWith(".drive.google.com")) {
      return parsed.searchParams.get("id") || ""
    }
  } catch {
    return ""
  }

  return ""
}

/**
 * Normalize Google Drive file viewer URLs into direct embeddable thumbnail URLs
 * so <img> elements render properly. Non-Drive, data:, blob:, and already-direct
 * Drive image URLs are returned unchanged (trimmed).
 */
export function normalizeDriveImageUrl(url: string, size = "w1600"): string {
  const trimmed = url.trim()
  if (!trimmed) return ""

  if (/^(data:|blob:|\/)/i.test(trimmed)) return trimmed

  if (
    /^https?:\/\/(lh3\.googleusercontent\.com|drive\.google\.com\/thumbnail\b)/i.test(
      trimmed,
    )
  ) {
    return trimmed
  }

  const fileId = extractGoogleDriveFileId(trimmed)
  if (fileId) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=${encodeURIComponent(size)}`
  }

  return trimmed
}

/**
 * Build an ordered list of image URL candidates for reliable Drive rendering
 * with automatic fallback across lh3 CDN, Drive thumbnail, uc?export=view, and
 * an optional local fallbackSrc (e.g. blob: preview).
 */
export function getDriveImageCandidates(
  url: string,
  size = "w1600",
  fallbackSrc?: string,
): string[] {
  const trimmed = String(url || "").trim()
  const fallback = String(fallbackSrc || "").trim()

  if (!trimmed) {
    return fallback ? [fallback] : []
  }

  if (/^(data:|blob:|\/)/i.test(trimmed)) {
    return Array.from(new Set([trimmed, fallback].filter(Boolean)))
  }

  const fileId = extractGoogleDriveFileId(trimmed)
  if (fileId) {
    const encodedId = encodeURIComponent(fileId)
    const encodedSize = encodeURIComponent(size)
    return Array.from(
      new Set(
        [
          `https://lh3.googleusercontent.com/d/${encodedId}`,
          `https://lh3.googleusercontent.com/d/${encodedId}=${encodedSize}`,
          `https://drive.google.com/thumbnail?id=${encodedId}&sz=${encodedSize}`,
          `https://drive.google.com/uc?export=view&id=${encodedId}`,
          trimmed,
          fallback,
        ].filter(Boolean),
      ),
    )
  }

  return Array.from(new Set([trimmed, fallback].filter(Boolean)))
}
