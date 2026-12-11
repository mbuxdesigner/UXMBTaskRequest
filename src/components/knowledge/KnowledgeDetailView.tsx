import React, { useEffect, useMemo, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Edit3,
  Info,
  Link2,
  List,
  MessageSquare,
  Pin,
  Shield,
  Trash2,
  Users,
  X,
} from "lucide-react"
import type { UserSession } from "@/services/otpAuthService"
import { getDefaultKnowledgeCover, getFallbackKnowledgeCover } from "@/services/knowledgeService"
import type { KnowledgeItem, KnowledgeItemMeta } from "@/types/knowledge"
import { getKnowledgeDashboardByKey } from "@/components/knowledge/dashboards/registry"
import {
  extractTocHeadings,
  KnowledgeDocRenderer,
} from "@/components/knowledge/KnowledgeDocRenderer"
import { KnowledgeImage } from "@/components/knowledge/KnowledgeImage"
import { KnowledgeCanvasEditor } from "@/components/knowledge/KnowledgeCanvasEditor"
import { KnowledgeVisibilityControl } from "@/components/knowledge/KnowledgeVisibilityControl"
import { KnowledgeCommentsSection } from "@/components/knowledge/KnowledgeCommentsSection"
import {
  DEFAULT_TINT_BY_TYPE,
  extractCoverTintRgb,
  getCachedCoverTint,
  isValidRgbTuple,
  TYPE_LABEL_AND_DOT,
  type RgbTuple,
} from "@/components/knowledge/KnowledgeEditorialCard"
import { UserAvatar } from "@/components/common/UserAvatar"
import { Button } from "@/components/ui/button"
import { easings, springs } from "@/lib/motion"
import { cn } from "@/lib/utils"

export interface KnowledgeDetailViewProps {
  item: KnowledgeItem
  allVisibleItems: KnowledgeItemMeta[]
  session: UserSession | null
  canEdit: boolean
  canDelete: boolean
  canManageVis: boolean
  canPin?: boolean
  formattedDate: string
  formatDate: (iso: string) => string
  onBack: () => void
  onOpenRelated: (id: string) => void
  onSelectTag: (tag: string) => void
  onCopyLink: () => void
  onTogglePin?: () => void
  onEdit: () => void
  onRequestDelete: () => void
  onUpdateVisibility: (
    visibility: KnowledgeItem["visibility"],
    allowedRoles?: KnowledgeItem["allowedRoles"],
  ) => Promise<void>
  onAddComment: (content: string) => Promise<void>
  onDeleteComment: (commentId: string) => Promise<void>
  onToggleCommentsLock: (locked: boolean) => Promise<void>
}

function estimateReadMinutes(markdown?: string): number {
  const words = String(markdown || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#*_`>\-|[\]()]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length
  return Math.max(1, Math.round(words / 200))
}

export function KnowledgeDetailView({
  item,
  allVisibleItems,
  session,
  canEdit,
  canDelete,
  canManageVis,
  canPin = false,
  formattedDate,
  formatDate,
  onBack,
  onOpenRelated,
  onSelectTag,
  onCopyLink,
  onTogglePin,
  onEdit,
  onRequestDelete,
  onUpdateVisibility,
  onAddComment,
  onDeleteComment,
  onToggleCommentsLock,
}: KnowledgeDetailViewProps) {
  const [visibilityEditorOpen, setVisibilityEditorOpen] = useState(false)
  const [infoSheetOpen, setInfoSheetOpen] = useState(false)
  const coverSrc = getDefaultKnowledgeCover(item)
  const fallbackRgb = DEFAULT_TINT_BY_TYPE[item.type]
  const persistedRgb = isValidRgbTuple(item.coverTintRgb) ? item.coverTintRgb : undefined
  const [tintRgb, setTintRgb] = useState<RgbTuple>(
    () => persistedRgb ?? getCachedCoverTint(coverSrc) ?? fallbackRgb,
  )

  useEffect(() => {
    setVisibilityEditorOpen(false)
    setInfoSheetOpen(false)
  }, [item.id])

  useEffect(() => {
    if (!infoSheetOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInfoSheetOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [infoSheetOpen])

  useEffect(() => {
    let active = true
    if (persistedRgb) {
      setTintRgb(persistedRgb)
      return () => {
        active = false
      }
    }
    const cached = getCachedCoverTint(coverSrc)
    if (cached) {
      setTintRgb(cached)
      return () => {
        active = false
      }
    }
    setTintRgb(fallbackRgb)
    extractCoverTintRgb(coverSrc, fallbackRgb).then((rgb) => {
      if (active) setTintRgb(rgb)
    })
    return () => {
      active = false
    }
  }, [coverSrc, fallbackRgb, persistedRgb])

  const relatedItems = useMemo(() => {
    const currentTags = new Set((item.tags || []).map((t) => t.toLowerCase()))
    return allVisibleItems
      .filter((candidate) => candidate.id !== item.id)
      .map((candidate) => {
        let score = candidate.category === item.category ? 2 : 0
        ;(candidate.tags || []).forEach((tag) => {
          if (currentTags.has(tag.toLowerCase())) score += 1
        })
        return { candidate, score }
      })
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score
        return String(b.candidate.updatedAt).localeCompare(String(a.candidate.updatedAt))
      })
      .slice(0, 3)
      .map((entry) => entry.candidate)
  }, [allVisibleItems, item.category, item.id, item.tags])

  const [r, g, b] = tintRgb
  const typeMeta = TYPE_LABEL_AND_DOT[item.type]
  const dashboardEntry = item.dashboardKey ? getKnowledgeDashboardByKey(item.dashboardKey) : undefined
  const DashboardComponent = dashboardEntry?.component
  const readMinutes = item.type === "doc" ? estimateReadMinutes(item.content) : null
  const isDoc = item.type === "doc"
  const tocHeadings = useMemo(
    () => (isDoc ? extractTocHeadings(item.content || "") : []),
    [isDoc, item.content],
  )

  // ─── FULL-VIEWPORT CANVAS MODE + COLLAPSIBLE OVERLAY INFO SHEET ───────────
  if (item.type === "canvas") {
    const commentCount = Array.isArray(item.comments) ? item.comments.length : 0

    return (
      <div className="w-full">
        <KnowledgeCanvasEditor
          key={item.id}
          initialItem={item}
          readOnly={true}
          fullViewport={true}
          onBack={onBack}
          headerRightExtra={
            <>
              {canPin && onTogglePin && (
                <button
                  type="button"
                  onClick={onTogglePin}
                  title={item.pinned ? "Bỏ ghim bài viết" : "Ghim bài viết"}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors cursor-pointer",
                    item.pinned
                      ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                  )}
                >
                  <Pin className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">{item.pinned ? "Bỏ ghim" : "Ghim"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onCopyLink}
                title="Copy link"
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Copy link</span>
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={onEdit}
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Chỉnh sửa</span>
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={onRequestDelete}
                  title="Xóa bài viết"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setInfoSheetOpen((v) => !v)}
                aria-expanded={infoSheetOpen}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer",
                  infoSheetOpen
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                )}
              >
                <Info className="h-3.5 w-3.5" />
                <span>Thông tin</span>
                {item.status === "published" && !item.commentsLocked && commentCount > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums",
                      infoSheetOpen ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700",
                    )}
                  >
                    {commentCount}
                  </span>
                )}
              </button>
            </>
          }
          overlaySheet={
            <AnimatePresence>
              {infoSheetOpen && (
                <>
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    onClick={() => setInfoSheetOpen(false)}
                    className="absolute inset-0 z-40 bg-slate-950/20 backdrop-blur-[1px]"
                  />
                  <motion.aside
                    initial={{ x: "100%" }}
                    animate={{ x: 0 }}
                    exit={{ x: "100%" }}
                    transition={springs.gentle}
                    className="select-text absolute top-0 right-0 bottom-0 z-50 flex w-full max-w-[440px] flex-col border-l border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-2xl"
                  >
                    {/* Sticky Sheet Header */}
                    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <Info className="h-4 w-4 text-slate-700" />
                        <h2 className="text-sm font-bold text-slate-900">Thông tin bài viết</h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInfoSheetOpen(false)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                      >
                        <span>Thu gọn</span>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Scrollable Sheet Content */}
                    <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
                      {/* Compact Adaptive Cover Banner */}
                      <div
                        style={{ backgroundColor: `rgb(${r}, ${g}, ${b})` }}
                        className="relative h-40 w-full overflow-hidden rounded-xl border border-black/10 shadow-xs"
                      >
                        <KnowledgeImage
                          src={coverSrc}
                          fallbackSrc={getFallbackKnowledgeCover(item)}
                          alt={item.title}
                          className="absolute inset-0 size-full object-cover"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-[66%] backdrop-blur-lg"
                          style={{
                            WebkitMaskImage:
                              "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 38%, black 75%)",
                            maskImage:
                              "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 38%, black 75%)",
                          }}
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background: `linear-gradient(180deg, rgba(${r},${g},${b},0.08) 0%, rgba(${r},${g},${b},0.42) 45%, rgba(${r},${g},${b},0.92) 100%)`,
                          }}
                        />
                        <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2 p-4">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="inline-flex items-center rounded-full bg-white/95 px-2 py-0.5 font-semibold text-slate-900">
                              {item.category}
                            </span>
                            {item.pinned && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2 py-0.5 font-semibold text-slate-950">
                                <Pin className="h-2.5 w-2.5" />
                                <span>Đã ghim</span>
                              </span>
                            )}
                            {item.status === "draft" && (
                              <span className="rounded-full bg-amber-400/95 px-2 py-0.5 font-semibold text-slate-950">
                                Bản nháp
                              </span>
                            )}
                            {item.visibility !== "all" && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/40 px-2 py-0.5 font-medium text-white/95 backdrop-blur-md">
                                {item.visibility === "internal" ? (
                                  <>
                                    <Shield className="h-2.5 w-2.5 text-indigo-300" />
                                    <span>Nội bộ UX</span>
                                  </>
                                ) : (
                                  <>
                                    <Users className="h-2.5 w-2.5 text-sky-300" />
                                    <span>{(item.allowedRoles || []).join(", ") || "Giới hạn"}</span>
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                          <h3 className="text-lg font-semibold leading-snug text-white line-clamp-2">
                            {item.title}
                          </h3>
                        </div>
                      </div>

                      {/* Author Pill */}
                      <div className="inline-flex w-full items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5">
                        <UserAvatar
                          name={item.authorName}
                          avatarUrl={item.authorAvatar}
                          size="lg"
                          className="size-8 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {item.authorName}
                          </p>
                          <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                            <span>{item.authorRole}</span>
                            <span className="h-3 w-px bg-slate-300" aria-hidden="true" />
                            <span className="tabular-nums">{formattedDate}</span>
                          </p>
                        </div>
                      </div>

                      {/* Summary */}
                      {item.summary && (
                        <p className="text-sm leading-relaxed text-slate-600">
                          {item.summary}
                        </p>
                      )}

                      {/* Tags */}
                      {(item.tags || []).length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(item.tags || []).map((tag) => (
                            <motion.button
                              key={tag}
                              type="button"
                              whileHover={{ y: -1 }}
                              whileTap={{ scale: 0.94 }}
                              transition={springs.snappy}
                              onClick={() => {
                                setInfoSheetOpen(false)
                                onSelectTag(tag)
                              }}
                              className="inline-flex items-center rounded-full bg-slate-100 hover:bg-slate-200/80 px-2.5 py-0.5 text-xs text-slate-700 transition-colors cursor-pointer"
                            >
                              #{tag}
                            </motion.button>
                          ))}
                        </div>
                      )}

                      {/* Comments */}
                      {item.status === "published" && !item.commentsLocked && (
                        <KnowledgeCommentsSection
                          item={item}
                          session={session}
                          onAddComment={onAddComment}
                          onDeleteComment={onDeleteComment}
                          onToggleLock={onToggleCommentsLock}
                        />
                      )}

                      {/* Related Posts */}
                      {relatedItems.length > 0 && (
                        <section className="space-y-2 border-t border-slate-100 pt-4">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                            Xem thêm trong Knowledge
                          </h4>
                          <div className="divide-y divide-slate-100">
                            {relatedItems.map((rel) => {
                              const relType = TYPE_LABEL_AND_DOT[rel.type]
                              return (
                                <button
                                  key={rel.id}
                                  type="button"
                                  onClick={() => {
                                    setInfoSheetOpen(false)
                                    onOpenRelated(rel.id)
                                  }}
                                  className="group flex w-full items-center justify-between gap-3 py-2.5 text-left cursor-pointer"
                                >
                                  <div className="min-w-0">
                                    <p className="text-[11px] text-slate-400">
                                      {rel.category} · {relType.label}
                                    </p>
                                    <p className="truncate text-xs font-semibold text-slate-800 group-hover:text-blue-600">
                                      {rel.title}
                                    </p>
                                  </div>
                                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-blue-600" />
                                </button>
                              )
                            })}
                          </div>
                        </section>
                      )}
                    </div>
                  </motion.aside>
                </>
              )}
            </AnimatePresence>
          }
        />
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-5 pb-10">
      {/* ─── TOP NAVIGATION & ACTION BAR (Outside Cover Image) ─── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          tactile
          onClick={onBack}
          className="h-9 gap-1.5 rounded-xl border-slate-200/90 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-950 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Quay lại Knowledge Hub</span>
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          {canPin && onTogglePin && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              tactile
              onClick={onTogglePin}
              className={cn(
                "h-8 gap-1.5 rounded-lg text-xs cursor-pointer",
                item.pinned
                  ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  : "bg-white",
              )}
            >
              <Pin className="h-3.5 w-3.5" />
              <span>{item.pinned ? "Bỏ ghim" : "Ghim bài"}</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            tactile
            onClick={onCopyLink}
            className="h-8 gap-1.5 rounded-lg bg-white text-xs cursor-pointer"
          >
            <Link2 className="h-3.5 w-3.5" />
            <span>Copy link</span>
          </Button>
          {item.dashboardKey && canManageVis && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              tactile
              onClick={() => setVisibilityEditorOpen((v) => !v)}
              className="h-8 gap-1.5 rounded-lg bg-white text-xs cursor-pointer"
            >
              <Shield className="h-3.5 w-3.5 text-violet-600" />
              <span>Chế độ xem</span>
            </Button>
          )}
          {canEdit && !item.dashboardKey && (
            <Button
              type="button"
              size="sm"
              tactile
              onClick={onEdit}
              className="h-8 gap-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Chỉnh sửa</span>
            </Button>
          )}
          {canDelete && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              tactile
              onClick={onRequestDelete}
              className="h-8 gap-1.5 rounded-lg bg-white text-rose-600 hover:bg-rose-50 border-rose-200 text-xs cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa</span>
            </Button>
          )}
        </div>
      </div>

      {/* ─── MAIN DETAIL CONTENT (2-Column Editorial Layout for Doc, Full Width for Dashboard) ─── */}
      {isDoc ? (
        <div className="flex w-full flex-col lg:flex-row items-start gap-6 xl:gap-7">
          {/* LEFT PRIMARY COLUMN (Full-Width Document Sheet) */}
          <div className="flex flex-1 min-w-0 w-full flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
            <header className="flex w-full min-w-0 flex-col">
              <motion.div
                initial={{ opacity: 0, scale: 0.985, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={springs.gentle}
                style={{ backgroundColor: `rgb(${r}, ${g}, ${b})` }}
                className="relative h-56 sm:h-64 xl:h-[300px] w-full overflow-hidden border-b border-slate-100 transition-colors duration-500"
              >
                <KnowledgeImage
                  src={coverSrc}
                  fallbackSrc={getFallbackKnowledgeCover(item)}
                  alt={item.title}
                  className="absolute inset-0 size-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] backdrop-blur-xl"
                  style={{
                    WebkitMaskImage:
                      "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 38%, black 75%)",
                    maskImage:
                      "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 38%, black 75%)",
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `linear-gradient(180deg, rgba(${r},${g},${b},0.08) 0%, rgba(${r},${g},${b},0.34) 42%, rgba(${r},${g},${b},0.90) 100%)`,
                  }}
                />
                <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col gap-3 p-5 sm:gap-3.5 sm:p-7 md:p-8">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-0.5 font-semibold text-slate-900 shadow-xs">
                      {item.category}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-2.5 py-0.5 font-medium text-white/95 backdrop-blur-md">
                      <span className={cn("size-1.5 rounded-full shrink-0", typeMeta.dotClass)} aria-hidden="true" />
                      <span>{typeMeta.label}</span>
                    </span>
                    {item.pinned && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2.5 py-0.5 font-semibold text-slate-950 shadow-xs">
                        <Pin className="h-3 w-3" />
                        <span>Đã ghim</span>
                      </span>
                    )}
                    {item.status === "draft" && (
                      <span className="rounded-full bg-amber-400/95 px-2.5 py-0.5 font-semibold text-slate-950 shadow-xs">
                        Bản nháp
                      </span>
                    )}
                    {item.aiEnabled && item.status === "published" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/40 px-2.5 py-0.5 font-medium text-white/95 backdrop-blur-md">
                        <Bot className="h-3 w-3 text-violet-300" />
                        <span>AI Chats</span>
                      </span>
                    )}
                    {item.visibility !== "all" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/40 px-2.5 py-0.5 font-medium text-white/95 backdrop-blur-md">
                        {item.visibility === "internal" ? (
                          <>
                            <Shield className="h-3 w-3 text-indigo-300" />
                            <span>Nội bộ UX</span>
                          </>
                        ) : (
                          <>
                            <Users className="h-3 w-3 text-sky-300" />
                            <span>{(item.allowedRoles || []).join(", ") || "Giới hạn"}</span>
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <h1 className="text-2xl sm:text-4xl md:text-[40px] leading-tight font-semibold tracking-tight text-balance text-white">
                    {item.title}
                  </h1>
                </div>
              </motion.div>
            </header>

            <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-6 sm:px-10 lg:px-12 py-7 sm:py-9">
              {/* Mobile Author Pill */}
              <div className="flex lg:hidden flex-wrap items-center justify-between gap-3">
                <div className="inline-flex w-fit max-w-full items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-100/80 px-3.5 py-2.5">
                  <UserAvatar
                    name={item.authorName}
                    avatarUrl={item.authorAvatar}
                    size="lg"
                    className="size-8 shrink-0"
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="line-clamp-1 text-sm font-medium text-slate-900">
                      {item.authorName}
                    </span>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-normal text-slate-500">
                      <span>{item.authorRole}</span>
                      <span className="h-3 w-px shrink-0 bg-slate-300" aria-hidden="true" />
                      <span className="tabular-nums">{formattedDate}</span>
                      {readMinutes !== null && (
                        <>
                          <span className="h-3 w-px shrink-0 bg-slate-300" aria-hidden="true" />
                          <span>{readMinutes} phút đọc</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </div>

            {item.summary && (
              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...springs.gentle, delay: 0.08 }}
                className="border-b border-slate-200/80 pb-5 text-base sm:text-lg leading-7 text-slate-600 text-pretty"
              >
                {item.summary}
              </motion.p>
            )}

            <article className="w-full min-w-0">
              <KnowledgeDocRenderer markdown={item.content || ""} variant="editorial" />
            </article>

            <footer className="flex w-full min-w-0 flex-col gap-7 pt-2">
              {(item.tags || []).length > 0 && (
                <div className="flex lg:hidden min-w-0 flex-wrap items-center gap-2">
                  <span className="mr-1 text-xs font-medium tracking-wide text-slate-500 uppercase">
                    Chủ đề
                  </span>
                  {(item.tags || []).map((tag) => (
                    <motion.button
                      key={tag}
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.94 }}
                      transition={springs.snappy}
                      onClick={() => onSelectTag(tag)}
                      className="inline-flex items-center rounded-full bg-slate-100 hover:bg-slate-200/80 px-2.5 py-0.5 text-xs font-normal text-slate-700 transition-colors cursor-pointer"
                    >
                      {tag}
                    </motion.button>
                  ))}
                </div>
              )}

              <div className="flex items-start gap-4 border-t border-slate-200/90 pt-6">
                <UserAvatar
                  name={item.authorName}
                  avatarUrl={item.authorAvatar}
                  size="xl"
                  className="size-11 shrink-0"
                />
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-sm font-semibold text-slate-900">
                    Biên soạn bởi {item.authorName}
                  </p>
                  <p className="max-w-[68ch] text-sm leading-6 text-slate-500 text-pretty">
                    {item.authorRole} · Cập nhật lần cuối {formattedDate} · Chuyên mục {item.category} trên MBBank UX Knowledge.
                  </p>
                </div>
              </div>

              {item.status === "published" && !item.commentsLocked && (
                <KnowledgeCommentsSection
                  item={item}
                  session={session}
                  onAddComment={onAddComment}
                  onDeleteComment={onDeleteComment}
                  onToggleLock={onToggleCommentsLock}
                />
              )}

              {relatedItems.length > 0 && (
                <section aria-labelledby="more-from-knowledge-mobile" className="flex lg:hidden w-full min-w-0 flex-col gap-4">
                  <h2
                    id="more-from-knowledge-mobile"
                    className="text-xl leading-snug font-semibold tracking-tight text-slate-900"
                  >
                    Xem thêm trong Knowledge
                  </h2>
                  <div className="flex w-full min-w-0 flex-col divide-y divide-slate-200/90 border-y border-slate-200/90">
                    {relatedItems.map((rel) => {
                      const relType = TYPE_LABEL_AND_DOT[rel.type]
                      return (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => onOpenRelated(rel.id)}
                          className="group flex w-full min-w-0 items-center justify-between gap-4 py-3.5 text-left cursor-pointer"
                        >
                          <span className="flex min-w-0 flex-col gap-1">
                            <span className="text-xs font-medium text-slate-500">
                              {rel.category} · {relType.label} · {formatDate(rel.updatedAt)}
                            </span>
                            <span className="line-clamp-2 text-sm font-medium text-slate-900 group-hover:text-blue-600">
                              {rel.title}
                            </span>
                          </span>
                          <ArrowRight className="size-4 shrink-0 text-slate-400 group-hover:text-blue-600" />
                        </button>
                      )
                    })}
                  </div>
                </section>
              )}
            </footer>
            </div>
          </div>

          {/* RIGHT STICKY EDITORIAL RAIL */}
          <aside className="hidden lg:flex w-80 xl:w-[340px] 2xl:w-[360px] shrink-0 flex-col gap-4 sticky top-20">
            {/* 1. Author & Metadata Card */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-3.5">
              <div className="flex items-center gap-3">
                <UserAvatar
                  name={item.authorName}
                  avatarUrl={item.authorAvatar}
                  size="lg"
                  className="size-9 shrink-0"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {item.authorName}
                  </p>
                  <p className="text-xs text-slate-500">{item.authorRole}</p>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Cập nhật</span>
                  <span className="font-medium text-slate-800 tabular-nums">{formattedDate}</span>
                </div>
                {readMinutes !== null && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Thời lượng đọc</span>
                    <span className="font-medium text-slate-800">{readMinutes} phút đọc</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Chuyên mục</span>
                  <span className="font-medium text-slate-800 truncate">{item.category}</span>
                </div>
              </div>

              {(item.tags || []).length > 0 && (
                <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                  {(item.tags || []).map((tag) => (
                    <motion.button
                      key={tag}
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.94 }}
                      transition={springs.snappy}
                      onClick={() => onSelectTag(tag)}
                      className="inline-flex items-center rounded-full bg-slate-100 hover:bg-slate-200/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
                    >
                      #{tag}
                    </motion.button>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Table of Contents */}
            {tocHeadings.length > 0 && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <List className="h-3.5 w-3.5" />
                  <span>Mục lục</span>
                </div>
                <nav aria-label="Mục lục bài viết" className="max-h-72 overflow-y-auto space-y-0.5">
                  {tocHeadings.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        document
                          .getElementById(h.id)
                          ?.scrollIntoView({ behavior: "smooth", block: "start" })
                      }}
                      className={cn(
                        "block w-full line-clamp-2 leading-snug rounded-lg py-1.5 pr-2 text-left text-xs transition-colors hover:bg-slate-100 hover:text-slate-950 cursor-pointer",
                        h.level === 1 && "pl-2 font-semibold text-slate-800",
                        h.level === 2 && "pl-4 font-medium text-slate-600",
                        h.level === 3 && "pl-6 text-slate-500",
                      )}
                    >
                      {h.text}
                    </button>
                  ))}
                </nav>
              </div>
            )}

            {/* 3. Related Posts */}
            {relatedItems.length > 0 && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Xem thêm trong Knowledge
                </p>
                <div className="divide-y divide-slate-100">
                  {relatedItems.map((rel) => {
                    const relType = TYPE_LABEL_AND_DOT[rel.type]
                    return (
                      <motion.button
                        key={rel.id}
                        type="button"
                        whileHover={{ x: 2 }}
                        whileTap={{ scale: 0.99 }}
                        transition={springs.snappy}
                        onClick={() => onOpenRelated(rel.id)}
                        className="group flex w-full items-center justify-between gap-2.5 py-2.5 text-left cursor-pointer"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[10.5px] text-slate-400">
                            {rel.category} · {relType.label}
                          </p>
                          <p className="line-clamp-2 text-xs font-semibold text-slate-800 group-hover:text-blue-600">
                            {rel.title}
                          </p>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-blue-600" />
                      </motion.button>
                    )
                  })}
                </div>
              </div>
            )}
          </aside>
        </div>
      ) : (
        <div className="flex w-full flex-col gap-6">
          {/* ─── HEADER: COVER HERO + AUTHOR PILL ─── */}
          <header className="flex w-full min-w-0 flex-col gap-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.985, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={springs.gentle}
              style={{ backgroundColor: `rgb(${r}, ${g}, ${b})` }}
              className="relative w-full overflow-hidden rounded-2xl border border-black/10 shadow-sm transition-colors duration-500 h-48 sm:h-56 md:h-64"
            >
          <img
            src={coverSrc}
            alt={item.title}
            className="absolute inset-0 size-full object-cover"
          />

          {/* Progressive blur under gradient */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] backdrop-blur-xl"
            style={{
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 38%, black 75%)",
              maskImage:
                "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 38%, black 75%)",
            }}
          />

          {/* Adaptive color gradient scrim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: `linear-gradient(180deg, rgba(${r},${g},${b},0.08) 0%, rgba(${r},${g},${b},0.34) 42%, rgba(${r},${g},${b},0.90) 100%)`,
            }}
          />

          {/* Bottom Overlay Content */}
          <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col gap-3 p-5 sm:gap-3.5 sm:p-7 md:p-8">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-0.5 font-semibold text-slate-900 shadow-xs">
                {item.category}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-2.5 py-0.5 font-medium text-white/95 backdrop-blur-md">
                <span className={cn("size-1.5 rounded-full shrink-0", typeMeta.dotClass)} aria-hidden="true" />
                <span>{typeMeta.label}</span>
              </span>
              {item.pinned && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2.5 py-0.5 font-semibold text-slate-950 shadow-xs">
                  <Pin className="h-3 w-3" />
                  <span>Đã ghim</span>
                </span>
              )}
              {item.status === "draft" && (
                <span className="rounded-full bg-amber-400/95 px-2.5 py-0.5 font-semibold text-slate-950 shadow-xs">
                  Bản nháp
                </span>
              )}
              {item.aiEnabled && item.status === "published" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/40 px-2.5 py-0.5 font-medium text-white/95 backdrop-blur-md">
                  <Bot className="h-3 w-3 text-violet-300" />
                  <span>AI Chats</span>
                </span>
              )}
              {item.visibility !== "all" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/40 px-2.5 py-0.5 font-medium text-white/95 backdrop-blur-md">
                  {item.visibility === "internal" ? (
                    <>
                      <Shield className="h-3 w-3 text-indigo-300" />
                      <span>Nội bộ UX</span>
                    </>
                  ) : (
                    <>
                      <Users className="h-3 w-3 text-sky-300" />
                      <span>{(item.allowedRoles || []).join(", ") || "Giới hạn"}</span>
                    </>
                  )}
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-4xl md:text-[42px] leading-tight font-semibold tracking-tight text-balance text-white">
              {item.title}
            </h1>
          </div>
        </motion.div>

        {/* Author Metadata Pill */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...springs.gentle, delay: 0.06 }}
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <div className="inline-flex w-fit max-w-full items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-100/80 px-3.5 py-2.5">
            <UserAvatar
              name={item.authorName}
              avatarUrl={item.authorAvatar}
              size="lg"
              className="size-8 shrink-0"
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="line-clamp-1 text-sm font-medium text-slate-900">
                {item.authorName}
              </span>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-normal text-slate-500">
                <span>{item.authorRole}</span>
                <span className="h-3 w-px shrink-0 bg-slate-300" aria-hidden="true" />
                <span className="tabular-nums">{formattedDate}</span>
                {readMinutes !== null && (
                  <>
                    <span className="h-3 w-px shrink-0 bg-slate-300" aria-hidden="true" />
                    <span>{readMinutes} phút đọc</span>
                  </>
                )}
              </p>
            </div>
          </div>
        </motion.div>

        {/* Admin Visibility Editor for Hand-coded Dashboard */}
        <AnimatePresence initial={false}>
          {item.dashboardKey && visibilityEditorOpen && canManageVis && (
            <motion.div
              initial={{ opacity: 0, height: 0, y: -6 }}
              animate={{ opacity: 1, height: "auto", y: 0 }}
              exit={{ opacity: 0, height: 0, y: -6 }}
              transition={{ duration: 0.22, ease: easings.easeOutCubic }}
              className="overflow-hidden"
            >
              <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">Phân quyền xem Dashboard</span>
                  <button
                    type="button"
                    onClick={() => setVisibilityEditorOpen(false)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <KnowledgeVisibilityControl
                  visibility={item.visibility}
                  allowedRoles={item.allowedRoles || []}
                  onChange={onUpdateVisibility}
                />
                <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!item.commentsLocked}
                    onChange={(e) => void onToggleCommentsLock(!e.target.checked)}
                    className="accent-slate-900 rounded"
                  />
                  <MessageSquare className="h-3.5 w-3.5 text-slate-600" />
                  <span>Cho phép bình luận</span>
                </label>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* ─── LEAD SUMMARY ─── */}
      {item.summary && (
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...springs.gentle, delay: 0.08 }}
          className="border-b border-slate-200/80 pb-6 text-base sm:text-lg leading-7 text-slate-600 text-pretty"
        >
          {item.summary}
        </motion.p>
      )}

      {/* ─── BODY BY TYPE ─── */}
      {item.type === "dashboard" && DashboardComponent && <DashboardComponent />}

      {/* ─── EDITORIAL FOOTER: TOPICS + AUTHOR BIO + COMMENTS + MORE ─── */}
      <footer className="flex w-full min-w-0 flex-col gap-8 pt-2">
        {(item.tags || []).length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-medium tracking-wide text-slate-500 uppercase">
              Chủ đề
            </span>
            {(item.tags || []).map((tag) => (
              <motion.button
                key={tag}
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.94 }}
                transition={springs.snappy}
                onClick={() => onSelectTag(tag)}
                className="inline-flex items-center rounded-full bg-slate-100 hover:bg-slate-200/80 px-2.5 py-0.5 text-xs font-normal text-slate-700 transition-colors cursor-pointer"
              >
                {tag}
              </motion.button>
            ))}
          </div>
        )}

        <div className="flex items-start gap-4 border-t border-slate-200/90 pt-6">
          <UserAvatar
            name={item.authorName}
            avatarUrl={item.authorAvatar}
            size="xl"
            className="size-11 shrink-0"
          />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm font-semibold text-slate-900">
              Biên soạn bởi {item.authorName}
            </p>
            <p className="max-w-[68ch] text-sm leading-6 text-slate-500 text-pretty">
              {item.authorRole} · Cập nhật lần cuối {formattedDate} · Chuyên mục {item.category} trên MBBank UX Knowledge.
            </p>
          </div>
        </div>

        {item.status === "published" && !item.commentsLocked && (
          <KnowledgeCommentsSection
            item={item}
            session={session}
            onAddComment={onAddComment}
            onDeleteComment={onDeleteComment}
            onToggleLock={onToggleCommentsLock}
          />
        )}

        {relatedItems.length > 0 && (
          <section aria-labelledby="more-from-knowledge-title" className="flex w-full min-w-0 flex-col gap-4">
            <h2
              id="more-from-knowledge-title"
              className="text-2xl leading-snug font-semibold tracking-tight text-slate-900"
            >
              Xem thêm trong Knowledge
            </h2>
            <div className="flex w-full min-w-0 flex-col divide-y divide-slate-200/90 border-y border-slate-200/90">
              {relatedItems.map((rel) => {
                const relType = TYPE_LABEL_AND_DOT[rel.type]
                return (
                  <motion.button
                    key={rel.id}
                    type="button"
                    whileHover={{ x: 3 }}
                    whileTap={{ scale: 0.99 }}
                    transition={springs.snappy}
                    onClick={() => onOpenRelated(rel.id)}
                    className="group flex w-full min-w-0 items-center justify-between gap-5 py-4 text-left outline-none cursor-pointer"
                  >
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                        <span>{rel.category}</span>
                        <span className="h-3 w-px shrink-0 bg-slate-300" aria-hidden="true" />
                        <span>{relType.label}</span>
                        <span className="h-3 w-px shrink-0 bg-slate-300" aria-hidden="true" />
                        <span className="tabular-nums">{formatDate(rel.updatedAt)}</span>
                      </span>
                      <span className="line-clamp-2 text-base leading-snug font-medium text-slate-900 underline-offset-4 group-hover:text-blue-600 group-hover:underline group-focus-visible:text-blue-600 group-focus-visible:underline">
                        {rel.title}
                      </span>
                      {rel.summary && (
                        <span className="line-clamp-2 text-sm leading-6 text-slate-500 text-pretty">
                          {rel.summary}
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center self-center text-slate-400 group-hover:text-blue-600 group-focus-visible:text-blue-600">
                      <ArrowRight className="size-5 transition-transform duration-200 ease-out motion-safe:group-hover:translate-x-1" />
                    </span>
                  </motion.button>
                )
              })}
            </div>
          </section>
        )}
      </footer>
        </div>
      )}
    </div>
  )
}
