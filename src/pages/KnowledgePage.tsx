import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import {
  ChevronDown,
  FileText,
  GitBranch,
  GripVertical,
  Pin,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react"
import { getStoredSession, type UserSession } from "@/services/otpAuthService"
import {
  addKnowledgeComment,
  deleteKnowledgeComment,
  deleteKnowledgeItemToCloud,
  fetchKnowledgeIndexFromCloud,
  fetchKnowledgeItemFromCloud,
  getCachedKnowledgeIndex,
  getCachedKnowledgeItem,
  getDefaultKnowledgeCover,
  reorderPinnedKnowledgeItems,
  saveKnowledgeItemToCloud,
  toggleKnowledgeCommentsLock,
  toggleKnowledgeItemPin,
} from "@/services/knowledgeService"
import {
  canCreateKnowledge,
  canDeleteKnowledgeItem,
  canEditKnowledgeItem,
  canManageKnowledgeVisibility,
  canPinKnowledgeItem,
  canReorderPinnedKnowledge,
  canViewKnowledgeItem,
} from "@/lib/knowledgePermissions"
import {
  computeNextPinOrder,
  reorderIdsByDrag,
  sortPinnedKnowledgeItems,
} from "@/lib/knowledgeOrder"
import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeItem,
  type KnowledgeItemMeta,
  type KnowledgeType,
} from "@/types/knowledge"
import { KnowledgeDocEditor } from "@/components/knowledge/KnowledgeDocEditor"
import { KnowledgeCanvasEditor } from "@/components/knowledge/KnowledgeCanvasEditor"
import { KnowledgeDetailView } from "@/components/knowledge/KnowledgeDetailView"
import type { KnowledgeScopeFilter } from "@/components/knowledge/KnowledgeFilterPopover"
import { KnowledgePinSearchDock } from "@/components/knowledge/KnowledgePinSearchDock"
import { KnowledgeEditorialCard } from "@/components/knowledge/KnowledgeEditorialCard"
import PageHeader from "@/components/common/PageHeader"
import { EmptyState } from "@/components/reui/empty-state"
import { IconTile } from "@/components/reui/icon-tile"
import { Button } from "@/components/ui/button"
import { Dialog } from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"
import { easings, springs, staggerContainerVariants } from "@/lib/motion"
import { cn } from "@/lib/utils"

function formatRelativeDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function getHashItemId(): string | null {
  if (typeof window === "undefined") return null
  const hash = window.location.hash || ""
  const qIdx = hash.indexOf("?")
  if (qIdx < 0) return null
  const params = new URLSearchParams(hash.slice(qIdx + 1))
  return params.get("id")
}

function setHashItemId(id: string | null) {
  if (typeof window === "undefined") return
  const nextHash = id ? `#knowledge?id=${encodeURIComponent(id)}` : "#knowledge"
  if (window.location.hash !== nextHash) {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${nextHash}`)
  }
}

export default function KnowledgePage() {
  const [session, setSession] = useState<UserSession | null>(() => getStoredSession())
  const [items, setItems] = useState<KnowledgeItemMeta[]>(() => getCachedKnowledgeIndex(getStoredSession()))
  const [activeItem, setActiveItem] = useState<KnowledgeItem | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const [deleteTargetItem, setDeleteTargetItem] = useState<KnowledgeItem | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [draggingPinId, setDraggingPinId] = useState<string | null>(null)
  const [dragOverlay, setDragOverlay] = useState<{
    item: KnowledgeItemMeta
    orderIndex: number
    width: number
    height: number
    x: number
    y: number
  } | null>(null)

  // Filters
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedTypes, setSelectedTypes] = useState<KnowledgeType[]>([])
  const [selectedScopes, setSelectedScopes] = useState<KnowledgeScopeFilter[]>([])
  const [selectedCategories, setSelectedCategories] = useState<string[]>([])
  const [selectedTags, setSelectedTags] = useState<string[]>([])

  const createMenuRef = useRef<HTMLDivElement>(null)
  const pinSeqRef = useRef<Record<string, number>>({})
  const isEditingRef = useRef(isEditing)
  const openRequestSeqRef = useRef(0)
  const activeItemIdRef = useRef<string | null>(null)
  const pinnedCardRefs = useRef<Map<string, HTMLElement>>(new Map())
  const holdTimerRef = useRef<number | null>(null)
  const dragOriginOrderRef = useRef<string[]>([])
  const currentPinnedIdsRef = useRef<string[]>([])
  const allItemsRef = useRef<KnowledgeItemMeta[]>(items)
  const dragStartPosRef = useRef<{ x: number; y: number; pointerType: string } | null>(null)
  const lastSwapAtRef = useRef<number>(0)
  const suppressOpenUntilRef = useRef<number>(0)
  const draggingPinIdRef = useRef<string | null>(null)
  const dragListenersCleanupRef = useRef<(() => void) | null>(null)
  const dragGrabOffsetRef = useRef<{ dx: number; dy: number; width: number; height: number }>({
    dx: 0,
    dy: 0,
    width: 0,
    height: 0,
  })

  useEffect(() => {
    isEditingRef.current = isEditing
  }, [isEditing])

  useEffect(() => {
    allItemsRef.current = items
  }, [items])

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current)
        holdTimerRef.current = null
      }
      dragListenersCleanupRef.current?.()
    }
  }, [])

  useEffect(() => {
    const syncAuth = () => setSession(getStoredSession())
    window.addEventListener("auth_session_changed", syncAuth)
    return () => window.removeEventListener("auth_session_changed", syncAuth)
  }, [])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  const refreshIndex = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsRefreshing(true)
    try {
      const list = await fetchKnowledgeIndexFromCloud(getStoredSession())
      setItems(list)
    } finally {
      if (showSpinner) setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    refreshIndex(false)
  }, [refreshIndex])

  const closeActiveItem = useCallback(() => {
    openRequestSeqRef.current += 1
    activeItemIdRef.current = null
    setActiveItem(null)
    setIsEditing(false)
    setHashItemId(null)
  }, [])

  const openItemById = useCallback(async (id: string) => {
    const reqSeq = ++openRequestSeqRef.current
    activeItemIdRef.current = id
    const cached = getCachedKnowledgeItem(id)
    if (cached && canViewKnowledgeItem(getStoredSession(), cached)) {
      setActiveItem(cached)
      setIsEditing(false)
      setHashItemId(id)
    }
    const cloud = await fetchKnowledgeItemFromCloud(id)
    if (openRequestSeqRef.current !== reqSeq || activeItemIdRef.current !== id) {
      return
    }
    if (cloud && canViewKnowledgeItem(getStoredSession(), cloud)) {
      if (!isEditingRef.current) {
        setActiveItem(cloud)
      }
      setHashItemId(id)
    } else if (!cached) {
      toast.error("Không tìm thấy hoặc bạn không có quyền xem nội dung này")
      closeActiveItem()
    }
  }, [closeActiveItem])

  useEffect(() => {
    const idFromHash = getHashItemId()
    if (idFromHash) {
      openItemById(idFromHash)
    }
  }, [openItemById])

  const canCreate = canCreateKnowledge(session?.role)
  const canReorderPinned = canReorderPinnedKnowledge(session?.role)

  const visibleItems = useMemo(
    () => items.filter((item) => canViewKnowledgeItem(session, item)),
    [items, session],
  )

  const userEmails = useMemo(
    () =>
      [session?.teamsEmail, session?.personalEmail]
        .map((e) => String(e || "").trim().toLowerCase())
        .filter(Boolean),
    [session],
  )

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    return visibleItems.filter((item) => {
      if (selectedTypes.length > 0 && !selectedTypes.includes(item.type)) return false
      if (selectedCategories.length > 0 && !selectedCategories.includes(item.category)) return false
      if (selectedTags.length > 0 && !(item.tags || []).some((t) => selectedTags.includes(t))) {
        return false
      }

      if (selectedScopes.length > 0) {
        const matchesScope = selectedScopes.some((scope) => {
          if (scope === "pinned") return Boolean(item.pinned)
          if (scope === "mine") {
            return userEmails.includes(String(item.authorEmail || "").trim().toLowerCase())
          }
          if (scope === "draft") return item.status === "draft"
          if (scope === "internal") return item.visibility === "internal"
          if (scope === "public") return item.visibility === "all"
          if (scope === "ai") return Boolean(item.aiEnabled) && item.status === "published"
          return false
        })
        if (!matchesScope) return false
      }

      if (!q) return true
      const hay = [item.title, item.summary, item.category, item.authorName, ...(item.tags || [])]
        .join(" ")
        .toLowerCase()
      return hay.includes(q)
    })
  }, [selectedCategories, selectedScopes, selectedTags, selectedTypes, searchQuery, userEmails, visibleItems])

  const { pinnedItems, regularItems } = useMemo(() => {
    const pinned: KnowledgeItemMeta[] = []
    const regular: KnowledgeItemMeta[] = []
    filteredItems.forEach((it) => {
      if (it.pinned) pinned.push(it)
      else regular.push(it)
    })
    return { pinnedItems: sortPinnedKnowledgeItems(pinned), regularItems: regular }
  }, [filteredItems])

  useEffect(() => {
    currentPinnedIdsRef.current = pinnedItems.map((it) => it.id)
  }, [pinnedItems])

  const activeFilterCount =
    selectedTypes.length +
    selectedScopes.length +
    selectedCategories.length +
    selectedTags.length

  const clearPopoverFilters = () => {
    setSelectedTypes([])
    setSelectedScopes([])
    setSelectedCategories([])
    setSelectedTags([])
  }

  const clearAllFilters = () => {
    setSearchQuery("")
    clearPopoverFilters()
  }

  const handleStartCreate = (type: "doc" | "canvas") => {
    setCreateMenuOpen(false)
    if (!session) return
    const nowIso = new Date().toISOString()
    const newItem: KnowledgeItem = {
      id: `kb-${type}-${Date.now()}`,
      type,
      title: "",
      summary: "",
      category: KNOWLEDGE_CATEGORIES[0],
      tags: [],
      status: "draft",
      visibility: "internal",
      commentsLocked: false,
      aiEnabled: false,
      authorName: session.displayName || session.teamsEmail,
      authorEmail: session.teamsEmail || session.personalEmail,
      authorRole: session.role,
      authorAvatar: session.avatarUrl || "",
      createdAt: nowIso,
      updatedAt: nowIso,
      commentCount: 0,
      content: type === "doc" ? "" : undefined,
      comments: [],
    }
    openRequestSeqRef.current += 1
    activeItemIdRef.current = newItem.id
    setActiveItem(newItem)
    setIsEditing(true)
    setHashItemId(null)
  }

  const handleSaveItem = async (updated: KnowledgeItem) => {
    void saveKnowledgeItemToCloud(updated, {
      onOptimistic: (stamped) => {
        openRequestSeqRef.current += 1
        activeItemIdRef.current = stamped.id
        setActiveItem(stamped)
        setIsEditing(false)
        setHashItemId(stamped.id)
        setItems(getCachedKnowledgeIndex(session))
        toast.success(
          stamped.status === "published" ? "Đã xuất bản bài viết" : "Đã lưu bản nháp",
          stamped.title,
        )
      },
    }).then((res) => {
      const currentSession = getStoredSession()
      setItems(getCachedKnowledgeIndex(currentSession))
      if (!res.success) {
        toast.error("Không thể đồng bộ bài viết lên Drive", res.message)
        return
      }
      setActiveItem((prev) =>
        prev && prev.id === res.item.id && !isEditingRef.current ? res.item : prev,
      )
    })
  }

  const handleDeleteItem = async (item: KnowledgeItem) => {
    void deleteKnowledgeItemToCloud(item, {
      onOptimistic: () => {
        setDeleteTargetItem(null)
        closeActiveItem()
        setItems(getCachedKnowledgeIndex(session))
        toast.success("Đã xóa bài viết", item.title)
      },
    }).then((res) => {
      if (!res.success) {
        setItems(getCachedKnowledgeIndex(getStoredSession()))
        toast.error("Không thể xóa bài viết trên Drive", res.message)
      }
    })
  }

  const handleCopyLink = (id: string) => {
    const url = `${window.location.origin}${window.location.pathname}#knowledge?id=${encodeURIComponent(id)}`
    navigator.clipboard?.writeText(url)
    toast.success("Đã sao chép đường dẫn bài viết")
  }

  const handleTogglePin = async (target: KnowledgeItemMeta) => {
    const nextPinned = !target.pinned
    const nextPinnedOrder = nextPinned ? computeNextPinOrder(allItemsRef.current) : undefined
    const mySeq = (pinSeqRef.current[target.id] || 0) + 1
    pinSeqRef.current[target.id] = mySeq

    void toggleKnowledgeItemPin(target, nextPinned, {
      pinnedOrder: nextPinnedOrder,
      onOptimistic: (nextMeta) => {
        setItems((prev) => prev.map((m) => (m.id === target.id ? { ...m, ...nextMeta } : m)))
        setActiveItem((prev) =>
          prev && prev.id === target.id
            ? {
                ...prev,
                pinned: nextMeta.pinned,
                pinnedAt: nextMeta.pinnedAt,
                pinnedOrder: nextMeta.pinnedOrder,
              }
            : prev,
        )
        toast.success(nextPinned ? "Đã ghim bài viết lên đầu trang" : "Đã bỏ ghim bài viết")
      },
    }).then((res) => {
      if (pinSeqRef.current[target.id] !== mySeq || res.stale) return
      const currentSession = getStoredSession()
      setItems(getCachedKnowledgeIndex(currentSession))
      if (!res.success) {
        setActiveItem((prev) =>
          prev && prev.id === target.id
            ? {
                ...prev,
                pinned: res.item.pinned,
                pinnedAt: res.item.pinnedAt,
                pinnedOrder: res.item.pinnedOrder,
              }
            : prev,
        )
        toast.error("Không thể cập nhật ghim bài viết", res.message)
        return
      }
      setActiveItem((prev) =>
        prev && prev.id === target.id && !isEditingRef.current ? res.item : prev,
      )
    })
  }

  const handlePinnedCardPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    itemId: string,
  ) => {
    if (!canReorderPinned || pinnedItems.length <= 1) return
    if (e.pointerType === "mouse" && e.button !== 0) return

    const targetEl = e.target as HTMLElement | null
    if (targetEl?.closest("button, a, input, textarea, [data-no-drag]")) return

    dragListenersCleanupRef.current?.()
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }

    const startX = e.clientX
    const startY = e.clientY
    const pointerType = e.pointerType || "mouse"
    const cardEl = pinnedCardRefs.current.get(itemId)
    const cardRect = cardEl?.getBoundingClientRect()
    dragGrabOffsetRef.current = cardRect
      ? {
          dx: startX - cardRect.left,
          dy: startY - cardRect.top,
          width: cardRect.width,
          height: cardRect.height,
        }
      : { dx: 130, dy: 140, width: 270, height: 300 }
    dragStartPosRef.current = { x: startX, y: startY, pointerType }
    dragOriginOrderRef.current = [...currentPinnedIdsRef.current]

    const activateDrag = (clientX: number, clientY: number) => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current)
        holdTimerRef.current = null
      }
      if (draggingPinIdRef.current === itemId) return
      const draggedItem = allItemsRef.current.find((m) => m.id === itemId)
      if (!draggedItem) return
      draggingPinIdRef.current = itemId
      setDraggingPinId(itemId)
      document.body.style.userSelect = "none"
      document.body.style.cursor = "grabbing"
      const { dx, dy, width, height } = dragGrabOffsetRef.current
      const idx = Math.max(0, currentPinnedIdsRef.current.indexOf(itemId))
      setDragOverlay({
        item: draggedItem,
        orderIndex: idx,
        width,
        height,
        x: clientX - dx,
        y: clientY - dy,
      })
    }

    holdTimerRef.current = window.setTimeout(() => activateDrag(startX, startY), 150)

    const handlePointerMove = (ev: PointerEvent) => {
      const start = dragStartPosRef.current
      if (!draggingPinIdRef.current && start) {
        const dx = ev.clientX - start.x
        const dy = ev.clientY - start.y
        const dist = Math.hypot(dx, dy)
        if (start.pointerType === "touch") {
          if (dist > 12) {
            cleanup()
          }
          return
        }
        if (dist > 6) {
          activateDrag(ev.clientX, ev.clientY)
        } else {
          return
        }
      }

      const activeDragId = draggingPinIdRef.current
      if (!activeDragId) return
      ev.preventDefault()

      const { dx, dy } = dragGrabOffsetRef.current
      const currentIdx = Math.max(0, currentPinnedIdsRef.current.indexOf(activeDragId))
      setDragOverlay((prev) =>
        prev
          ? {
              ...prev,
              orderIndex: currentIdx,
              x: ev.clientX - dx,
              y: ev.clientY - dy,
            }
          : prev,
      )

      if (Date.now() - lastSwapAtRef.current < 90) return

      for (const [candidateId, el] of pinnedCardRefs.current.entries()) {
        if (candidateId === activeDragId) continue
        const rect = el.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) continue
        const insetX = rect.width * 0.08
        const insetY = rect.height * 0.08
        if (
          ev.clientX >= rect.left + insetX &&
          ev.clientX <= rect.right - insetX &&
          ev.clientY >= rect.top + insetY &&
          ev.clientY <= rect.bottom - insetY
        ) {
          const nextVisibleIds = reorderIdsByDrag(
            currentPinnedIdsRef.current,
            activeDragId,
            candidateId,
          )
          if (nextVisibleIds !== currentPinnedIdsRef.current) {
            lastSwapAtRef.current = Date.now()
            currentPinnedIdsRef.current = nextVisibleIds
            const nextIdx = Math.max(0, nextVisibleIds.indexOf(activeDragId))
            setDragOverlay((prev) => (prev ? { ...prev, orderIndex: nextIdx } : prev))
            const orderMap: Record<string, number> = {}
            nextVisibleIds.forEach((id, idx) => {
              orderMap[id] = idx
            })
            setItems((prev) =>
              prev.map((m) =>
                orderMap[m.id] !== undefined ? { ...m, pinnedOrder: orderMap[m.id] } : m,
              ),
            )
          }
          break
        }
      }
    }

    const cleanup = () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current)
        holdTimerRef.current = null
      }
      document.body.style.userSelect = ""
      document.body.style.cursor = ""
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerEnd)
      window.removeEventListener("pointercancel", handlePointerEnd)
      dragListenersCleanupRef.current = null
    }

    const handlePointerEnd = () => {
      const wasDragging = Boolean(draggingPinIdRef.current)
      cleanup()
      draggingPinIdRef.current = null
      setDraggingPinId(null)
      setDragOverlay(null)
      dragStartPosRef.current = null

      if (!wasDragging) return
      suppressOpenUntilRef.current = Date.now() + 250

      const finalVisibleIds = currentPinnedIdsRef.current
      const originVisibleIds = dragOriginOrderRef.current
      const changed =
        finalVisibleIds.length === originVisibleIds.length &&
        finalVisibleIds.some((id, idx) => id !== originVisibleIds[idx])

      if (!changed) return

      const allSortedPinnedIds = sortPinnedKnowledgeItems(
        allItemsRef.current.filter((m) => m.pinned),
      ).map((m) => m.id)
      const visibleSet = new Set(finalVisibleIds)
      let visCursor = 0
      const fullOrderedIds = allSortedPinnedIds.map((id) =>
        visibleSet.has(id) ? finalVisibleIds[visCursor++] : id,
      )
      finalVisibleIds.slice(visCursor).forEach((id) => {
        if (!fullOrderedIds.includes(id)) fullOrderedIds.push(id)
      })

      void reorderPinnedKnowledgeItems(fullOrderedIds, {
        onOptimistic: (orderMap) => {
          setItems((prev) =>
            prev.map((m) =>
              orderMap[m.id] !== undefined ? { ...m, pinnedOrder: orderMap[m.id] } : m,
            ),
          )
          toast.success("Đã cập nhật thứ tự bài viết ghim")
        },
      }).then((res) => {
        if (res.stale) return
        if (!res.success) {
          setItems(getCachedKnowledgeIndex(getStoredSession()))
          toast.error("Không thể lưu thứ tự bài viết ghim", res.message)
        }
      })
    }

    window.addEventListener("pointermove", handlePointerMove)
    window.addEventListener("pointerup", handlePointerEnd)
    window.addEventListener("pointercancel", handlePointerEnd)
    dragListenersCleanupRef.current = cleanup
  }

  const viewKey = !activeItem
    ? "library"
    : isEditing && activeItem.type === "doc"
      ? `doc-editor-${activeItem.id}`
      : isEditing && activeItem.type === "canvas"
        ? `canvas-editor-${activeItem.id}`
        : `detail-${activeItem.id}`

  const canEdit = activeItem ? canEditKnowledgeItem(session, activeItem) : false
  const canDelete = activeItem ? canDeleteKnowledgeItem(session, activeItem) : false
  const canManageVis = activeItem ? canManageKnowledgeVisibility(session, activeItem) : false

  return (
    <>
      <AnimatePresence mode="wait">
        <motion.div
          key={viewKey}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: easings.easeOutCubic }}
          className="w-full"
        >
          {activeItem && isEditing && activeItem.type === "doc" ? (
            <div className="w-full space-y-5">
              <KnowledgeDocEditor
                initialItem={activeItem}
                onCancel={() => {
                  if (!items.some((m) => m.id === activeItem.id)) {
                    closeActiveItem()
                  } else {
                    setIsEditing(false)
                  }
                }}
                onSave={handleSaveItem}
              />
            </div>
          ) : activeItem && isEditing && activeItem.type === "canvas" ? (
            <div className="w-full space-y-5">
              <KnowledgeCanvasEditor
                initialItem={activeItem}
                readOnly={false}
                onCancel={() => {
                  if (!items.some((m) => m.id === activeItem.id)) {
                    closeActiveItem()
                  } else {
                    setIsEditing(false)
                  }
                }}
                onSave={handleSaveItem}
              />
            </div>
          ) : activeItem ? (
            <div className="w-full">
              <KnowledgeDetailView
                item={activeItem}
                allVisibleItems={visibleItems}
                session={session}
                canEdit={canEdit}
                canDelete={canDelete}
                canManageVis={canManageVis}
                canPin={canPinKnowledgeItem(session, activeItem)}
                formattedDate={formatRelativeDate(activeItem.updatedAt)}
                formatDate={formatRelativeDate}
                onBack={closeActiveItem}
                onOpenRelated={(id) => {
                  void openItemById(id)
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }}
                onSelectTag={(tag) => {
                  closeActiveItem()
                  setSearchQuery("")
                  setSelectedTypes([])
                  setSelectedScopes([])
                  setSelectedCategories([])
                  setSelectedTags([tag])
                }}
                onCopyLink={() => handleCopyLink(activeItem.id)}
                onTogglePin={() => void handleTogglePin(activeItem)}
                onEdit={() => setIsEditing(true)}
                onRequestDelete={() => setDeleteTargetItem(activeItem)}
                onUpdateVisibility={async (v, roles) => {
                  const updated: KnowledgeItem = {
                    ...activeItem,
                    visibility: v,
                    allowedRoles: v === "custom" ? roles : undefined,
                  }
                  void saveKnowledgeItemToCloud(updated, {
                    onOptimistic: (stamped) => {
                      setActiveItem(stamped)
                      setItems(getCachedKnowledgeIndex(session))
                      toast.success("Đã cập nhật chế độ xem")
                    },
                  }).then((res) => {
                    const currentSession = getStoredSession()
                    setItems(getCachedKnowledgeIndex(currentSession))
                    if (!res.success) {
                      setActiveItem((prev) =>
                        prev && prev.id === res.item.id ? res.item : prev,
                      )
                      toast.error("Không thể cập nhật chế độ xem", res.message)
                    } else {
                      setActiveItem((prev) =>
                        prev && prev.id === res.item.id && !isEditingRef.current ? res.item : prev,
                      )
                    }
                  })
                }}
                onAddComment={async (content) => {
                  if (!session) return
                  void addKnowledgeComment(activeItem.id, content, session, {
                    onOptimistic: (updated) => {
                      setActiveItem(updated)
                      setItems(getCachedKnowledgeIndex(session))
                    },
                  }).then((res) => {
                    const currentSession = getStoredSession()
                    setItems(getCachedKnowledgeIndex(currentSession))
                    if (res.item) {
                      setActiveItem((prev) =>
                        prev && prev.id === res.item!.id && !isEditingRef.current ? res.item! : prev,
                      )
                    }
                    if (!res.success) {
                      toast.error("Không thể gửi bình luận", res.message)
                    }
                  })
                }}
                onDeleteComment={async (cmtId) => {
                  void deleteKnowledgeComment(activeItem.id, cmtId, {
                    onOptimistic: (updated) => {
                      setActiveItem(updated)
                      setItems(getCachedKnowledgeIndex(session))
                    },
                  }).then((res) => {
                    const currentSession = getStoredSession()
                    setItems(getCachedKnowledgeIndex(currentSession))
                    if (res.item) {
                      setActiveItem((prev) =>
                        prev && prev.id === res.item!.id && !isEditingRef.current ? res.item! : prev,
                      )
                    }
                    if (!res.success) {
                      toast.error("Không thể xóa bình luận", res.message)
                    }
                  })
                }}
                onToggleCommentsLock={async (locked) => {
                  void toggleKnowledgeCommentsLock(activeItem.id, locked, {
                    onOptimistic: (updated) => {
                      setActiveItem(updated)
                      setItems(getCachedKnowledgeIndex(session))
                      toast.success(locked ? "Đã khóa bình luận" : "Đã mở lại bình luận")
                    },
                  }).then((res) => {
                    const currentSession = getStoredSession()
                    setItems(getCachedKnowledgeIndex(currentSession))
                    if (res.item) {
                      setActiveItem((prev) =>
                        prev && prev.id === res.item!.id && !isEditingRef.current ? res.item! : prev,
                      )
                    }
                    if (!res.success) {
                      toast.error("Không thể cập nhật", res.message)
                    }
                  })
                }}
              />
            </div>
          ) : (
            <div className="relative flex min-h-[calc(100vh-170px)] w-full flex-col justify-between gap-6">
              <div className="w-full space-y-6 flex-1">
              <PageHeader
                breadcrumb={{ parent: "MBBank UX Platform", current: "Knowledge Hub" }}
                title="Knowledge Hub"
                subtitle="Everything we know. Everything we learn."
                actions={
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      tactile
                      onClick={() => refreshIndex(true)}
                      disabled={isRefreshing}
                      className="h-9 rounded-lg border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <RefreshCw className={cn("h-3.5 w-3.5 text-slate-500", isRefreshing && "animate-spin text-slate-900")} />
                      <span>{isRefreshing ? "Đang làm mới..." : "Làm mới"}</span>
                    </Button>

                    {canCreate && (
                      <div className="relative" ref={createMenuRef}>
                        <Button
                          type="button"
                          size="sm"
                          tactile
                          onClick={() => setCreateMenuOpen((v) => !v)}
                          className="h-9 gap-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold shadow-2xs cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Tạo mới</span>
                          <ChevronDown
                            className={cn(
                              "h-3.5 w-3.5 opacity-80 transition-transform duration-200",
                              createMenuOpen && "rotate-180",
                            )}
                          />
                        </Button>
                        <AnimatePresence>
                          {createMenuOpen && (
                            <motion.div
                              initial={{ opacity: 0, scale: 0.95, y: -6 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.95, y: -6 }}
                              transition={springs.popover}
                              style={{ transformOrigin: "top right" }}
                              className="absolute right-0 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg z-30"
                            >
                              <button
                                type="button"
                                onClick={() => handleStartCreate("doc")}
                                className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer transition-colors"
                              >
                                <FileText className="h-4 w-4 text-blue-600 shrink-0" />
                                <div>
                                  <p className="font-semibold">Tài liệu (Doc)</p>
                                  <p className="text-[11px] text-slate-500">Markdown, bảng, Mermaid</p>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartCreate("canvas")}
                                className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer transition-colors"
                              >
                                <GitBranch className="h-4 w-4 text-violet-600 shrink-0" />
                                <div>
                                  <p className="font-semibold">Canvas Flow</p>
                                  <p className="text-[11px] text-slate-500">Kéo-thả sơ đồ luồng</p>
                                </div>
                              </button>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                }
              />

              {/* Content Body */}
              {filteredItems.length === 0 ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={springs.gentle}
                  className="rounded-2xl border border-slate-200/80 bg-white p-6"
                >
                  <EmptyState
                    title="Chưa có nội dung phù hợp"
                    description="Thử thay đổi từ khóa tìm kiếm, bộ lọc hoặc tạo mới tài liệu / Canvas Flow đầu tiên."
                    primaryAction={
                      canCreate
                        ? {
                            label: "Tạo tài liệu mới",
                            onClick: () => handleStartCreate("doc"),
                            icon: <Plus className="w-4 h-4" />,
                          }
                        : undefined
                    }
                    secondaryAction={
                      activeFilterCount > 0 || searchQuery
                        ? {
                            label: "Xóa bộ lọc",
                            onClick: clearAllFilters,
                          }
                        : undefined
                    }
                  />
                </motion.div>
              ) : (
                <div className="space-y-8">
                  <AnimatePresence initial={false}>
                    {pinnedItems.length > 0 && (
                      <motion.section
                        key="pinned-section"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={springs.gentle}
                        aria-labelledby="knowledge-pinned-heading"
                        className="space-y-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-100 text-amber-700 border border-amber-200/80">
                              <Pin className="h-3.5 w-3.5" />
                            </span>
                            <h2
                              id="knowledge-pinned-heading"
                              className="text-sm font-bold text-slate-900 tracking-tight"
                            >
                              Bài viết đã ghim
                            </h2>
                            <span className="rounded-full bg-amber-100/80 px-2 py-0.5 text-[11px] font-semibold text-amber-800 tabular-nums">
                              {pinnedItems.length}
                            </span>
                          </div>
                          {canReorderPinned && pinnedItems.length > 1 && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                                draggingPinId
                                  ? "bg-amber-100 text-amber-800 border border-amber-200"
                                  : "bg-slate-100/90 text-slate-500 border border-slate-200/70",
                              )}
                            >
                              <GripVertical className="h-3 w-3" />
                              <span>
                                {draggingPinId
                                  ? "Đang xếp thứ tự — thả tay để lưu"
                                  : "Giữ vào bài để xếp thứ tự"}
                              </span>
                            </span>
                          )}
                        </div>

                        <motion.div
                          layout
                          variants={staggerContainerVariants}
                          initial="hidden"
                          animate="visible"
                          className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(250px,296px))] gap-4 sm:gap-5"
                        >
                          {pinnedItems.map((item, idx) => (
                            <KnowledgeEditorialCard
                              key={item.id}
                              item={item}
                              coverSrc={getDefaultKnowledgeCover(item)}
                              formattedDate={formatRelativeDate(item.updatedAt)}
                              onOpen={() => {
                                if (Date.now() < suppressOpenUntilRef.current) return
                                void openItemById(item.id)
                              }}
                              canPin={canPinKnowledgeItem(session, item)}
                              onTogglePin={() => void handleTogglePin(item)}
                              reorderable={canReorderPinned && pinnedItems.length > 1}
                              isDragging={draggingPinId === item.id}
                              orderIndex={idx}
                              onPointerDownCard={(e) => handlePinnedCardPointerDown(e, item.id)}
                              cardRef={(el) => {
                                if (el) pinnedCardRefs.current.set(item.id, el)
                                else pinnedCardRefs.current.delete(item.id)
                              }}
                            />
                          ))}
                        </motion.div>
                      </motion.section>
                    )}
                  </AnimatePresence>

                  {regularItems.length > 0 && (
                    <section className="space-y-3.5">
                      {pinnedItems.length > 0 && (
                        <div className="flex items-center gap-3 pt-1">
                          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                            Tất cả nội dung ({regularItems.length})
                          </h2>
                          <div className="h-px flex-1 bg-slate-200/70" />
                        </div>
                      )}
                      <motion.div
                        layout
                        variants={staggerContainerVariants}
                        initial="hidden"
                        animate="visible"
                        className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(250px,296px))] gap-4 sm:gap-5"
                      >
                        {regularItems.map((item) => (
                          <KnowledgeEditorialCard
                            key={item.id}
                            item={item}
                            coverSrc={getDefaultKnowledgeCover(item)}
                            formattedDate={formatRelativeDate(item.updatedAt)}
                            onOpen={() => openItemById(item.id)}
                            canPin={canPinKnowledgeItem(session, item)}
                            onTogglePin={() => void handleTogglePin(item)}
                          />
                        ))}
                      </motion.div>
                    </section>
                  )}
                </div>
              )}
              </div>

              {/* Sticky Bottom Centered PinUI Search & Filter Dock */}
              <KnowledgePinSearchDock
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                items={visibleItems}
                userEmails={userEmails}
                canCreate={canCreate}
                selectedTypes={selectedTypes}
                selectedScopes={selectedScopes}
                selectedCategories={selectedCategories}
                selectedTags={selectedTags}
                onTypesChange={setSelectedTypes}
                onScopesChange={setSelectedScopes}
                onCategoriesChange={setSelectedCategories}
                onTagsChange={setSelectedTags}
                onClearPopoverFilters={clearPopoverFilters}
                onClearAll={clearAllFilters}
              />
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Popup xác nhận xóa chuẩn ReUI Alert Dialog */}
      <Dialog
        open={Boolean(deleteTargetItem)}
        onClose={() => {
          if (!isDeleting) setDeleteTargetItem(null)
        }}
        size="sm"
        className="rounded-2xl max-w-[420px] border-slate-200/90 shadow-2xl"
      >
        <div className="p-6 text-center flex flex-col items-center">
          <div className="mb-4">
            <IconTile size="lg" variant="rose" className="rounded-2xl shadow-xs">
              <Trash2 className="h-6 w-6 text-rose-600" />
            </IconTile>
          </div>
          <h3 className="text-lg font-bold text-slate-900 tracking-tight">
            Xóa tài liệu này?
          </h3>
          <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
            Bạn có chắc chắn muốn xóa{" "}
            <strong className="font-semibold text-slate-800">
              "{deleteTargetItem?.title}"
            </strong>{" "}
            khỏi Knowledge Hub? Nếu bài viết đang đồng bộ với AI Chats, dữ liệu tham khảo cũng sẽ được gỡ bỏ.
          </p>
          <div className="mt-6 w-full flex flex-col sm:flex-row gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              onClick={() => setDeleteTargetItem(null)}
              className="flex-1 h-10 rounded-xl font-semibold text-sm border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Hủy
            </Button>
            <Button
              type="button"
              disabled={isDeleting}
              onClick={() => {
                if (deleteTargetItem) void handleDeleteItem(deleteTargetItem)
              }}
              className="flex-1 h-10 rounded-xl font-semibold text-sm bg-rose-600 hover:bg-rose-700 text-white shadow-xs cursor-pointer gap-1.5"
            >
              <Trash2 className="h-4 w-4" />
              <span>{isDeleting ? "Đang xóa..." : "Xóa bài viết"}</span>
            </Button>
          </div>
        </div>
      </Dialog>

      {dragOverlay &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            style={{
              position: "fixed",
              left: 0,
              top: 0,
              width: dragOverlay.width,
              height: dragOverlay.height,
              transform: `translate3d(${dragOverlay.x}px, ${dragOverlay.y}px, 0)`,
              zIndex: 9999,
              pointerEvents: "none",
            }}
          >
            <KnowledgeEditorialCard
              item={dragOverlay.item}
              coverSrc={getDefaultKnowledgeCover(dragOverlay.item)}
              formattedDate={formatRelativeDate(dragOverlay.item.updatedAt)}
              onOpen={() => {}}
              isOverlay
              orderIndex={dragOverlay.orderIndex}
            />
          </div>,
          document.body,
        )}
    </>
  )
}
