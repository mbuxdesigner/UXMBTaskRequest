import { getGoogleSheetConfig, resolveApiUrl } from "@/config/googleSheetConfig"
import { getStoredSession, handleSessionExpired, type UserSession } from "./otpAuthService"
import {
  SEED_UX_ARTIFACTS,
  formatFileSize,
  getStoredArtifacts,
  saveStoredArtifacts,
  type UXArtifact,
} from "./aiArtifactsService"
import { syncMasterDataToSheet } from "./googleSheetService"
import { KNOWLEDGE_DASHBOARDS } from "@/components/knowledge/dashboards/registry"
import { CANVAS_TEMPLATES } from "@/components/knowledge/canvas/canvasConfig"
import { canViewKnowledgeItem } from "@/lib/knowledgePermissions"
import type {
  KnowledgeComment,
  KnowledgeItem,
  KnowledgeItemMeta,
} from "@/types/knowledge"

const STORAGE_INDEX_KEY = "ux_mb_knowledge_index_v1"
const STORAGE_ITEM_PREFIX = "ux_mb_knowledge_item_v1_"
const STORAGE_DELETED_KEY = "ux_mb_knowledge_deleted_v1"

const SEED_TITLE_BY_ARTIFACT_ID: Record<string, string> = {
  "art-quy-trinh-7-khau": "Quy trình 7 khâu UX MBBank",
  "art-design-handoff-spec": "Tiêu chuẩn Design Handoff cho Dev & PO",
  "art-sla-po-pending": "Chính sách SLA & Cơ chế PO Pending",
  "art-design-system-tokens": "MBBank Design System v3.0 Tokens",
}

const EDITORIAL_COVERS = [
  "https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1531403009284-440f080d1e12?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=1200&q=80",
]

const SEED_COVER_BY_ID: Record<string, string> = {
  "kb-dash-ux-performance": EDITORIAL_COVERS[3],
  "kb-canvas-product-discovery": EDITORIAL_COVERS[5],
  "kb-art-quy-trinh-7-khau": EDITORIAL_COVERS[0],
  "kb-art-design-handoff-spec": EDITORIAL_COVERS[1],
  "kb-art-sla-po-pending": EDITORIAL_COVERS[2],
  "kb-art-design-system-tokens": EDITORIAL_COVERS[4],
}

export function getDefaultKnowledgeCover(
  item: Pick<KnowledgeItemMeta, "id" | "type" | "category" | "coverUrl">,
): string {
  if (item.coverUrl && item.coverUrl.trim()) return item.coverUrl.trim()
  if (SEED_COVER_BY_ID[item.id]) return SEED_COVER_BY_ID[item.id]
  let hash = 0
  const seed = `${item.id}:${item.type}:${item.category}`
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return EDITORIAL_COVERS[hash % EDITORIAL_COVERS.length]
}

function resolveSeedTitle(artifactId: string, fallbackName: string): string {
  return SEED_TITLE_BY_ARTIFACT_ID[artifactId] || fallbackName.replace(/\.(md|json)$/i, "").replace(/[-_]+/g, " ")
}

function getSeedKnowledgeItems(): KnowledgeItem[] {
  const nowIso = "2026-10-01T09:00:00.000Z"
  const docSeeds: KnowledgeItem[] = SEED_UX_ARTIFACTS.map((art) => ({
    id: `kb-${art.id}`,
    type: "doc",
    title: resolveSeedTitle(art.id, art.name),
    summary: art.summary || "",
    category: art.tags?.includes("Design System") ? "Design System" : "Quy trình & Chuẩn",
    tags: art.tags || ["UX MBBank"],
    coverUrl: SEED_COVER_BY_ID[`kb-${art.id}`],
    status: "published",
    visibility: "all",
    commentsLocked: false,
    aiEnabled: true,
    authorName: "MB UX Team",
    authorEmail: "cuongdm5@mbbank.com.vn",
    authorRole: "Admin",
    createdAt: nowIso,
    updatedAt: nowIso,
    commentCount: 0,
    isSeed: true,
    content:
      art.fileType === "json"
        ? `\`\`\`json\n${art.content}\n\`\`\``
        : art.content,
    comments: [],
  }))

  const dashSeeds: KnowledgeItem[] = KNOWLEDGE_DASHBOARDS.map((dash) => ({
    id: dash.id,
    type: "dashboard",
    dashboardKey: dash.dashboardKey,
    title: dash.title,
    summary: dash.summary,
    category: dash.category,
    tags: dash.tags,
    coverUrl: SEED_COVER_BY_ID[dash.id],
    status: "published",
    visibility: dash.defaultVisibility,
    commentsLocked: false,
    aiEnabled: false,
    authorName: "UX Platform",
    authorEmail: "cuongdm5@mbbank.com.vn",
    authorRole: "Admin",
    createdAt: nowIso,
    updatedAt: nowIso,
    commentCount: 0,
    isSeed: true,
    comments: [],
  }))

  const canvasSeed: KnowledgeItem = {
    id: "kb-canvas-product-discovery",
    type: "canvas",
    title: "Product Discovery Map — Luồng sản phẩm MBBank",
    summary: "Bảng whiteboard mẫu gồm Goals, User Flow, UI Screen Notes, Open Questions và Decisions.",
    category: "Sản phẩm / Squad",
    tags: ["Canvas", "User Flow", "Discovery"],
    coverUrl: SEED_COVER_BY_ID["kb-canvas-product-discovery"],
    status: "published",
    visibility: "all",
    commentsLocked: false,
    aiEnabled: false,
    authorName: "MB UX Team",
    authorEmail: "cuongdm5@mbbank.com.vn",
    authorRole: "Admin",
    createdAt: nowIso,
    updatedAt: nowIso,
    commentCount: 0,
    isSeed: true,
    canvasData: CANVAS_TEMPLATES[0].data,
    comments: [],
  }

  return [...dashSeeds, canvasSeed, ...docSeeds]
}

function toMeta(item: KnowledgeItem): KnowledgeItemMeta {
  const { content: _c, canvasData, comments, ...meta } = item
  return {
    ...meta,
    commentCount: Array.isArray(comments) ? comments.length : meta.commentCount || 0,
    previewNodes: canvasData?.nodes?.length ?? meta.previewNodes,
    previewEdges: canvasData?.edges?.length ?? meta.previewEdges,
  }
}

function getDeletedKnowledgeIds(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_DELETED_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? new Set(parsed) : new Set()
  } catch {
    return new Set()
  }
}

function markKnowledgeDeleted(id: string): void {
  try {
    const set = getDeletedKnowledgeIds()
    set.add(id)
    localStorage.setItem(STORAGE_DELETED_KEY, JSON.stringify(Array.from(set)))
    localStorage.removeItem(`${STORAGE_ITEM_PREFIX}${id}`)
  } catch {}
}

export function getCachedKnowledgeIndex(session?: UserSession | null): KnowledgeItemMeta[] {
  const deleted = getDeletedKnowledgeIds()
  const seeds = getSeedKnowledgeItems()
  let indexList: KnowledgeItemMeta[] = []

  try {
    const raw = localStorage.getItem(STORAGE_INDEX_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        indexList = parsed.filter((item) => item && item.id && !deleted.has(item.id))
      }
    }
  } catch {}

  const map = new Map<string, KnowledgeItemMeta>()
  const seedTitleByKbId = new Map<string, string>()
  seeds.forEach((s) => seedTitleByKbId.set(s.id, s.title))

  indexList.forEach((m) => {
    const upgradedTitle = m.isSeed ? seedTitleByKbId.get(m.id) : undefined
    const upgradedCover = m.isSeed && !m.coverUrl ? SEED_COVER_BY_ID[m.id] : m.coverUrl
    map.set(m.id, {
      ...m,
      ...(upgradedTitle ? { title: upgradedTitle } : {}),
      ...(upgradedCover ? { coverUrl: upgradedCover } : {}),
    })
  })

  seeds.forEach((seed) => {
    if (deleted.has(seed.id)) return
    if (!map.has(seed.id)) {
      map.set(seed.id, toMeta(seed))
      try {
        if (!localStorage.getItem(`${STORAGE_ITEM_PREFIX}${seed.id}`)) {
          localStorage.setItem(`${STORAGE_ITEM_PREFIX}${seed.id}`, JSON.stringify(seed))
        }
      } catch {}
    }
  })

  const merged = Array.from(map.values()).sort((a, b) =>
    String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")),
  )

  try {
    localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(merged))
  } catch {}

  if (!session) return merged
  return merged.filter((item) => canViewKnowledgeItem(session, item))
}

export function getCachedKnowledgeItem(id: string): KnowledgeItem | null {
  if (!id) return null
  const seed = getSeedKnowledgeItems().find((s) => s.id === id)
  try {
    const raw = localStorage.getItem(`${STORAGE_ITEM_PREFIX}${id}`)
    if (raw) {
      const parsed = JSON.parse(raw) as KnowledgeItem
      if (parsed && parsed.id) {
        if (parsed.isSeed && seed) {
          return { ...parsed, title: seed.title }
        }
        return parsed
      }
    }
  } catch {}

  return seed || null
}

function saveLocalKnowledgeItem(item: KnowledgeItem): void {
  try {
    localStorage.setItem(`${STORAGE_ITEM_PREFIX}${item.id}`, JSON.stringify(item))
    const current = getCachedKnowledgeIndex()
    const meta = toMeta(item)
    const idx = current.findIndex((m) => m.id === item.id)
    const next = idx >= 0 ? current.map((m) => (m.id === item.id ? meta : m)) : [meta, ...current]
    localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(next))
  } catch {}
}

function removeLocalKnowledgeItem(id: string): void {
  markKnowledgeDeleted(id)
  try {
    const current = getCachedKnowledgeIndex().filter((m) => m.id !== id)
    localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(current))
  } catch {}
}

/**
 * Syncs a Knowledge Doc item with AI Chats' governed artifact store.
 */
export function syncKnowledgeDocToAIArtifacts(item: KnowledgeItem, deleted = false): void {
  if (item.type !== "doc") return
  const artifactId = item.isSeed && item.id.startsWith("kb-") ? item.id.slice(3) : `kb_${item.id}`
  const existingList = getStoredArtifacts()

  if (deleted || item.status !== "published" || !item.aiEnabled) {
    const next = existingList.filter((a) => a.id !== artifactId)
    if (next.length !== existingList.length) {
      saveStoredArtifacts(next)
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("ux_mb_artifacts_changed", { detail: next }))
      }
      syncMasterDataToSheet({ ai_artifacts: next }).catch(() => {})
    }
    return
  }

  const content = item.content || ""
  const artifact: UXArtifact = {
    id: artifactId,
    name: `${item.title.trim() || "Tai-lieu-UX"}.md`,
    fileType: "markdown",
    size: formatFileSize(new Blob([content]).size),
    updatedAt: item.updatedAt,
    content,
    summary: item.summary,
    tags: item.tags,
    isCustomUploaded: !item.isSeed,
    approvalStatus: "approved",
    owner: item.authorName,
  }

  const idx = existingList.findIndex((a) => a.id === artifactId)
  const next = idx >= 0
    ? existingList.map((a) => (a.id === artifactId ? { ...a, ...artifact } : a))
    : [artifact, ...existingList]

  saveStoredArtifacts(next)
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ux_mb_artifacts_changed", { detail: next }))
  }
  syncMasterDataToSheet({ ai_artifacts: next }).catch(() => {})
}

async function postKnowledgeAction(payload: Record<string, any>): Promise<any> {
  const session = getStoredSession()
  const config = getGoogleSheetConfig()
  if (!session?.sessionToken || !config.scriptUrl) {
    return null
  }
  if (session.sessionToken.startsWith("MOCK_") || session.sessionToken.startsWith("DEMO_")) {
    return null
  }

  const url = resolveApiUrl(config.scriptUrl)
  const res = await fetch(url.toString(), {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8", Accept: "application/json" },
    body: JSON.stringify({
      ...payload,
      session_token: session.sessionToken,
      csrf_token: session.csrfToken || "",
    }),
  })
  const data = await res.json()
  if (data?.status === "unauthorized") {
    handleSessionExpired(data.message, session.sessionToken)
  }
  return data
}

export async function fetchKnowledgeIndexFromCloud(session?: UserSession | null): Promise<KnowledgeItemMeta[]> {
  try {
    const data = await postKnowledgeAction({ action: "get_knowledge_index" })
    if (data?.status === "success" && Array.isArray(data.items)) {
      const deleted = getDeletedKnowledgeIds()
      const cloudItems: KnowledgeItemMeta[] = data.items.filter(
        (m: KnowledgeItemMeta) => m && m.id && !deleted.has(m.id),
      )
      const seedMetas = getSeedKnowledgeItems().map(toMeta)
      const map = new Map<string, KnowledgeItemMeta>()
      seedMetas.forEach((s) => {
        if (!deleted.has(s.id)) map.set(s.id, s)
      })
      cloudItems.forEach((c) => map.set(c.id, c))

      const merged = Array.from(map.values()).sort((a, b) =>
        String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")),
      )
      try {
        localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(merged))
      } catch {}
      return session ? merged.filter((item) => canViewKnowledgeItem(session, item)) : merged
    }
  } catch (err) {
    console.warn("fetchKnowledgeIndexFromCloud fallback to local cache:", err)
  }
  return getCachedKnowledgeIndex(session)
}

export async function fetchKnowledgeItemFromCloud(id: string): Promise<KnowledgeItem | null> {
  try {
    const data = await postKnowledgeAction({ action: "get_knowledge_item", id })
    if (data?.status === "success" && data.item) {
      const item = data.item as KnowledgeItem
      saveLocalKnowledgeItem(item)
      return item
    }
  } catch (err) {
    console.warn("fetchKnowledgeItemFromCloud fallback to local cache:", err)
  }
  return getCachedKnowledgeItem(id)
}

export async function saveKnowledgeItemToCloud(item: KnowledgeItem): Promise<{
  success: boolean
  item: KnowledgeItem
  message?: string
}> {
  const stamped: KnowledgeItem = {
    ...item,
    updatedAt: new Date().toISOString(),
    commentCount: Array.isArray(item.comments) ? item.comments.length : item.commentCount || 0,
  }
  saveLocalKnowledgeItem(stamped)
  syncKnowledgeDocToAIArtifacts(stamped, false)

  try {
    const data = await postKnowledgeAction({
      action: "save_knowledge_item",
      item: stamped,
    })
    if (data?.status === "success" && data.item) {
      const cloudItem = data.item as KnowledgeItem
      saveLocalKnowledgeItem(cloudItem)
      return { success: true, item: cloudItem, message: data.message }
    }
    if (data?.status === "forbidden" || data?.status === "error") {
      return { success: false, item: stamped, message: data.message }
    }
  } catch (err) {
    console.warn("saveKnowledgeItemToCloud saved locally; cloud sync pending:", err)
  }
  return { success: true, item: stamped }
}

export async function deleteKnowledgeItemToCloud(item: KnowledgeItemMeta): Promise<{
  success: boolean
  message?: string
}> {
  removeLocalKnowledgeItem(item.id)
  if (item.type === "doc") {
    syncKnowledgeDocToAIArtifacts({ ...item, comments: [] }, true)
  }

  try {
    const data = await postKnowledgeAction({
      action: "delete_knowledge_item",
      id: item.id,
    })
    if (data?.status === "forbidden" || data?.status === "error") {
      return { success: false, message: data.message }
    }
    return { success: true, message: data?.message }
  } catch (err) {
    console.warn("deleteKnowledgeItemToCloud removed locally:", err)
    return { success: true }
  }
}

export async function addKnowledgeComment(
  itemId: string,
  content: string,
  user: UserSession,
): Promise<{ success: boolean; item?: KnowledgeItem; message?: string }> {
  const existing = getCachedKnowledgeItem(itemId)
  if (!existing) return { success: false, message: "Không tìm thấy bài viết." }

  const comment: KnowledgeComment = {
    id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    authorName: user.displayName || user.teamsEmail,
    authorEmail: user.teamsEmail || user.personalEmail,
    authorRole: user.role,
    authorAvatar: user.avatarUrl || "",
    content: content.trim(),
    createdAt: new Date().toISOString(),
  }

  const updated: KnowledgeItem = {
    ...existing,
    comments: [...(existing.comments || []), comment],
    commentCount: (existing.comments || []).length + 1,
  }
  saveLocalKnowledgeItem(updated)

  try {
    const data = await postKnowledgeAction({
      action: "add_knowledge_comment",
      id: itemId,
      comment,
      item_snapshot: existing,
    })
    if (data?.status === "success" && data.item) {
      saveLocalKnowledgeItem(data.item)
      return { success: true, item: data.item }
    }
    if (data?.status === "forbidden" || data?.status === "error") {
      saveLocalKnowledgeItem(existing)
      return { success: false, message: data.message }
    }
  } catch (err) {
    console.warn("addKnowledgeComment saved locally:", err)
  }

  return { success: true, item: updated }
}

export async function deleteKnowledgeComment(
  itemId: string,
  commentId: string,
): Promise<{ success: boolean; item?: KnowledgeItem; message?: string }> {
  const existing = getCachedKnowledgeItem(itemId)
  if (!existing) return { success: false, message: "Không tìm thấy bài viết." }

  const nextComments = (existing.comments || []).filter((c) => c.id !== commentId)
  const updated: KnowledgeItem = {
    ...existing,
    comments: nextComments,
    commentCount: nextComments.length,
  }
  saveLocalKnowledgeItem(updated)

  try {
    const data = await postKnowledgeAction({
      action: "delete_knowledge_comment",
      id: itemId,
      comment_id: commentId,
    })
    if (data?.status === "success" && data.item) {
      saveLocalKnowledgeItem(data.item)
      return { success: true, item: data.item }
    }
    if (data?.status === "forbidden" || data?.status === "error") {
      saveLocalKnowledgeItem(existing)
      return { success: false, message: data.message }
    }
  } catch (err) {
    console.warn("deleteKnowledgeComment saved locally:", err)
  }

  return { success: true, item: updated }
}

export async function toggleKnowledgeCommentsLock(
  itemId: string,
  locked: boolean,
): Promise<{ success: boolean; item?: KnowledgeItem; message?: string }> {
  const existing = getCachedKnowledgeItem(itemId)
  if (!existing) return { success: false, message: "Không tìm thấy bài viết." }

  const updated: KnowledgeItem = {
    ...existing,
    commentsLocked: locked,
  }
  saveLocalKnowledgeItem(updated)

  try {
    const data = await postKnowledgeAction({
      action: "toggle_knowledge_comments_lock",
      id: itemId,
      comments_locked: locked,
      item_snapshot: existing,
    })
    if (data?.status === "success" && data.item) {
      saveLocalKnowledgeItem(data.item)
      return { success: true, item: data.item }
    }
    if (data?.status === "forbidden" || data?.status === "error") {
      saveLocalKnowledgeItem(existing)
      return { success: false, message: data.message }
    }
  } catch (err) {
    console.warn("toggleKnowledgeCommentsLock saved locally:", err)
  }

  return { success: true, item: updated }
}

export async function toggleKnowledgeItemPin(
  itemMeta: KnowledgeItemMeta,
  pinned: boolean,
): Promise<{ success: boolean; item: KnowledgeItem; message?: string }> {
  const existing =
    getCachedKnowledgeItem(itemMeta.id) ||
    ({ ...itemMeta, comments: [] } as KnowledgeItem)

  const updated: KnowledgeItem = {
    ...existing,
    pinned,
    pinnedAt: pinned ? new Date().toISOString() : undefined,
  }

  return saveKnowledgeItemToCloud(updated)
}
