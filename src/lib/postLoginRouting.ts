export const VALID_PAGES = [
  "track",
  "overview",
  "create",
  "test",
  "compressor",
  "knowledge",
  "manage",
  "ia",
  "calendar",
  "aichat",
] as const

export type RoutablePage = (typeof VALID_PAGES)[number]

export function isPlannerLandingRole(role?: string | null): boolean {
  const normalized = (role || "").toLowerCase().trim()
  return (
    normalized === "designer" ||
    normalized === "design owner" ||
    normalized === "designer owner" ||
    normalized === "admin"
  )
}

export function parseHashRoute(rawHash: string): { page: RoutablePage | null; query: string } {
  const cleaned = (rawHash || "").replace(/^#/, "").trim()
  if (!cleaned) {
    return { page: null, query: "" }
  }

  const qIdx = cleaned.indexOf("?")
  const rawSegment = (qIdx >= 0 ? cleaned.slice(0, qIdx) : cleaned).toLowerCase().trim()
  const query = qIdx >= 0 ? cleaned.slice(qIdx) : ""

  let mapped = rawSegment
  if (mapped === "planner") mapped = "calendar"
  else if (mapped === "admin") mapped = "manage"

  if ((VALID_PAGES as readonly string[]).includes(mapped)) {
    return { page: mapped as RoutablePage, query }
  }

  return { page: null, query: "" }
}

export function resolveRoleDefaultPage(
  role: string | undefined,
  isPageAllowed: (page: RoutablePage) => boolean
): RoutablePage {
  const candidates: RoutablePage[] = isPlannerLandingRole(role)
    ? ["calendar", "overview", "track", "create"]
    : ["overview", "track", "create"]

  for (const candidate of candidates) {
    if (isPageAllowed(candidate)) {
      return candidate
    }
  }

  return "create"
}

export function resolvePostLoginRoute(params: {
  role?: string
  rawHash: string
  isPageAllowed: (page: RoutablePage) => boolean
}): { page: RoutablePage; hash: string; preservedDeepLink: boolean } {
  const parsed = parseHashRoute(params.rawHash)
  if (parsed.page) {
    const isAllowed =
      parsed.page === "manage"
        ? (params.role || "").trim() === "Admin" && params.isPageAllowed("manage")
        : params.isPageAllowed(parsed.page)

    if (isAllowed) {
      return {
        page: parsed.page,
        hash: `#${parsed.page}${parsed.query}`,
        preservedDeepLink: true,
      }
    }
  }

  const fallback = resolveRoleDefaultPage(params.role, params.isPageAllowed)
  return {
    page: fallback,
    hash: `#${fallback}`,
    preservedDeepLink: false,
  }
}

export function clearUrlHash(): void {
  if (typeof window !== "undefined" && window.location.hash) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search)
  }
}
