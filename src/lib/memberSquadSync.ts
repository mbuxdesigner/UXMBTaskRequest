export interface SyncableMember {
  id?: string
  name?: string
  displayName?: string
  role?: string
  squad?: string
  squads?: string[]
  products?: string[]
  [key: string]: any
}

export interface SyncableSquad {
  id?: string
  name: string
  productName?: string
  productId?: string
  product?: string
  product_name?: string
  products?: string[]
  leadPo?: string
  pos?: string[]
  leadBusiness?: string
  businesses?: string[]
  leadDesigner?: string
  designers?: string[]
  [key: string]: any
}

export interface SyncableProduct {
  id?: string
  name: string
  [key: string]: any
}

export type SquadRoleBucket = "pos" | "businesses" | "designers"

export const PLACEHOLDER_SQUADS = new Set<string>([
  "all squads",
  "chưa phân bổ",
  "chưa gán",
  "tất cả",
  "*",
])

export const PLACEHOLDER_PRODUCTS = new Set<string>([
  "toàn hàng",
  "chưa gán",
  "tất cả",
  "*",
])

/**
 * Normalize a member display name for comparison by stripping parenthetical suffixes,
 * collapsing internal whitespace, trimming, and lowercasing.
 */
export function normalizeMemberName(name?: string): string {
  if (!name) return ""
  return String(name)
    .replace(/\(.*?\)/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

/**
 * Exact equality on non-empty normalized names (prevents substring collisions).
 */
export function isExactNormalizedName(a?: string, b?: string): boolean {
  const cleanA = normalizeMemberName(a)
  const cleanB = normalizeMemberName(b)
  if (!cleanA || !cleanB) return false
  return cleanA === cleanB
}

/**
 * Exact normalized match or whole-word suffix match (e.g. "Lê Thị Thu Trang" matches "Trang",
 * while "An" does not falsely match "Nguyễn Hoàng Anh").
 */
export function isWordBoundaryNameMatch(a?: string, b?: string): boolean {
  const cleanA = normalizeMemberName(a)
  const cleanB = normalizeMemberName(b)
  if (!cleanA || !cleanB) return false
  if (cleanA === cleanB) return true
  if (cleanA.endsWith(" " + cleanB) || cleanB.endsWith(" " + cleanA)) return true
  return false
}

/**
 * Normalize an allocation list (array or comma/semicolon-separated string),
 * trimming, deduplicating case-insensitively while preserving first display spelling,
 * and stripping placeholder values.
 */
export function normalizeAllocationList(
  value?: string[] | string | null,
  placeholders?: Set<string>
): string[] {
  let rawItems: string[] = []
  if (Array.isArray(value)) {
    rawItems = value.map((v) => String(v ?? ""))
  } else if (typeof value === "string" && value.trim()) {
    rawItems = value.split(/[,;]+/)
  }

  const seen = new Set<string>()
  const result: string[] = []
  for (const item of rawItems) {
    const trimmed = item.replace(/\s+/g, " ").trim()
    if (!trimmed) continue
    const lower = trimmed.toLowerCase()
    if (placeholders && placeholders.has(lower)) continue
    if (seen.has(lower)) continue
    seen.add(lower)
    result.push(trimmed)
  }
  return result
}

function normalizeProductKey(name?: string): string {
  return String(name || "").replace(/\s+/g, " ").trim().toLowerCase()
}

/**
 * Check whether a squad belongs to a given product name (by productId, exact name,
 * squad.products[], or known MBBank product aliases).
 */
export function doesSquadBelongToProductName(
  sq: SyncableSquad,
  productName: string,
  products?: SyncableProduct[]
): boolean {
  if (!sq || !productName) return false
  const pName = normalizeProductKey(productName)
  if (!pName) return false

  // 1. Match via productId against products list
  if (sq.productId && Array.isArray(products)) {
    const matchedProd = products.find(
      (p) => p.id && p.id === sq.productId && normalizeProductKey(p.name) === pName
    )
    if (matchedProd) return true
  }

  // 2. Exact normalized product name match
  const sProd = normalizeProductKey(sq.productName || sq.product || sq.product_name)
  if (sProd && sProd === pName) return true

  // 3. Known MBBank product aliases
  if (pName.includes("app mb") && (sProd.includes("app mb") || sq.productId === "prod-1")) return true
  if (pName.includes("digi") && (sProd.includes("digi") || sq.productId === "prod-3")) return true
  if (
    (pName.includes("backoffice") || pName.includes("design system")) &&
    (sProd.includes("backoffice") || sProd.includes("design system") || sq.productId === "prod-4")
  ) {
    return true
  }
  if (pName.includes("baas") && (sProd.includes("baas") || sq.productId === "prod-1788765119809")) return true
  if (pName.includes("crm") && (sProd.includes("crm") || sq.productId === "prod-1788708686958")) return true

  // 4. Match via sq.products[]
  if (
    Array.isArray(sq.products) &&
    sq.products.some((p) => p && normalizeProductKey(p) === pName)
  ) {
    return true
  }

  return false
}

function getMemberRealSquads(member: SyncableMember): string[] {
  const fromArray = normalizeAllocationList(member.squads, PLACEHOLDER_SQUADS)
  if (fromArray.length > 0) return fromArray
  return normalizeAllocationList(member.squad, PLACEHOLDER_SQUADS)
}

/**
 * Determine whether a member's allocation targets a specific squad,
 * disambiguating duplicate squad names across different products when possible.
 */
export function doesMemberAllocateToSquad(
  member: SyncableMember,
  sq: SyncableSquad,
  allSquads: SyncableSquad[],
  products?: SyncableProduct[]
): boolean {
  if (!member || !sq || !sq.name) return false
  const sqNameLower = sq.name.replace(/\s+/g, " ").trim().toLowerCase()
  if (!sqNameLower) return false

  const realSquads = getMemberRealSquads(member)
  const hasSquadName = realSquads.some((s) => s.toLowerCase() === sqNameLower)
  if (!hasSquadName) return false

  const sameNameCount = allSquads.filter(
    (other) => other && other.name && other.name.replace(/\s+/g, " ").trim().toLowerCase() === sqNameLower
  ).length

  if (sameNameCount <= 1) return true

  const memberProducts = normalizeAllocationList(member.products, PLACEHOLDER_PRODUCTS)
  if (memberProducts.length === 0) return true

  return memberProducts.some((p) => doesSquadBelongToProductName(sq, p, products))
}

/**
 * Map a member's role to the corresponding squad member bucket (case-insensitive).
 */
export function getSquadRoleBucket(role?: string): SquadRoleBucket {
  const r = String(role || "").trim().toLowerCase()
  if (r === "po" || r.includes("product owner")) return "pos"
  if (r === "business" || r === "biz" || r.includes("nghiệp vụ")) return "businesses"
  return "designers"
}

/**
 * Ensure `designers`, `pos`, and `businesses` arrays exist on a squad,
 * falling back to `leadDesigner`, `leadPo`, and `leadBusiness`.
 */
export function normalizeSquadRoleArrays<T extends SyncableSquad>(sq: T): T {
  const designers =
    Array.isArray(sq.designers) && sq.designers.length > 0
      ? [...sq.designers]
      : sq.leadDesigner && sq.leadDesigner.trim()
      ? [sq.leadDesigner.trim()]
      : []

  const pos =
    Array.isArray(sq.pos) && sq.pos.length > 0
      ? [...sq.pos]
      : sq.leadPo && sq.leadPo.trim()
      ? [sq.leadPo.trim()]
      : []

  const businesses =
    Array.isArray(sq.businesses) && sq.businesses.length > 0
      ? [...sq.businesses]
      : sq.leadBusiness && sq.leadBusiness.trim()
      ? [sq.leadBusiness.trim()]
      : []

  return {
    ...sq,
    designers,
    leadDesigner: designers[0] || "",
    pos,
    leadPo: pos[0] || "",
    businesses,
    leadBusiness: businesses[0] || "",
  }
}

function removeNameFromList(list: string[], targets: string[]): string[] {
  return list.filter((item) => !targets.some((t) => isExactNormalizedName(item, t)))
}

function withRefreshedLeads<T extends SyncableSquad>(
  sq: T,
  designers: string[],
  pos: string[],
  businesses: string[]
): T {
  return {
    ...sq,
    designers,
    leadDesigner: designers[0] || "",
    pos,
    leadPo: pos[0] || "",
    businesses,
    leadBusiness: businesses[0] || "",
  }
}

/**
 * Project a member's allocation onto the list of squads.
 * - `add`: appends member to target squads' role bucket (idempotent, preserves existing squad members).
 * - `replace`: updates member's name/role/squads across all squads (removes from unselected squads or old role buckets).
 * - `remove`: removes member from all role buckets across all squads.
 */
export function applyMemberAllocationToSquads<T extends SyncableSquad>(
  squads: T[],
  member: SyncableMember,
  options?: {
    mode?: "add" | "replace" | "remove"
    previousName?: string
    previousRole?: string
    products?: SyncableProduct[]
  }
): T[] {
  const cleanName = (member?.name || member?.displayName || "").trim()
  const prevName = (options?.previousName || "").trim()
  const mode = options?.mode || "add"
  const namesToMatch = Array.from(new Set([cleanName, prevName].filter(Boolean)))

  if (namesToMatch.length === 0) {
    return squads.map(normalizeSquadRoleArrays)
  }

  const normalizedSquads = squads.map(normalizeSquadRoleArrays)
  const targetBucket = getSquadRoleBucket(member.role)

  return normalizedSquads.map((sq) => {
    let designers = [...(sq.designers || [])]
    let pos = [...(sq.pos || [])]
    let businesses = [...(sq.businesses || [])]

    if (mode === "remove") {
      designers = removeNameFromList(designers, namesToMatch)
      pos = removeNameFromList(pos, namesToMatch)
      businesses = removeNameFromList(businesses, namesToMatch)
      return withRefreshedLeads(sq, designers, pos, businesses)
    }

    const isAllocated = cleanName
      ? doesMemberAllocateToSquad(member, sq, normalizedSquads, options?.products)
      : false

    if (mode === "add") {
      if (!isAllocated || !cleanName) return sq
      if (targetBucket === "pos") {
        if (!pos.some((n) => isExactNormalizedName(n, cleanName))) pos.push(cleanName)
      } else if (targetBucket === "businesses") {
        if (!businesses.some((n) => isExactNormalizedName(n, cleanName))) businesses.push(cleanName)
      } else {
        if (!designers.some((n) => isExactNormalizedName(n, cleanName))) designers.push(cleanName)
      }
      return withRefreshedLeads(sq, designers, pos, businesses)
    }

    // mode === "replace"
    const updateBucket = (list: string[], isTargetBucket: boolean): string[] => {
      if (!isTargetBucket || !isAllocated) {
        return removeNameFromList(list, namesToMatch)
      }
      if (!cleanName) return list
      let replaced = false
      const updated = list.map((item) => {
        if (namesToMatch.some((t) => isExactNormalizedName(item, t))) {
          replaced = true
          return cleanName
        }
        return item
      })
      // Deduplicate in case both old and new name were present
      const deduped: string[] = []
      for (const item of updated) {
        if (!deduped.some((d) => isExactNormalizedName(d, item))) {
          deduped.push(item)
        }
      }
      if (!replaced) {
        deduped.push(cleanName)
      }
      return deduped
    }

    designers = updateBucket(designers, targetBucket === "designers")
    pos = updateBucket(pos, targetBucket === "pos")
    businesses = updateBucket(businesses, targetBucket === "businesses")

    return withRefreshedLeads(sq, designers, pos, businesses)
  })
}

/**
 * Project all members' configured squads & products onto the squads list.
 * Preserves existing squad members while adding any missing allocations from `members`.
 */
export function syncSquadsWithMembers<T extends SyncableSquad>(
  squads: T[],
  members: SyncableMember[],
  products?: SyncableProduct[]
): T[] {
  let current = squads.map(normalizeSquadRoleArrays)
  for (const member of members) {
    if (!member || !(member.name || member.displayName || "").trim()) continue
    current = applyMemberAllocationToSquads(current, member, {
      mode: "add",
      products,
    })
  }
  return current
}

function getSquadBucketMembers(sq: SyncableSquad | null | undefined, role?: string): string[] {
  if (!sq) return []
  const norm = normalizeSquadRoleArrays(sq)
  const bucket = getSquadRoleBucket(role)
  if (bucket === "pos") return norm.pos || []
  if (bucket === "businesses") return norm.businesses || []
  return norm.designers || []
}

function isMemberInSquad(sq: SyncableSquad | null | undefined, member: SyncableMember): boolean {
  if (!sq) return false
  const norm = normalizeSquadRoleArrays(sq)
  const memName = (member.name || member.displayName || "").trim()
  if (!memName) return false

  const inPos = (norm.pos || []).some((n) => isWordBoundaryNameMatch(n, memName))
  const inBiz = (norm.businesses || []).some((n) => isWordBoundaryNameMatch(n, memName))
  const inDes = (norm.designers || []).some((n) => isWordBoundaryNameMatch(n, memName))

  const bucket = getSquadRoleBucket(member.role)
  const roleLower = String(member.role || "").trim().toLowerCase()
  if (bucket === "pos") return inPos
  if (bucket === "businesses") return inBiz
  if (roleLower === "designer") return inDes
  return inPos || inBiz || inDes
}

/**
 * Reconcile members' `squads`, `squad`, and `products` after editing or deleting a squad
 * so explicitly removed members are not resurrected on subsequent two-way syncs.
 */
export function reconcileMembersAfterSquadEdit<M extends SyncableMember>(
  members: M[],
  updatedSquads: SyncableSquad[],
  previousSquad?: SyncableSquad | null,
  nextSquad?: SyncableSquad | null
): M[] {
  if (!previousSquad) return members

  const prevName = (previousSquad.name || "").trim()
  const nextName = (nextSquad?.name || "").trim()
  const isRenamed = Boolean(nextSquad && prevName && nextName && prevName.toLowerCase() !== nextName.toLowerCase())

  return members.map((mem) => {
    const memName = (mem.name || mem.displayName || "").trim()
    if (!memName) return mem

    const wasInPrev = isMemberInSquad(previousSquad, mem)
    const isInNext = nextSquad ? isMemberInSquad(nextSquad, mem) : false
    const currentRealSquads = getMemberRealSquads(mem)

    let nextSquadNames = [...currentRealSquads]

    if (isRenamed && isInNext) {
      nextSquadNames = nextSquadNames.map((s) =>
        s.toLowerCase() === prevName.toLowerCase() ? nextName : s
      )
    } else if (wasInPrev && !isInNext) {
      // Check if member is still assigned to another squad in updatedSquads with the same name
      const stillInSameNamedSquad = updatedSquads.some(
        (sq) =>
          sq.name &&
          sq.name.trim().toLowerCase() === prevName.toLowerCase() &&
          isMemberInSquad(sq, mem)
      )
      if (!stillInSameNamedSquad) {
        nextSquadNames = nextSquadNames.filter((s) => s.toLowerCase() !== prevName.toLowerCase())
      }
    } else {
      return mem
    }

    // Deduplicate
    nextSquadNames = normalizeAllocationList(nextSquadNames, PLACEHOLDER_SQUADS)

    if (nextSquadNames.length > 0) {
      // Recompute products from remaining squads that match member's remaining squad names
      const derivedProds = updatedSquads
        .filter(
          (sq) =>
            sq.productName &&
            nextSquadNames.some((s) => s.toLowerCase() === (sq.name || "").trim().toLowerCase()) &&
            (isMemberInSquad(sq, mem) ||
              getSquadBucketMembers(sq, mem.role).length === 0 ||
              nextSquadNames.includes(sq.name))
        )
        .map((sq) => sq.productName as string)

      const existingProds = normalizeAllocationList(mem.products, PLACEHOLDER_PRODUCTS)
      // If member was removed from prev squad, filter out previousSquad's product unless another remaining squad uses it
      const prevProdLower = (previousSquad.productName || "").trim().toLowerCase()
      const keptExistingProds =
        wasInPrev && !isInNext && prevProdLower
          ? existingProds.filter((p) => {
              if (p.toLowerCase() !== prevProdLower) return true
              return updatedSquads.some(
                (sq) =>
                  (sq.productName || "").trim().toLowerCase() === prevProdLower &&
                  nextSquadNames.some((s) => s.toLowerCase() === (sq.name || "").trim().toLowerCase())
              )
            })
          : existingProds

      const combinedProds = normalizeAllocationList(
        [...derivedProds, ...keptExistingProds],
        PLACEHOLDER_PRODUCTS
      )

      return {
        ...mem,
        squads: nextSquadNames,
        squad: nextSquadNames[0],
        products: combinedProds.length > 0 ? combinedProds : ["App MBBank"],
      }
    }

    const isAllRole = mem.role === "Admin" || mem.role === "Design Owner"
    return {
      ...mem,
      squads: [isAllRole ? "All Squads" : "Chưa phân bổ"],
      squad: isAllRole ? "All Squads" : "Chưa phân bổ",
      products: [isAllRole ? "Toàn hàng" : "Chưa gán"],
    }
  })
}
