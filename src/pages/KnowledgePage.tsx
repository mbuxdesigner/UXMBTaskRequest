import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Bot,
  ChevronDown,
  Edit3,
  FileText,
  Filter,
  GitBranch,
  LayoutGrid,
  Link2,
  List,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Users,
  X,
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
  saveKnowledgeItemToCloud,
  toggleKnowledgeCommentsLock,
} from "@/services/knowledgeService"
import {
  canCreateKnowledge,
  canDeleteKnowledgeItem,
  canEditKnowledgeItem,
  canManageKnowledgeVisibility,
  canViewKnowledgeItem,
} from "@/lib/knowledgePermissions"
import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeItem,
  type KnowledgeItemMeta,
  type KnowledgeType,
} from "@/types/knowledge"
import { getKnowledgeDashboardByKey, KNOWLEDGE_DASHBOARDS } from "@/components/knowledge/dashboards/registry"
import { extractTocHeadings, KnowledgeDocRenderer } from "@/components/knowledge/KnowledgeDocRenderer"
import { KnowledgeDocEditor } from "@/components/knowledge/KnowledgeDocEditor"
import { KnowledgeCanvasEditor } from "@/components/knowledge/KnowledgeCanvasEditor"
import { KnowledgeVisibilityBadge, KnowledgeVisibilityControl } from "@/components/knowledge/KnowledgeVisibilityControl"
import { KnowledgeCommentsSection } from "@/components/knowledge/KnowledgeCommentsSection"
import PageHeader from "@/components/common/PageHeader"
import { UserAvatar } from "@/components/common/UserAvatar"
import { EmptyState } from "@/components/reui/empty-state"
import { IconTile } from "@/components/reui/icon-tile"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog } from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"
import { springs } from "@/lib/motion"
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

const TYPE_BADGE_META: Record<
  KnowledgeType,
  { label: string; icon: React.ComponentType<{ className?: string }>; badgeClass: string }
> = {
  doc: {
    label: "Tài liệu",
    icon: FileText,
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200/80",
  },
  canvas: {
    label: "Canvas Flow",
    icon: GitBranch,
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200/80",
  },
  dashboard: {
    label: "Dashboard",
    icon: BarChart3,
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  },
}

export default function KnowledgePage() {
  const [session, setSession] = useState<UserSession | null>(() => getStoredSession())
  const [items, setItems] = useState<KnowledgeItemMeta[]>(() => getCachedKnowledgeIndex(getStoredSession()))
  const [activeItem, setActiveItem] = useState<KnowledgeItem | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false)
  const [visibilityEditorOpen, setVisibilityEditorOpen] = useState(false)
  const [deleteTargetItem, setDeleteTargetItem] = useState<KnowledgeItem | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // View & Filters
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
  const [searchQuery, setSearchQuery] = useState("")
  const [typeFilter, setTypeFilter] = useState<"all" | KnowledgeType>("all")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [tagFilter, setTagFilter] = useState<string>("all")
  const [scopeFilter, setScopeFilter] = useState<"all" | "mine" | "draft" | "internal">("all")

  const createMenuRef = useRef<HTMLDivElement>(null)
  const filterPopoverRef = useRef<HTMLDivElement>(null)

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
      if (filterPopoverRef.current && !filterPopoverRef.current.contains(e.target as Node)) {
        setFilterPopoverOpen(false)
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

  const openItemById = useCallback(async (id: string) => {
    const cached = getCachedKnowledgeItem(id)
    if (cached && canViewKnowledgeItem(getStoredSession(), cached)) {
      setActiveItem(cached)
      setIsEditing(false)
      setHashItemId(id)
    }
    const cloud = await fetchKnowledgeItemFromCloud(id)
    if (cloud && canViewKnowledgeItem(getStoredSession(), cloud)) {
      setActiveItem(cloud)
      setHashItemId(id)
    } else if (!cached) {
      toast.error("Không tìm thấy hoặc bạn không có quyền xem nội dung này")
      setHashItemId(null)
    }
  }, [])

  useEffect(() => {
    const idFromHash = getHashItemId()
    if (idFromHash) {
      openItemById(idFromHash)
    }
  }, [openItemById])

  const canCreate = canCreateKnowledge(session?.role)

  const visibleItems = useMemo(
    () => items.filter((item) => canViewKnowledgeItem(session, item)),
    [items, session],
  )

  const typeCounts = useMemo(() => {
    let doc = 0
    let canvas = 0
    let dashboard = 0
    visibleItems.forEach((it) => {
      if (it.type === "doc") doc += 1
      else if (it.type === "canvas") canvas += 1
      else if (it.type === "dashboard") dashboard += 1
    })
    return { all: visibleItems.length, doc, canvas, dashboard }
  }, [visibleItems])

  const allTags = useMemo(() => {
    const counts = new Map<string, number>()
    visibleItems.forEach((it) => {
      ;(it.tags || []).forEach((t) => {
        counts.set(t, (counts.get(t) || 0) + 1)
      })
    })
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([tag]) => tag)
  }, [visibleItems])

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const userEmails = [session?.teamsEmail, session?.personalEmail]
      .map((e) => String(e || "").trim().toLowerCase())
      .filter(Boolean)

    return visibleItems.filter((item) => {
      if (typeFilter !== "all" && item.type !== typeFilter) return false
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false
      if (tagFilter !== "all" && !(item.tags || []).includes(tagFilter)) return false

      if (scopeFilter === "draft" && item.status !== "draft") return false
      if (scopeFilter === "internal" && item.visibility !== "internal") return false
      if (scopeFilter === "mine" && !userEmails.includes(String(item.authorEmail || "").trim().toLowerCase())) {
        return false
      }

      if (!q) return true
      const hay = [item.title, item.summary, item.category, item.authorName, ...(item.tags || [])]
        .join(" ")
        .toLowerCase()
      return hay.includes(q)
    })
  }, [categoryFilter, scopeFilter, searchQuery, session, tagFilter, typeFilter, visibleItems])

  const activeFilterCount =
    (categoryFilter !== "all" ? 1 : 0) +
    (scopeFilter !== "all" ? 1 : 0) +
    (tagFilter !== "all" ? 1 : 0)

  const clearAllFilters = () => {
    setSearchQuery("")
    setTypeFilter("all")
    setCategoryFilter("all")
    setTagFilter("all")
    setScopeFilter("all")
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
      category: type === "doc" ? KNOWLEDGE_CATEGORIES[0] : KNOWLEDGE_CATEGORIES[2],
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
      content: type === "doc" ? "# Tiêu đề tài liệu\n\n## 1. Bối cảnh\n\n## 2. Giải pháp đề xuất\n" : undefined,
      comments: [],
    }
    setActiveItem(newItem)
    setIsEditing(true)
    setHashItemId(null)
  }

  const handleSaveItem = async (updated: KnowledgeItem) => {
    const res = await saveKnowledgeItemToCloud(updated)
    if (!res.success) {
      toast.error("Không thể lưu bài viết", res.message)
      return
    }
    setActiveItem(res.item)
    setIsEditing(false)
    setHashItemId(res.item.id)
    setItems(getCachedKnowledgeIndex(session))
    toast.success(
      res.item.status === "published" ? "Đã xuất bản bài viết" : "Đã lưu bản nháp",
      res.item.title,
    )
  }

  const handleDeleteItem = async (item: KnowledgeItem) => {
    setIsDeleting(true)
    try {
      const res = await deleteKnowledgeItemToCloud(item)
      if (!res.success) {
        toast.error("Không thể xóa", res.message)
        return
      }
      setDeleteTargetItem(null)
      setActiveItem(null)
      setIsEditing(false)
      setHashItemId(null)
      setItems(getCachedKnowledgeIndex(session))
      toast.success("Đã xóa bài viết", item.title)
    } finally {
      setIsDeleting(false)
    }
  }

  const handleCopyLink = (id: string) => {
    const url = `${window.location.origin}${window.location.pathname}#knowledge?id=${encodeURIComponent(id)}`
    navigator.clipboard?.writeText(url)
    toast.success("Đã sao chép đường dẫn bài viết")
  }

  // ─── DETAIL / EDITOR VIEW ───────────────────────────────────────────────────
  if (activeItem) {
    const canEdit = canEditKnowledgeItem(session, activeItem)
    const canDelete = canDeleteKnowledgeItem(session, activeItem)
    const canManageVis = canManageKnowledgeVisibility(session, activeItem)
    const dashboardEntry = activeItem.dashboardKey ? getKnowledgeDashboardByKey(activeItem.dashboardKey) : undefined
    const tocHeadings = activeItem.type === "doc" && !isEditing ? extractTocHeadings(activeItem.content || "") : []

    if (isEditing && activeItem.type === "doc") {
      return (
        <div className="w-full space-y-5">
          <KnowledgeDocEditor
            initialItem={activeItem}
            onCancel={() => {
              if (!items.some((m) => m.id === activeItem.id)) {
                setActiveItem(null)
                setHashItemId(null)
              } else {
                setIsEditing(false)
              }
            }}
            onSave={handleSaveItem}
          />
        </div>
      )
    }

    if (isEditing && activeItem.type === "canvas") {
      return (
        <div className="w-full space-y-5">
          <KnowledgeCanvasEditor
            initialItem={activeItem}
            readOnly={false}
            onCancel={() => {
              if (!items.some((m) => m.id === activeItem.id)) {
                setActiveItem(null)
                setHashItemId(null)
              } else {
                setIsEditing(false)
              }
            }}
            onSave={handleSaveItem}
          />
        </div>
      )
    }

    const DashboardComponent = dashboardEntry?.component
    const typeMeta = TYPE_BADGE_META[activeItem.type]

    return (
      <div className="w-full space-y-5">
        {/* Top Detail Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setActiveItem(null)
                setIsEditing(false)
                setVisibilityEditorOpen(false)
                setHashItemId(null)
              }}
              className="h-8 gap-1.5 rounded-lg text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Knowledge</span>
            </Button>
            <span className={cn("inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold", typeMeta.badgeClass)}>
              <typeMeta.icon className="h-3 w-3" />
              <span>{typeMeta.label}</span>
            </span>
            {activeItem.status === "draft" && (
              <Badge variant="warning" size="xs">Bản nháp</Badge>
            )}
            <KnowledgeVisibilityBadge visibility={activeItem.visibility} allowedRoles={activeItem.allowedRoles} />
            {activeItem.aiEnabled && activeItem.status === "published" && (
              <Badge variant="purple" size="xs" icon={<Bot className="h-3 w-3" />}>
                AI Chats
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => handleCopyLink(activeItem.id)} className="h-8 gap-1.5 rounded-lg text-xs">
              <Link2 className="h-3.5 w-3.5" />
              <span>Copy link</span>
            </Button>
            {activeItem.dashboardKey && canManageVis && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setVisibilityEditorOpen((v) => !v)}
                className="h-8 gap-1.5 rounded-lg text-xs"
              >
                <Shield className="h-3.5 w-3.5 text-violet-600" />
                <span>Chế độ xem</span>
              </Button>
            )}
            {canEdit && !activeItem.dashboardKey && (
              <Button type="button" size="sm" onClick={() => setIsEditing(true)} className="h-8 gap-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs">
                <Edit3 className="h-3.5 w-3.5" />
                <span>Chỉnh sửa</span>
              </Button>
            )}
            {canDelete && (
              <Button type="button" variant="outline" size="sm" onClick={() => setDeleteTargetItem(activeItem)} className="h-8 gap-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border-rose-200 text-xs">
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa</span>
              </Button>
            )}
          </div>
        </div>

        {/* Admin Visibility Editor for Hand-coded Dashboard */}
        {activeItem.dashboardKey && visibilityEditorOpen && canManageVis && (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">Phân quyền xem Dashboard</span>
              <button type="button" onClick={() => setVisibilityEditorOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <KnowledgeVisibilityControl
              visibility={activeItem.visibility}
              allowedRoles={activeItem.allowedRoles || []}
              onChange={async (v, roles) => {
                const updated: KnowledgeItem = {
                  ...activeItem,
                  visibility: v,
                  allowedRoles: v === "custom" ? roles : undefined,
                }
                const res = await saveKnowledgeItemToCloud(updated)
                if (res.success) {
                  setActiveItem(res.item)
                  setItems(getCachedKnowledgeIndex(session))
                  toast.success("Đã cập nhật chế độ xem")
                }
              }}
            />
          </div>
        )}

        {/* Title & Author Hero */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs space-y-3">
          {activeItem.coverUrl && (
            <img
              src={activeItem.coverUrl}
              alt={activeItem.title}
              className="w-full max-h-60 object-cover rounded-xl border border-slate-100 mb-3"
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" size="xs">{activeItem.category}</Badge>
            {(activeItem.tags || []).map((t) => (
              <span key={t} className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                #{t}
              </span>
            ))}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-950 tracking-tight">{activeItem.title}</h1>
          {activeItem.summary && (
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{activeItem.summary}</p>
          )}
          <div className="pt-2.5 flex flex-wrap items-center gap-3 text-xs text-slate-500 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <UserAvatar name={activeItem.authorName} avatarUrl={activeItem.authorAvatar} size="xs" />
              <span className="font-semibold text-slate-800">{activeItem.authorName}</span>
            </div>
            <span>·</span>
            <span>Cập nhật {formatRelativeDate(activeItem.updatedAt)}</span>
          </div>
        </div>

        {/* Body by Type */}
        {activeItem.type === "doc" && (
          <div className={cn("grid gap-5", tocHeadings.length > 0 ? "grid-cols-1 lg:grid-cols-12" : "grid-cols-1")}>
            <article className={cn("rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-7 shadow-xs", tocHeadings.length > 0 ? "lg:col-span-9" : "")}>
              <KnowledgeDocRenderer markdown={activeItem.content || ""} />
            </article>

            {tocHeadings.length > 0 && (
              <aside className="lg:col-span-3">
                <div className="sticky top-20 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Mục lục</h4>
                  <nav className="space-y-1">
                    {tocHeadings.map((h) => (
                      <a
                        key={h.id}
                        href={`#knowledge?id=${encodeURIComponent(activeItem.id)}`}
                        onClick={(e) => {
                          e.preventDefault()
                          document.getElementById(h.id)?.scrollIntoView({ behavior: "smooth", block: "start" })
                        }}
                        className={cn(
                          "block text-xs text-slate-600 hover:text-slate-950 truncate py-0.5 transition-colors",
                          h.level === 2 && "pl-2.5",
                          h.level === 3 && "pl-5 text-[11px] text-slate-500",
                        )}
                      >
                        {h.text}
                      </a>
                    ))}
                  </nav>
                </div>
              </aside>
            )}
          </div>
        )}

        {activeItem.type === "canvas" && (
          <KnowledgeCanvasEditor initialItem={activeItem} readOnly={true} />
        )}

        {activeItem.type === "dashboard" && DashboardComponent && (
          <DashboardComponent />
        )}

        {/* Comments */}
        {activeItem.status === "published" && (
          <KnowledgeCommentsSection
            item={activeItem}
            session={session}
            onAddComment={async (content) => {
              if (!session) return
              const res = await addKnowledgeComment(activeItem.id, content, session)
              if (res.success && res.item) {
                setActiveItem(res.item)
                setItems(getCachedKnowledgeIndex(session))
              } else {
                toast.error("Không thể gửi bình luận", res.message)
              }
            }}
            onDeleteComment={async (cmtId) => {
              const res = await deleteKnowledgeComment(activeItem.id, cmtId)
              if (res.success && res.item) {
                setActiveItem(res.item)
                setItems(getCachedKnowledgeIndex(session))
              } else {
                toast.error("Không thể xóa bình luận", res.message)
              }
            }}
            onToggleLock={async (locked) => {
              const res = await toggleKnowledgeCommentsLock(activeItem.id, locked)
              if (res.success && res.item) {
                setActiveItem(res.item)
                setItems(getCachedKnowledgeIndex(session))
                toast.success(locked ? "Đã khóa bình luận" : "Đã mở lại bình luận")
              } else {
                toast.error("Không thể cập nhật", res.message)
              }
            }}
          />
        )}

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
      </div>
    )
  }

  // ─── LIBRARY VIEW (UNIFIED REUI / FLUX AGENTOPS FRAME) ──────────────────────
  const typeTabs: Array<{ id: "all" | KnowledgeType; label: string; count: number }> = [
    { id: "all", label: "Tất cả", count: typeCounts.all },
    { id: "doc", label: "Tài liệu", count: typeCounts.doc },
    { id: "canvas", label: "Canvas Flow", count: typeCounts.canvas },
    { id: "dashboard", label: "Dashboard", count: typeCounts.dashboard },
  ]

  return (
    <div className="w-full space-y-6">
      <PageHeader
        breadcrumb={{ parent: "MBBank UX Platform", current: "Knowledge" }}
        title="Knowledge"
        subtitle={
          <div className="flex flex-wrap items-center gap-1.5">
            <span>
              <strong className="font-bold text-slate-800 tabular-nums">{typeCounts.all}</strong> nội dung hiển thị
            </span>
            <span className="mx-0.5 text-slate-300">•</span>
            <span>{typeCounts.doc} tài liệu</span>
            <span className="mx-0.5 text-slate-300">•</span>
            <span>{typeCounts.canvas} canvas flow</span>
            <span className="mx-0.5 text-slate-300">•</span>
            <span>{typeCounts.dashboard} dashboard</span>
          </div>
        }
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
                  <ChevronDown className="h-3.5 w-3.5 opacity-80" />
                </Button>
                {createMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg z-30">
                    <button
                      type="button"
                      onClick={() => handleStartCreate("doc")}
                      className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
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
                      className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
                    >
                      <GitBranch className="h-4 w-4 text-violet-600 shrink-0" />
                      <div>
                        <p className="font-semibold">Canvas Flow</p>
                        <p className="text-[11px] text-slate-500">Kéo-thả sơ đồ luồng</p>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        }
      />

      {/* Unified Frame Container matching TrackRequestPage */}
      <div
        data-slot="frame"
        className="relative flex flex-col bg-white rounded-2xl border border-slate-200/90 shadow-xs"
      >
        {/* Top Underline Tabs */}
        <div
          role="tablist"
          aria-label="Phân loại nội dung Knowledge"
          className="flex items-center gap-5 px-4 sm:px-5 border-b border-slate-200/80 bg-white rounded-t-2xl overflow-x-auto select-none"
        >
          {typeTabs.map((tab) => {
            const isActive = typeFilter === tab.id
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setTypeFilter(tab.id)}
                className={cn(
                  "relative py-3 text-[13px] flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer",
                  isActive ? "font-semibold text-slate-900" : "font-medium text-slate-500 hover:text-slate-800",
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-medium transition-colors tabular-nums",
                    isActive ? "bg-slate-100 text-slate-900 font-semibold" : "bg-slate-100/80 text-slate-500",
                  )}
                >
                  {tab.count}
                </span>
                {isActive && (
                  <motion.div
                    layoutId="knowledge-type-tab-underline"
                    transition={springs.indicator}
                    className="absolute left-0 right-0 bottom-0 h-[2px] bg-slate-900 rounded-full"
                  />
                )}
              </button>
            )
          })}
        </div>

        {/* Toolbar (Search + Filter Popover + View Switcher) */}
        <div className="flex flex-col gap-2.5 bg-slate-50/50 px-3 sm:px-4 py-2.5 border-b border-slate-200/80 lg:flex-row lg:items-center lg:justify-between relative z-20">
          <div className="relative flex items-center rounded-lg border border-transparent bg-slate-100/70 hover:bg-slate-100 focus-within:bg-white focus-within:border-slate-300 focus-within:ring-2 focus-within:ring-slate-900/5 h-8 w-full min-w-0 sm:max-w-xs focus-within:sm:max-w-sm transition-all duration-200">
            <div className="flex items-center justify-center pl-3 text-slate-400">
              <Search className="size-3.5" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tài liệu, tag, tác giả..."
              className="h-8 w-full border-0 bg-transparent px-2.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <AnimatePresence>
              {searchQuery && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.7 }}
                  onClick={() => setSearchQuery("")}
                  className="mr-2 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                  title="Xóa tìm kiếm"
                >
                  <X className="size-3.5" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            {/* Bộ lọc Popover */}
            <div className="relative" ref={filterPopoverRef}>
              <button
                type="button"
                onClick={() => setFilterPopoverOpen((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1.5 h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer",
                  activeFilterCount > 0 || filterPopoverOpen
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                )}
              >
                <Filter className="h-3.5 w-3.5" />
                <span>Bộ lọc</span>
                {activeFilterCount > 0 && (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white/20 px-1 text-[10px] font-bold">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {filterPopoverOpen && (
                <div className="absolute right-0 mt-1.5 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl z-30 space-y-3.5">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-900">Lọc nội dung Knowledge</span>
                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={clearAllFilters}
                        className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        Đặt lại tất cả
                      </button>
                    )}
                  </div>

                  {/* Scope */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">Phạm vi</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "all", label: "Tất cả" },
                          { id: "mine", label: "Bài của tôi" },
                          ...(canCreate ? [{ id: "draft" as const, label: "Bản nháp" }] : []),
                          { id: "internal", label: "Nội bộ UX" },
                        ] satisfies Array<{ id: "all" | "mine" | "draft" | "internal"; label: string }>
                      ).map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => setScopeFilter(sc.id)}
                          className={cn(
                            "rounded-lg px-2.5 py-1 text-[11px] font-medium border cursor-pointer transition-colors",
                            scopeFilter === sc.id
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
                          )}
                        >
                          {sc.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Category */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">Danh mục</span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCategoryFilter("all")}
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-[11px] font-medium border cursor-pointer transition-colors",
                          categoryFilter === "all"
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
                        )}
                      >
                        Mọi danh mục
                      </button>
                      {KNOWLEDGE_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategoryFilter(categoryFilter === cat ? "all" : cat)}
                          className={cn(
                            "rounded-lg px-2.5 py-1 text-[11px] font-medium border cursor-pointer transition-colors",
                            categoryFilter === cat
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
                          )}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tags */}
                  {allTags.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold text-slate-500">Tags phổ biến</span>
                      <div className="flex flex-wrap gap-1.5">
                        {allTags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => setTagFilter(tagFilter === tag ? "all" : tag)}
                            className={cn(
                              "rounded-lg px-2 py-0.5 text-[11px] font-medium border cursor-pointer transition-colors",
                              tagFilter === tag
                                ? "border-violet-600 bg-violet-600 text-white"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                            )}
                          >
                            #{tag}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Segmented View Mode Switcher: Lưới | Danh sách */}
            <div className="flex items-center rounded-lg bg-slate-100/90 p-0.5 border border-slate-200/80 text-xs select-none">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-all cursor-pointer",
                  viewMode === "grid" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900",
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Lưới</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-all cursor-pointer",
                  viewMode === "list" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900",
                )}
              >
                <List className="h-3.5 w-3.5" />
                <span>Danh sách</span>
              </button>
            </div>
          </div>
        </div>

        {/* Active Filter Chips (only when filtered) */}
        {activeFilterCount > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-slate-100 bg-slate-50/30 text-[11px]">
            <span className="text-slate-400 font-medium mr-1">Đang lọc:</span>
            {scopeFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 border border-slate-200/80 px-2 py-0.5 font-medium text-slate-700">
                <span>
                  {scopeFilter === "mine" ? "Bài của tôi" : scopeFilter === "draft" ? "Bản nháp" : "Nội bộ UX"}
                </span>
                <button type="button" onClick={() => setScopeFilter("all")} className="text-slate-400 hover:text-slate-800 cursor-pointer"><X className="h-3 w-3" /></button>
              </span>
            )}
            {categoryFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 border border-slate-200/80 px-2 py-0.5 font-medium text-slate-700">
                <span>{categoryFilter}</span>
                <button type="button" onClick={() => setCategoryFilter("all")} className="text-slate-400 hover:text-slate-800 cursor-pointer"><X className="h-3 w-3" /></button>
              </span>
            )}
            {tagFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 border border-violet-200/80 px-2 py-0.5 font-medium text-violet-700">
                <span>#{tagFilter}</span>
                <button type="button" onClick={() => setTagFilter("all")} className="text-violet-400 hover:text-violet-800 cursor-pointer"><X className="h-3 w-3" /></button>
              </span>
            )}
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-blue-600 hover:text-blue-700 font-semibold ml-1 cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          </div>
        )}

        {/* Content Body */}
        {filteredItems.length === 0 ? (
          <div className="p-6">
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
          </div>
        ) : viewMode === "list" ? (
          <div className="divide-y divide-slate-100">
            {filteredItems.map((item) => {
              const typeMeta = TYPE_BADGE_META[item.type]
              return (
                <div
                  key={item.id}
                  onClick={() => openItemById(item.id)}
                  className="group flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className={cn("inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold shrink-0", typeMeta.badgeClass)}>
                      <typeMeta.icon className="h-3 w-3" />
                      <span>{typeMeta.label}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 truncate group-hover:text-[#1057FB] transition-colors">
                          {item.title}
                        </h3>
                        {item.status === "draft" && <Badge variant="warning" size="xs">Nháp</Badge>}
                        {item.aiEnabled && item.status === "published" && (
                          <Badge variant="purple" size="xs" icon={<Bot className="h-3 w-3" />}>AI</Badge>
                        )}
                      </div>
                      {item.summary && (
                        <p className="text-xs text-slate-500 truncate mt-0.5">{item.summary}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 text-[11px] text-slate-500">
                    <span className="hidden md:inline-block rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                      {item.category}
                    </span>
                    <KnowledgeVisibilityBadge visibility={item.visibility} allowedRoles={item.allowedRoles} compact />
                    <div className="hidden sm:flex items-center gap-1.5">
                      <UserAvatar name={item.authorName} avatarUrl={item.authorAvatar} size="xs" />
                      <span className="font-medium text-slate-700 max-w-[110px] truncate">{item.authorName}</span>
                    </div>
                    <span className="tabular-nums">{formatRelativeDate(item.updatedAt)}</span>
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      {item.commentsLocked ? <Lock className="h-3 w-3 text-amber-500" /> : <MessageSquare className="h-3 w-3" />}
                      <span className="tabular-nums">{item.commentCount || 0}</span>
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredItems.map((item) => {
              const typeMeta = TYPE_BADGE_META[item.type]
              const dotClass =
                item.type === "doc"
                  ? "bg-blue-600"
                  : item.type === "canvas"
                    ? "bg-violet-600"
                    : "bg-emerald-600"
              const coverSrc = getDefaultKnowledgeCover(item)

              return (
                <article
                  key={item.id}
                  onClick={() => openItemById(item.id)}
                  className="group relative isolate flex h-full min-h-[20rem] sm:min-h-[22.5rem] lg:min-h-[25rem] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-900 p-0 shadow-none cursor-pointer"
                >
                  {/* Full-bleed background photo + smooth zoom on hover */}
                  <img
                    src={coverSrc}
                    alt={item.title}
                    loading="lazy"
                    className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-out motion-safe:group-hover:scale-105 motion-reduce:transition-none"
                  />

                  {/* Bottom contrast scrim */}
                  <div
                    className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/15 to-black/88"
                    aria-hidden="true"
                  />

                  {/* Ambient radial highlight */}
                  <div
                    className="absolute inset-0 bg-[radial-gradient(circle_at_20%_12%,rgba(255,255,255,0.18),transparent_28%),radial-gradient(circle_at_90%_0%,rgba(37,99,235,0.2),transparent_24%)] opacity-80"
                    aria-hidden="true"
                  />

                  {/* Card Content Overlay */}
                  <div className="relative z-20 flex h-full min-h-[20rem] sm:min-h-[22.5rem] lg:min-h-[25rem] flex-col justify-between p-6">
                    {/* Top row: ReUI white pill badge + minimal capability pills */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/95 hover:bg-white px-3 py-1 text-xs font-semibold text-slate-900 shadow-sm shadow-black/10 transition-colors">
                        <span className={cn("size-2 rounded-full shrink-0", dotClass)} aria-hidden="true" />
                        <span>{typeMeta.label}</span>
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.status === "draft" && (
                          <span className="rounded-full bg-amber-400/95 px-2.5 py-0.5 text-[11px] font-semibold text-slate-950 shadow-xs">
                            Nháp
                          </span>
                        )}
                        {item.aiEnabled && item.status === "published" && (
                          <span
                            title="Đã bật cho AI Chats tham khảo"
                            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/45 px-2 py-0.5 text-[11px] font-medium text-white/95 backdrop-blur-md"
                          >
                            <Bot className="h-3 w-3 text-violet-300" />
                            <span>AI</span>
                          </span>
                        )}
                        {item.visibility !== "all" && (
                          <span
                            title={
                              item.visibility === "internal"
                                ? "Nội bộ UX (Admin, Design Owner, Designer)"
                                : `Chỉ định: ${(item.allowedRoles || []).join(", ")}`
                            }
                            className="inline-flex items-center justify-center rounded-full border border-white/15 bg-black/45 p-1.5 text-white/90 backdrop-blur-md"
                          >
                            {item.visibility === "internal" ? (
                              <Shield className="h-3 w-3" />
                            ) : (
                              <Users className="h-3 w-3" />
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Bottom Editorial Text Block */}
                    <div className="flex min-w-0 flex-col gap-2.5">
                      <span className="text-[11px] font-medium tracking-[0.12em] text-white/75 uppercase truncate">
                        {item.category}
                      </span>

                      <h3 className="text-xl sm:text-2xl leading-tight font-semibold text-white tracking-tight line-clamp-2">
                        {item.title}
                      </h3>

                      <div className="flex items-center justify-between gap-2 pt-1 text-xs text-white/75">
                        <div className="flex items-center gap-2 min-w-0">
                          <UserAvatar name={item.authorName} avatarUrl={item.authorAvatar} size="xs" />
                          <span className="truncate font-medium text-white/90">{item.authorName}</span>
                          <span className="text-white/40">·</span>
                          <span className="shrink-0 tabular-nums">{formatRelativeDate(item.updatedAt)}</span>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          {item.type === "canvas" && (
                            <span className="tabular-nums text-[11px] text-white/70">
                              {item.previewNodes ?? 0} khối
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            {item.commentsLocked ? (
                              <Lock className="h-3.5 w-3.5 text-amber-300" />
                            ) : (
                              <MessageSquare className="h-3.5 w-3.5" />
                            )}
                            <span className="tabular-nums">{item.commentCount || 0}</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
