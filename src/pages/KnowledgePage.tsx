import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Bot,
  ChevronDown,
  Edit3,
  FileText,
  GitBranch,
  Link2,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Shield,
  Trash2,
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
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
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
  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const [visibilityEditorOpen, setVisibilityEditorOpen] = useState(false)

  // Filters
  const [searchQuery, setSearchQuery] = useState("")
  const [typeFilter, setTypeFilter] = useState<"all" | KnowledgeType>("all")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [tagFilter, setTagFilter] = useState<string>("all")
  const [scopeFilter, setScopeFilter] = useState<"all" | "mine" | "draft" | "internal">("all")

  useEffect(() => {
    const syncAuth = () => setSession(getStoredSession())
    window.addEventListener("auth_session_changed", syncAuth)
    return () => window.removeEventListener("auth_session_changed", syncAuth)
  }, [])

  const refreshIndex = useCallback(async () => {
    const list = await fetchKnowledgeIndexFromCloud(getStoredSession())
    setItems(list)
  }, [])

  useEffect(() => {
    refreshIndex()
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

  const allTags = useMemo(() => {
    const counts = new Map<string, number>()
    items.forEach((it) => {
      ;(it.tags || []).forEach((t) => {
        counts.set(t, (counts.get(t) || 0) + 1)
      })
    })
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([tag]) => tag)
  }, [items])

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const userEmails = [session?.teamsEmail, session?.personalEmail]
      .map((e) => String(e || "").trim().toLowerCase())
      .filter(Boolean)

    return items.filter((item) => {
      if (!canViewKnowledgeItem(session, item)) return false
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
  }, [categoryFilter, items, scopeFilter, searchQuery, session, tagFilter, typeFilter])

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
    if (!window.confirm(`Xóa "${item.title}" khỏi Knowledge Hub?`)) return
    const res = await deleteKnowledgeItemToCloud(item)
    if (!res.success) {
      toast.error("Không thể xóa", res.message)
      return
    }
    setActiveItem(null)
    setIsEditing(false)
    setHashItemId(null)
    setItems(getCachedKnowledgeIndex(session))
    toast.success("Đã xóa bài viết", item.title)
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
        <div className="mx-auto w-full max-w-6xl space-y-4">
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
        <div className="mx-auto w-full max-w-6xl space-y-4">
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

    return (
      <div className="mx-auto w-full max-w-6xl space-y-5">
        {/* Top Detail Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-2xs">
          <div className="flex items-center gap-2.5">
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
              className="h-8 gap-1.5 text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Knowledge Hub</span>
            </Button>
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
            <Button type="button" variant="outline" size="sm" onClick={() => handleCopyLink(activeItem.id)} className="h-8 gap-1.5 text-xs">
              <Link2 className="h-3.5 w-3.5" />
              <span>Copy link</span>
            </Button>
            {activeItem.dashboardKey && canManageVis && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setVisibilityEditorOpen((v) => !v)}
                className="h-8 gap-1.5 text-xs"
              >
                <Shield className="h-3.5 w-3.5 text-violet-600" />
                <span>Chế độ xem</span>
              </Button>
            )}
            {canEdit && !activeItem.dashboardKey && (
              <Button type="button" size="sm" onClick={() => setIsEditing(true)} className="h-8 gap-1.5 bg-slate-900 text-white hover:bg-slate-800 text-xs">
                <Edit3 className="h-3.5 w-3.5" />
                <span>Chỉnh sửa</span>
              </Button>
            )}
            {canDelete && (
              <Button type="button" variant="outline" size="sm" onClick={() => handleDeleteItem(activeItem)} className="h-8 gap-1.5 text-rose-600 hover:bg-rose-50 border-rose-200 text-xs">
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa</span>
              </Button>
            )}
          </div>
        </div>

        {/* Admin Visibility Editor for Hand-coded Dashboard */}
        {activeItem.dashboardKey && visibilityEditorOpen && canManageVis && (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-3">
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
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-2xs space-y-3">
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
          <div className="pt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500 border-t border-slate-100">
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
            <article className={cn("rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-7 shadow-2xs", tocHeadings.length > 0 ? "lg:col-span-9" : "")}>
              <KnowledgeDocRenderer markdown={activeItem.content || ""} />
            </article>

            {tocHeadings.length > 0 && (
              <aside className="lg:col-span-3">
                <div className="sticky top-20 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-2">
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
      </div>
    )
  }

  // ─── LIBRARY CARD GRID VIEW ─────────────────────────────────────────────────
  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <PageHeader
        breadcrumbs={[{ label: "Resources" }, { label: "Knowledge" }]}
        title="Knowledge Hub"
        subtitle="Kho tài liệu quy chuẩn, Canvas kéo-thả flow và Dashboard báo cáo của đội ngũ UX"
        actions={
          canCreate ? (
            <div className="relative">
              <Button
                type="button"
                size="sm"
                onClick={() => setCreateMenuOpen((v) => !v)}
                className="h-9 gap-1.5 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                <span>Tạo mới</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-80" />
              </Button>
              {createMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg z-30">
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
          ) : null
        }
      />

      {/* Filter & Search Bar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Type Tabs */}
          <div className="bg-slate-100 p-1 rounded-xl flex flex-wrap items-center gap-1">
            {(
              [
                { id: "all", label: "Tất cả", icon: BookOpen },
                { id: "doc", label: "Doc", icon: FileText },
                { id: "canvas", label: "Canvas Flow", icon: GitBranch },
                { id: "dashboard", label: "Dashboard", icon: BarChart3 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon
              const active = typeFilter === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                    active ? "bg-white text-slate-950 shadow-2xs" : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>

          {/* Search + Category + Scope */}
          <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[260px]">
            <div className="flex items-center h-9 rounded-xl border border-slate-200 bg-slate-50/70 focus-within:bg-white focus-within:border-slate-400 px-3 gap-2 w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tài liệu, tag, tác giả..."
                className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery("")} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-medium text-slate-700 focus:outline-none"
            >
              <option value="all">Mọi danh mục</option>
              {KNOWLEDGE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as any)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-medium text-slate-700 focus:outline-none"
            >
              <option value="all">Phạm vi: Tất cả</option>
              <option value="mine">Bài của tôi</option>
              {canCreate && <option value="draft">Bản nháp</option>}
              <option value="internal">Nội bộ UX</option>
            </select>
          </div>
        </div>

        {/* Tag Filter Chips */}
        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
            <span className="text-[11px] font-semibold text-slate-400 mr-1">Tags:</span>
            <button
              type="button"
              onClick={() => setTagFilter("all")}
              className={cn(
                "rounded-lg px-2 py-0.5 text-[11px] font-medium cursor-pointer transition-colors",
                tagFilter === "all" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
              )}
            >
              Tất cả
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(tagFilter === tag ? "all" : tag)}
                className={cn(
                  "rounded-lg px-2 py-0.5 text-[11px] font-medium cursor-pointer transition-colors",
                  tagFilter === tag ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                )}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Card Grid */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center space-y-2">
          <BookOpen className="h-8 w-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">Không tìm thấy nội dung phù hợp</p>
          <p className="text-xs text-slate-500">Thử thay đổi bộ lọc hoặc tạo mới tài liệu đầu tiên.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredItems.map((item) => {
            const dashMeta = item.dashboardKey ? getKnowledgeDashboardByKey(item.dashboardKey) : undefined
            return (
              <div
                key={item.id}
                onClick={() => openItemById(item.id)}
                className="group rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-2xs hover:border-slate-300 hover:shadow-sm transition-all cursor-pointer flex flex-col"
              >
                {/* Visual Preview Header */}
                {item.type === "dashboard" ? (
                  <div className="h-28 bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 p-4 flex flex-col justify-between text-white">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[10.5px] font-semibold">
                        <BarChart3 className="h-3 w-3 text-blue-300" />
                        Dashboard
                      </span>
                      <div className="flex items-end gap-1 h-5">
                        <span className="w-1.5 h-2.5 rounded-xs bg-blue-400/80" />
                        <span className="w-1.5 h-4 rounded-xs bg-emerald-400/90" />
                        <span className="w-1.5 h-3 rounded-xs bg-violet-400/80" />
                        <span className="w-1.5 h-5 rounded-xs bg-blue-300" />
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-slate-200">
                      {(dashMeta?.previewMetrics || KNOWLEDGE_DASHBOARDS[0]?.previewMetrics || []).map((m) => (
                        <div key={m.label} className="rounded-lg bg-white/10 px-2.5 py-1">
                          <span className="text-slate-300 mr-1">{m.label}:</span>
                          <strong className="text-white">{m.value}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : item.type === "canvas" ? (
                  <div
                    className="h-28 bg-slate-50/90 border-b border-slate-100 p-3 flex flex-col justify-between"
                    style={{ backgroundImage: "radial-gradient(#CBD5E1 1px, transparent 1px)", backgroundSize: "14px 14px" }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 rounded-md bg-violet-100/90 text-violet-700 px-2 py-0.5 text-[10.5px] font-semibold">
                        <GitBranch className="h-3 w-3" />
                        Canvas Flow
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">
                        {item.previewNodes ?? 0} khối · {item.previewEdges ?? 0} nối
                      </span>
                    </div>
                    <div className="flex items-center justify-center gap-2 py-1">
                      <span className="h-6 w-14 rounded-lg border border-emerald-300 bg-white shadow-2xs" />
                      <span className="h-0.5 w-4 bg-slate-400" />
                      <span className="h-6 w-16 rounded-lg border border-blue-300 bg-white shadow-2xs" />
                      <span className="h-0.5 w-4 bg-slate-400" />
                      <span className="h-6 w-14 rounded-lg border border-amber-300 bg-white shadow-2xs" />
                    </div>
                  </div>
                ) : item.coverUrl ? (
                  <img src={item.coverUrl} alt={item.title} className="h-28 w-full object-cover border-b border-slate-100" />
                ) : (
                  <div className="h-28 bg-gradient-to-br from-blue-50/70 via-white to-violet-50/60 border-b border-slate-100 p-4 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 rounded-md bg-blue-100/80 text-blue-700 px-2 py-0.5 text-[10.5px] font-semibold">
                        <FileText className="h-3 w-3" />
                        Doc
                      </span>
                      {item.aiEnabled && item.status === "published" && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-violet-100 text-violet-700 px-1.5 py-0.5 text-[10px] font-semibold">
                          <Bot className="h-3 w-3" />
                          AI
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                      {item.summary || "Tài liệu chuẩn hóa và hướng dẫn thực hành UX MBBank."}
                    </p>
                  </div>
                )}

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10.5px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md">
                        {item.category}
                      </span>
                      {item.status === "draft" && (
                        <Badge variant="warning" size="xs">Nháp</Badge>
                      )}
                      <KnowledgeVisibilityBadge visibility={item.visibility} allowedRoles={item.allowedRoles} compact />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 line-clamp-2 group-hover:text-blue-600 transition-colors leading-snug">
                      {item.title}
                    </h3>
                    {item.summary && (
                      <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">{item.summary}</p>
                    )}
                  </div>

                  {/* Footer */}
                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <UserAvatar name={item.authorName} avatarUrl={item.authorAvatar} size="xs" />
                      <span className="truncate font-medium text-slate-700">{item.authorName}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span>{formatRelativeDate(item.updatedAt)}</span>
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        {item.commentsLocked ? <Lock className="h-3 w-3 text-amber-500" /> : <MessageSquare className="h-3 w-3" />}
                        <span>{item.commentCount || 0}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
