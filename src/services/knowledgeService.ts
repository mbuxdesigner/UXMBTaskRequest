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
import { normalizeDriveImageUrl } from "@/lib/driveImageUrl"
import type {
  KnowledgeComment,
  KnowledgeItem,
  KnowledgeItemMeta,
} from "@/types/knowledge"

const STORAGE_INDEX_KEY = "ux_mb_knowledge_index_v1"
const STORAGE_ITEM_PREFIX = "ux_mb_knowledge_item_v1_"
const STORAGE_DELETED_KEY = "ux_mb_knowledge_deleted_v1"

let mutationSeqCounter = 0
const pendingMetaPatches = new Map<string, { seq: number; patch: Partial<KnowledgeItemMeta> }>()
const pendingDeletedIds = new Set<string>()

function beginPendingMetaPatch(id: string, patch: Partial<KnowledgeItemMeta>): number {
  mutationSeqCounter += 1
  pendingMetaPatches.set(id, { seq: mutationSeqCounter, patch })
  return mutationSeqCounter
}

function isLatestPendingMetaPatch(id: string, seq: number): boolean {
  const current = pendingMetaPatches.get(id)
  return !current || current.seq === seq
}

function endPendingMetaPatch(id: string, seq: number): void {
  const current = pendingMetaPatches.get(id)
  if (current && current.seq === seq) {
    pendingMetaPatches.delete(id)
  }
}

function applyPendingMutationsToList(list: KnowledgeItemMeta[]): KnowledgeItemMeta[] {
  return list
    .filter((item) => item && item.id && !pendingDeletedIds.has(item.id))
    .map((item) => {
      const pending = pendingMetaPatches.get(item.id)
      return pending ? { ...item, ...pending.patch } : item
    })
}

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

export function getFallbackKnowledgeCover(
  item: Pick<KnowledgeItemMeta, "id" | "type" | "category">,
): string {
  if (SEED_COVER_BY_ID[item.id]) return SEED_COVER_BY_ID[item.id]
  let hash = 0
  const seed = `${item.id}:${item.type}:${item.category}`
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return EDITORIAL_COVERS[hash % EDITORIAL_COVERS.length]
}

export function getDefaultKnowledgeCover(
  item: Pick<KnowledgeItemMeta, "id" | "type" | "category" | "coverUrl">,
): string {
  if (item.coverUrl && item.coverUrl.trim()) return normalizeDriveImageUrl(item.coverUrl)
  return getFallbackKnowledgeCover(item)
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
    category: "Quy trình & Chuẩn",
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

function unmarkKnowledgeDeleted(id: string): void {
  try {
    const set = getDeletedKnowledgeIds()
    if (set.delete(id)) {
      localStorage.setItem(STORAGE_DELETED_KEY, JSON.stringify(Array.from(set)))
    }
  } catch {}
}

function normalizeSeedRecord<T extends KnowledgeItemMeta>(
  record: T,
  seedById?: Map<string, KnowledgeItem>,
): T {
  const seed = seedById
    ? seedById.get(record.id)
    : getSeedKnowledgeItems().find((s) => s.id === record.id)
  if (!seed) return record

  if (seed.dashboardKey || record.dashboardKey) {
    return {
      ...record,
      title: seed.title,
      summary: seed.summary,
      category: seed.category,
      dashboardKey: seed.dashboardKey,
      coverUrl: record.coverUrl || seed.coverUrl,
      isSeed: true,
    }
  }

  if (record.isSeed) {
    const resolvedCover = record.coverUrl || SEED_COVER_BY_ID[record.id]
    return {
      ...record,
      title: record.driveFileId && record.title ? record.title : seed.title,
      ...(resolvedCover ? { coverUrl: resolvedCover } : {}),
    }
  }

  return record
}

export function getCachedKnowledgeIndex(session?: UserSession | null): KnowledgeItemMeta[] {
  const deleted = getDeletedKnowledgeIds()
  const seeds = getSeedKnowledgeItems()
  const seedById = new Map<string, KnowledgeItem>()
  seeds.forEach((s) => seedById.set(s.id, s))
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
  indexList.forEach((m) => {
    map.set(m.id, normalizeSeedRecord(m, seedById))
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
        return normalizeSeedRecord(parsed)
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

function removeLocalKnowledgeItem(id: string, markDeleted = true): void {
  if (markDeleted) {
    markKnowledgeDeleted(id)
  } else {
    try {
      localStorage.removeItem(`${STORAGE_ITEM_PREFIX}${id}`)
    } catch {}
  }
  try {
    const current = getCachedKnowledgeIndex().filter((m) => m.id !== id)
    localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(current))
  } catch {}
}

function patchLocalKnowledgeMeta(id: string, patch: Partial<KnowledgeItemMeta>): void {
  try {
    const current = getCachedKnowledgeIndex()
    const next = current.map((m) => (m.id === id ? { ...m, ...patch } : m))
    localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(next))

    const rawItem = localStorage.getItem(`${STORAGE_ITEM_PREFIX}${id}`)
    if (rawItem) {
      const parsed = JSON.parse(rawItem) as KnowledgeItem
      if (parsed && parsed.id === id) {
        localStorage.setItem(`${STORAGE_ITEM_PREFIX}${id}`, JSON.stringify({ ...parsed, ...patch }))
      }
    }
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
      const seeds = getSeedKnowledgeItems()
      const seedById = new Map<string, KnowledgeItem>()
      seeds.forEach((s) => seedById.set(s.id, s))
      const seedMetas = seeds.map(toMeta)
      const map = new Map<string, KnowledgeItemMeta>()
      seedMetas.forEach((s) => {
        if (!deleted.has(s.id)) map.set(s.id, s)
      })
      cloudItems.forEach((c) => map.set(c.id, normalizeSeedRecord(c, seedById)))

      const merged = applyPendingMutationsToList(
        Array.from(map.values()).sort((a, b) =>
          String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")),
        ),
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
      const item = normalizeSeedRecord(data.item as KnowledgeItem)
      saveLocalKnowledgeItem(item)
      return item
    }
  } catch (err) {
    console.warn("fetchKnowledgeItemFromCloud fallback to local cache:", err)
  }
  return getCachedKnowledgeItem(id)
}

export async function saveKnowledgeItemToCloud(
  item: KnowledgeItem,
  options?: { onOptimistic?: (stamped: KnowledgeItem) => void },
): Promise<{
  success: boolean
  item: KnowledgeItem
  message?: string
}> {
  const previousItem = getCachedKnowledgeItem(item.id)
  const stamped: KnowledgeItem = {
    ...item,
    updatedAt: new Date().toISOString(),
    commentCount: Array.isArray(item.comments) ? item.comments.length : item.commentCount || 0,
  }
  saveLocalKnowledgeItem(stamped)
  syncKnowledgeDocToAIArtifacts(stamped, false)
  const seq = beginPendingMetaPatch(stamped.id, toMeta(stamped))
  options?.onOptimistic?.(stamped)

  try {
    const data = await postKnowledgeAction({
      action: "save_knowledge_item",
      item: stamped,
    })
    if (data?.status === "success" && data.item) {
      const cloudItem = data.item as KnowledgeItem
      if (isLatestPendingMetaPatch(stamped.id, seq)) {
        saveLocalKnowledgeItem(cloudItem)
      }
      return { success: true, item: cloudItem, message: data.message }
    }
    if (data?.status === "forbidden" || data?.status === "error") {
      if (isLatestPendingMetaPatch(stamped.id, seq)) {
        if (previousItem) {
          saveLocalKnowledgeItem(previousItem)
          syncKnowledgeDocToAIArtifacts(previousItem, false)
        } else {
          removeLocalKnowledgeItem(stamped.id, false)
          syncKnowledgeDocToAIArtifacts(stamped, true)
        }
      }
      return { success: false, item: previousItem || stamped, message: data.message }
    }
  } catch (err) {
    console.warn("saveKnowledgeItemToCloud saved locally; cloud sync pending:", err)
  } finally {
    endPendingMetaPatch(stamped.id, seq)
  }
  return { success: true, item: stamped }
}

export async function deleteKnowledgeItemToCloud(
  item: KnowledgeItemMeta,
  options?: { onOptimistic?: () => void },
): Promise<{
  success: boolean
  message?: string
}> {
  const previousFull = getCachedKnowledgeItem(item.id)
  pendingDeletedIds.add(item.id)
  removeLocalKnowledgeItem(item.id, true)
  if (item.type === "doc") {
    syncKnowledgeDocToAIArtifacts({ ...item, comments: [] }, true)
  }
  options?.onOptimistic?.()

  try {
    const data = await postKnowledgeAction({
      action: "delete_knowledge_item",
      id: item.id,
    })
    if (data?.status === "forbidden" || data?.status === "error") {
      unmarkKnowledgeDeleted(item.id)
      const restoreItem = previousFull || ({ ...item, comments: [] } as KnowledgeItem)
      saveLocalKnowledgeItem(restoreItem)
      if (restoreItem.type === "doc") {
        syncKnowledgeDocToAIArtifacts(restoreItem, false)
      }
      return { success: false, message: data.message }
    }
    return { success: true, message: data?.message }
  } catch (err) {
    console.warn("deleteKnowledgeItemToCloud removed locally:", err)
    return { success: true }
  } finally {
    pendingDeletedIds.delete(item.id)
  }
}

export async function addKnowledgeComment(
  itemId: string,
  content: string,
  user: UserSession,
  options?: { onOptimistic?: (updated: KnowledgeItem) => void },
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
  const seq = beginPendingMetaPatch(itemId, toMeta(updated))
  options?.onOptimistic?.(updated)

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
      return { success: false, item: existing, message: data.message }
    }
  } catch (err) {
    console.warn("addKnowledgeComment saved locally:", err)
  } finally {
    endPendingMetaPatch(itemId, seq)
  }

  return { success: true, item: updated }
}

export async function deleteKnowledgeComment(
  itemId: string,
  commentId: string,
  options?: { onOptimistic?: (updated: KnowledgeItem) => void },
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
  const seq = beginPendingMetaPatch(itemId, toMeta(updated))
  options?.onOptimistic?.(updated)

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
      return { success: false, item: existing, message: data.message }
    }
  } catch (err) {
    console.warn("deleteKnowledgeComment saved locally:", err)
  } finally {
    endPendingMetaPatch(itemId, seq)
  }

  return { success: true, item: updated }
}

export async function toggleKnowledgeCommentsLock(
  itemId: string,
  locked: boolean,
  options?: { onOptimistic?: (updated: KnowledgeItem) => void },
): Promise<{ success: boolean; item?: KnowledgeItem; message?: string }> {
  const existing = getCachedKnowledgeItem(itemId)
  if (!existing) return { success: false, message: "Không tìm thấy bài viết." }

  const updated: KnowledgeItem = {
    ...existing,
    commentsLocked: locked,
  }
  saveLocalKnowledgeItem(updated)
  const seq = beginPendingMetaPatch(itemId, toMeta(updated))
  options?.onOptimistic?.(updated)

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
      return { success: false, item: existing, message: data.message }
    }
  } catch (err) {
    console.warn("toggleKnowledgeCommentsLock saved locally:", err)
  } finally {
    endPendingMetaPatch(itemId, seq)
  }

  return { success: true, item: updated }
}

export async function toggleKnowledgeItemPin(
  itemMeta: KnowledgeItemMeta,
  pinned: boolean,
  options?: { pinnedOrder?: number; onOptimistic?: (meta: KnowledgeItemMeta) => void },
): Promise<{ success: boolean; stale?: boolean; item: KnowledgeItem; message?: string }> {
  const nextPinnedAt = pinned ? new Date().toISOString() : undefined
  const nextPinnedOrder = pinned ? options?.pinnedOrder : undefined
  const prevPatch: Partial<KnowledgeItemMeta> = {
    pinned: itemMeta.pinned,
    pinnedAt: itemMeta.pinnedAt,
    pinnedOrder: itemMeta.pinnedOrder,
  }
  const nextPatch: Partial<KnowledgeItemMeta> = {
    pinned,
    pinnedAt: nextPinnedAt,
    ...(pinned ? (nextPinnedOrder !== undefined ? { pinnedOrder: nextPinnedOrder } : {}) : { pinnedOrder: undefined }),
  }
  const optimisticMeta: KnowledgeItemMeta = { ...itemMeta, ...nextPatch }

  patchLocalKnowledgeMeta(itemMeta.id, nextPatch)
  const seq = beginPendingMetaPatch(itemMeta.id, nextPatch)
  options?.onOptimistic?.(optimisticMeta)

  const cachedFull = getCachedKnowledgeItem(itemMeta.id)
  const basePayload = cachedFull ? { ...cachedFull } : { ...itemMeta }
  const cloudPayload = {
    ...basePayload,
    pinned,
    pinnedAt: pinned ? nextPinnedAt : "",
    pinnedOrder: pinned ? nextPinnedOrder : null,
  }

  try {
    const data = await postKnowledgeAction({
      action: "save_knowledge_item",
      item: cloudPayload,
    })

    if (!isLatestPendingMetaPatch(itemMeta.id, seq)) {
      return {
        success: true,
        stale: true,
        item: (cachedFull ? { ...cachedFull, ...nextPatch } : { ...optimisticMeta, comments: [] }) as KnowledgeItem,
      }
    }

    if (data?.status === "success" && data.item) {
      const cloudItem = normalizeSeedRecord(data.item as KnowledgeItem)
      saveLocalKnowledgeItem(cloudItem)
      return { success: true, item: cloudItem, message: data.message }
    }

    if (data?.status === "forbidden" || data?.status === "error") {
      patchLocalKnowledgeMeta(itemMeta.id, prevPatch)
      const rollbackItem = (
        cachedFull ? { ...cachedFull, ...prevPatch } : { ...itemMeta, ...prevPatch, comments: [] }
      ) as KnowledgeItem
      return { success: false, item: rollbackItem, message: data.message }
    }
  } catch (err) {
    console.warn("toggleKnowledgeItemPin saved locally; cloud sync pending:", err)
  } finally {
    endPendingMetaPatch(itemMeta.id, seq)
  }

  return {
    success: true,
    item: (cachedFull ? { ...cachedFull, ...nextPatch } : { ...optimisticMeta, comments: [] }) as KnowledgeItem,
  }
}

const drivePreviewInFlight = new Map<string, Promise<string | null>>()

export async function fetchDriveImagePreviewDataUrl(fileId: string): Promise<string | null> {
  const cleanId = String(fileId || "").trim()
  if (!cleanId) return null
  const existing = drivePreviewInFlight.get(cleanId)
  if (existing) return existing

  const promise = (async () => {
    try {
      const data = await postKnowledgeAction({
        action: "get_drive_image_preview",
        file_id: cleanId,
      })
      if (
        data?.status === "success" &&
        typeof data.data_url === "string" &&
        data.data_url.startsWith("data:image/")
      ) {
        return data.data_url
      }
      return null
    } catch {
      return null
    } finally {
      drivePreviewInFlight.delete(cleanId)
    }
  })()

  drivePreviewInFlight.set(cleanId, promise)
  return promise
}

export async function reorderPinnedKnowledgeItems(
  orderedIds: string[],
  options?: { onOptimistic?: (orderMap: Record<string, number>) => void },
): Promise<{ success: boolean; stale?: boolean; message?: string }> {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    return { success: true }
  }

  const orderMap: Record<string, number> = {}
  orderedIds.forEach((id, idx) => {
    orderMap[id] = idx
  })

  const cachedIndex = getCachedKnowledgeIndex()
  const prevById = new Map<string, number | undefined>()
  cachedIndex.forEach((m) => {
    if (orderMap[m.id] !== undefined) {
      prevById.set(m.id, m.pinnedOrder)
    }
  })

  const seqById = new Map<string, number>()
  orderedIds.forEach((id, idx) => {
    patchLocalKnowledgeMeta(id, { pinnedOrder: idx })
    seqById.set(id, beginPendingMetaPatch(id, { pinnedOrder: idx }))
  })
  options?.onOptimistic?.(orderMap)

  try {
    const data = await postKnowledgeAction({
      action: "reorder_pinned_knowledge",
      ordered_ids: orderedIds,
    })

    const hasNewer = orderedIds.some((id) => !isLatestPendingMetaPatch(id, seqById.get(id) || 0))
    if (hasNewer) {
      return { success: true, stale: true }
    }

    if (data?.status === "success") {
      return { success: true }
    }

    // Graceful fallback if Apps Script backend has not been redeployed yet
    if (
      data?.status === "error" &&
      typeof data.message === "string" &&
      data.message.includes("Unknown POST action")
    ) {
      const changed = cachedIndex.filter((m) => orderMap[m.id] !== undefined && m.pinnedOrder !== orderMap[m.id])
      await Promise.all(
        changed.map((m) => {
          const cachedFull = getCachedKnowledgeItem(m.id)
          const payload = cachedFull
            ? { ...cachedFull, pinnedOrder: orderMap[m.id] }
            : { ...m, pinnedOrder: orderMap[m.id] }
          return postKnowledgeAction({ action: "save_knowledge_item", item: payload })
        }),
      )
      return { success: true }
    }

    if (data?.status === "forbidden" || data?.status === "error") {
      orderedIds.forEach((id) => {
        const seq = seqById.get(id) || 0
        if (isLatestPendingMetaPatch(id, seq)) {
          patchLocalKnowledgeMeta(id, { pinnedOrder: prevById.get(id) })
        }
      })
      return { success: false, message: data.message }
    }
  } catch (err) {
    console.warn("reorderPinnedKnowledgeItems saved locally; cloud sync pending:", err)
  } finally {
    orderedIds.forEach((id) => {
      endPendingMetaPatch(id, seqById.get(id) || 0)
    })
  }

  return { success: true }
}
