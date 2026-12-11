import type { UserRole } from "../data/mockData.ts"
import type { KnowledgeComment, KnowledgeItemMeta } from "../types/knowledge.ts"

export interface KnowledgeActor {
  role?: UserRole | string
  personalEmail?: string
  teamsEmail?: string
  displayName?: string
}

export const UX_INTERNAL_ROLES: UserRole[] = ["Admin", "Design Owner", "Designer"]
export const ALL_ROLES: UserRole[] = ["Admin", "Design Owner", "Designer", "PO", "Business"]

function normalizeEmail(email?: string): string {
  return String(email || "").trim().toLowerCase()
}

export function getActorEmails(user?: KnowledgeActor | null): string[] {
  if (!user) return []
  return Array.from(
    new Set(
      [user.teamsEmail, user.personalEmail]
        .map(normalizeEmail)
        .filter(Boolean),
    ),
  )
}

export function isSameKnowledgeAuthor(
  user?: KnowledgeActor | null,
  item?: Pick<KnowledgeItemMeta, "authorEmail"> | null,
): boolean {
  if (!user || !item) return false
  const target = normalizeEmail(item.authorEmail)
  if (!target) return false
  return getActorEmails(user).includes(target)
}

export function canCreateKnowledge(role?: UserRole | string): boolean {
  if (!role) return false
  return UX_INTERNAL_ROLES.includes(role as UserRole)
}

export function canCommentOnKnowledge(
  role?: UserRole | string,
  item?: Pick<KnowledgeItemMeta, "commentsLocked" | "status"> | null,
): boolean {
  if (!role || !UX_INTERNAL_ROLES.includes(role as UserRole)) return false
  if (item?.commentsLocked) return false
  return true
}

export function canLockKnowledgeComments(role?: UserRole | string): boolean {
  return role === "Admin"
}

export function canEditKnowledgeItem(
  user?: KnowledgeActor | null,
  item?: Pick<KnowledgeItemMeta, "authorEmail" | "dashboardKey"> | null,
): boolean {
  if (!user || !item) return false
  if (user.role === "Admin") return true
  if (item.dashboardKey) return false
  return isSameKnowledgeAuthor(user, item)
}

export function canPinKnowledgeItem(
  user?: KnowledgeActor | null,
  item?: Pick<KnowledgeItemMeta, "authorEmail" | "dashboardKey"> | null,
): boolean {
  return canEditKnowledgeItem(user, item)
}

export function canReorderPinnedKnowledge(role?: UserRole | string): boolean {
  return role === "Admin"
}

export function canDeleteKnowledgeItem(
  user?: KnowledgeActor | null,
  item?: Pick<KnowledgeItemMeta, "authorEmail" | "dashboardKey"> | null,
): boolean {
  if (!user || !item || item.dashboardKey) return false
  return user.role === "Admin" || isSameKnowledgeAuthor(user, item)
}

export function canManageKnowledgeVisibility(
  user?: KnowledgeActor | null,
  item?: Pick<KnowledgeItemMeta, "authorEmail"> | null,
): boolean {
  if (!user || !item) return false
  return user.role === "Admin" || isSameKnowledgeAuthor(user, item)
}

export function canDeleteKnowledgeComment(
  user?: KnowledgeActor | null,
  comment?: Pick<KnowledgeComment, "authorEmail"> | null,
): boolean {
  if (!user || !comment) return false
  if (user.role === "Admin") return true
  const target = normalizeEmail(comment.authorEmail)
  return Boolean(target && getActorEmails(user).includes(target))
}

export function canViewKnowledgeItem(
  user?: KnowledgeActor | null,
  item?: Pick<KnowledgeItemMeta, "status" | "visibility" | "allowedRoles" | "authorEmail"> | null,
): boolean {
  if (!user || !item) return false
  const role = user.role as UserRole
  const isAuthor = isSameKnowledgeAuthor(user, item)

  if (item.status === "draft") {
    return role === "Admin" || isAuthor
  }

  if (role === "Admin") return true
  if (item.visibility === "all") return true
  if (item.visibility === "internal") {
    return UX_INTERNAL_ROLES.includes(role)
  }
  if (item.visibility === "custom") {
    const allowed = Array.isArray(item.allowedRoles) ? item.allowedRoles : []
    return allowed.includes(role) || isAuthor
  }

  return false
}
