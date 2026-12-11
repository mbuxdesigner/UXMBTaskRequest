import React, { useEffect, useMemo, useRef, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code,
  Eye,
  ImagePlus,
  Loader2,
  MessageSquare,
  Pin,
  Save,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
  X,
} from "lucide-react"
import type { UserRole } from "@/data/mockData"
import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeItem,
  type KnowledgeStatus,
  type KnowledgeVisibility,
} from "@/types/knowledge"
import { uploadFileToDrive } from "@/services/googleSheetService"
import { KnowledgeDocRenderer } from "./KnowledgeDocRenderer"
import { KnowledgeImage } from "./KnowledgeImage"
import {
  DEFAULT_TINT_BY_TYPE,
  extractCoverTintRgb,
  isValidRgbTuple,
  setCachedCoverTint,
  type RgbTuple,
} from "./KnowledgeEditorialCard"
import { NotionBlockEditor } from "./NotionBlockEditor"
import { KnowledgeVisibilityControl } from "./KnowledgeVisibilityControl"
import {
  analyzeDocumentForBeautify,
  beautifyDocumentLocal,
  type BeautifyAnalysis,
  type BeautifyRuleId,
} from "./docBeautifier"
import { beautifyDocumentWithAI } from "./docBeautifierAI"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/components/ui/toast"
import { easings, springs } from "@/lib/motion"
import { normalizeDriveImageUrl } from "@/lib/driveImageUrl"
import { cn } from "@/lib/utils"

interface KnowledgeDocEditorProps {
  initialItem: KnowledgeItem
  onCancel: () => void
  onSave: (updated: KnowledgeItem) => Promise<void>
}

function SettingSwitch({
  checked,
  onChange,
  icon,
  label,
  hint,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  icon: React.ReactNode
  label: string
  hint?: string
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.985 }}
      transition={springs.snappy}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3 py-2.5 text-left hover:bg-slate-100/70 transition-colors cursor-pointer"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-800">{label}</p>
          {hint && <p className="text-[11px] text-slate-500 leading-snug">{hint}</p>}
        </div>
      </div>
      <span
        aria-checked={checked}
        role="switch"
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors",
          checked ? "justify-end bg-slate-900" : "justify-start bg-slate-300",
        )}
      >
        <motion.span
          layout
          transition={springs.snappy}
          className="inline-block h-4 w-4 rounded-full bg-white shadow-xs"
        />
      </span>
    </motion.button>
  )
}

export function KnowledgeDocEditor({
  initialItem,
  onCancel,
  onSave,
}: KnowledgeDocEditorProps) {
  const [title, setTitle] = useState(initialItem.title)
  const [summary, setSummary] = useState(initialItem.summary)
  const [category, setCategory] = useState(initialItem.category || KNOWLEDGE_CATEGORIES[0])
  const [tags, setTags] = useState<string[]>(initialItem.tags || [])
  const [tagInput, setTagInput] = useState("")
  const [coverUrl, setCoverUrl] = useState(initialItem.coverUrl || "")
  const [coverTintRgb, setCoverTintRgb] = useState<RgbTuple | undefined>(() =>
    isValidRgbTuple(initialItem.coverTintRgb) ? initialItem.coverTintRgb : undefined,
  )
  const [content, setContent] = useState(initialItem.content || "")
  const [visibility, setVisibility] = useState<KnowledgeVisibility>(initialItem.visibility)
  const [allowedRoles, setAllowedRoles] = useState<UserRole[]>(initialItem.allowedRoles || [])
  const [aiEnabled, setAiEnabled] = useState<boolean>(initialItem.aiEnabled)
  const [commentsLocked, setCommentsLocked] = useState<boolean>(Boolean(initialItem.commentsLocked))
  const [pinned, setPinned] = useState<boolean>(Boolean(initialItem.pinned))
  const [settingsOpen, setSettingsOpen] = useState(true)
  const [mode, setMode] = useState<"notion" | "markdown" | "preview">("notion")
  const [savingTarget, setSavingTarget] = useState<KnowledgeStatus | null>(null)
  const [uploadingCover, setUploadingCover] = useState(false)
  const isSaving = savingTarget !== null
  const isBusy = isSaving || uploadingCover
  const isPublished = initialItem.status === "published"
  const [localCoverPreview, setLocalCoverPreview] = useState("")
  const localCoverPreviewRef = useRef("")

  useEffect(() => {
    return () => {
      if (localCoverPreviewRef.current.startsWith("blob:")) {
        URL.revokeObjectURL(localCoverPreviewRef.current)
      }
    }
  }, [])

  const [analysis, setAnalysis] = useState<BeautifyAnalysis>(() =>
    analyzeDocumentForBeautify({
      title: initialItem.title,
      summary: initialItem.summary,
      content: initialItem.content || "",
      category: initialItem.category || KNOWLEDGE_CATEGORIES[0],
      tags: initialItem.tags || [],
    }),
  )
  const [assistantManualOpen, setAssistantManualOpen] = useState(false)
  const [dismissedSignature, setDismissedSignature] = useState<string | null>(null)
  const [detailsExpanded, setDetailsExpanded] = useState(false)
  const [beautifyingAI, setBeautifyingAI] = useState(false)
  const [undoSnapshot, setUndoSnapshot] = useState<{
    title: string
    summary: string
    content: string
    category: string
    tags: string[]
    appliedLabel: string
  } | null>(null)

  const coverInputRef = useRef<HTMLInputElement>(null)
  const summaryRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAnalysis(
        analyzeDocumentForBeautify({
          title,
          summary,
          content,
          category,
          tags,
        }),
      )
    }, 400)
    return () => window.clearTimeout(timer)
  }, [title, summary, content, category, tags])

  const wordCount = useMemo(() => {
    const clean = content
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[#*_`>\-|[\]()]/g, " ")
      .trim()
    return clean ? clean.split(/\s+/).filter(Boolean).length : 0
  }, [content])

  const autoDetectedVisible =
    wordCount >= 12 &&
    analysis.suggestions.length > 0 &&
    dismissedSignature !== analysis.signature
  const showAssistantCard = assistantManualOpen || autoDetectedVisible

  const handleApplyLocalBeautify = (onlyRules?: BeautifyRuleId[], customLabel?: string) => {
    const result = beautifyDocumentLocal(
      { title, summary, content, category, tags },
      onlyRules,
    )
    if (result.appliedRules.length === 0) {
      toast.info("Bài viết đã gọn đẹp", "Không phát hiện mục nào cần định dạng thêm.")
      return
    }
    setUndoSnapshot({
      title,
      summary,
      content,
      category,
      tags: [...tags],
      appliedLabel: customLabel || result.changeSummary.join(", "),
    })
    setSummary(result.summary)
    setContent(result.content)
    setCategory(result.category)
    setTags(result.tags)
    toast.success("Đã làm đẹp bài viết", result.changeSummary.join(" · "))
  }

  const handleApplyAIBeautify = async () => {
    if (wordCount < 5 || beautifyingAI) return
    setBeautifyingAI(true)
    try {
      const aiRes = await beautifyDocumentWithAI({
        title,
        summary,
        content,
        category,
        tags,
      })
      setUndoSnapshot({
        title,
        summary,
        content,
        category,
        tags: [...tags],
        appliedLabel: "AI làm đẹp cấu trúc",
      })
      setContent(aiRes.content)
      if (!summary.trim() && aiRes.summary) {
        setSummary(aiRes.summary)
      }
      if (aiRes.category && (category === KNOWLEDGE_CATEGORIES[0] || category === "Khác")) {
        setCategory(aiRes.category)
      }
      if (aiRes.tags && aiRes.tags.length > 0 && tags.length < 2) {
        const merged = Array.from(new Set([...tags, ...aiRes.tags])).slice(0, 6)
        setTags(merged)
      }
      toast.success("AI đã làm đẹp bài viết", "Bạn có thể bấm Hoàn tác nếu muốn quay lại bản trước.")
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể kết nối AI lúc này."
      toast.error("AI làm đẹp chưa sẵn sàng", msg)
    } finally {
      setBeautifyingAI(false)
    }
  }

  const handleUndoBeautify = () => {
    if (!undoSnapshot) return
    setTitle(undoSnapshot.title)
    setSummary(undoSnapshot.summary)
    setContent(undoSnapshot.content)
    setCategory(undoSnapshot.category)
    setTags(undoSnapshot.tags)
    setUndoSnapshot(null)
    toast.info("Đã hoàn tác", "Khôi phục lại nội dung trước khi làm đẹp.")
  }

  const ensureImageFileName = (file: File): File => {
    if (/\.[a-z0-9]+$/i.test(file.name)) return file
    const extByMime: Record<string, string> = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/jpg": "jpg",
      "image/webp": "webp",
      "image/gif": "gif",
      "image/svg+xml": "svg",
    }
    const ext = extByMime[file.type.toLowerCase()] || "png"
    const base = (file.name || `image_${Date.now()}`).replace(/\.+$/, "")
    return new File([file], `${base}.${ext}`, { type: file.type || `image/${ext}` })
  }

  const uploadDriveImage = async (file: File): Promise<string | null> => {
    try {
      const uploadFile = ensureImageFileName(file)
      const res = await uploadFileToDrive(uploadFile, "UX_Knowledge_Hub")
      const rawUrl =
        res?.directUrl ||
        res?.thumbnailUrl ||
        (res?.fileId
          ? `https://lh3.googleusercontent.com/d/${encodeURIComponent(res.fileId)}=w1600`
          : undefined) ||
        res?.fileUrl ||
        res?.downloadUrl
      if (res?.success && rawUrl) {
        toast.success("Đã tải ảnh lên Drive", uploadFile.name)
        return normalizeDriveImageUrl(rawUrl)
      }
      toast.error("Không thể tải ảnh", res?.error || "Vui lòng thử lại.")
      return null
    } catch {
      toast.error("Lỗi tải ảnh lên Drive")
      return null
    }
  }

  const handleCoverUpload = async (file: File) => {
    const previewUrl = URL.createObjectURL(file)
    if (localCoverPreviewRef.current.startsWith("blob:")) {
      URL.revokeObjectURL(localCoverPreviewRef.current)
    }
    localCoverPreviewRef.current = previewUrl
    setLocalCoverPreview(previewUrl)
    setUploadingCover(true)
    const [extractedTint, url] = await Promise.all([
      extractCoverTintRgb(previewUrl, DEFAULT_TINT_BY_TYPE.doc),
      uploadDriveImage(file),
    ])
    setCoverTintRgb(extractedTint)
    setUploadingCover(false)
    if (url) {
      setCachedCoverTint(url, extractedTint)
      setCoverUrl(url)
    }
  }

  const handleAddTag = () => {
    const clean = tagInput.trim()
    if (!clean || tags.includes(clean)) {
      setTagInput("")
      return
    }
    setTags([...tags, clean])
    setTagInput("")
  }

  const handleSubmit = async (targetStatus: KnowledgeStatus) => {
    if (isBusy) return
    if (!title.trim()) {
      toast.error("Vui lòng nhập tiêu đề bài viết")
      return
    }
    setSavingTarget(targetStatus)
    try {
      await onSave({
        ...initialItem,
        title: title.trim(),
        summary: summary.trim(),
        category,
        tags,
        coverUrl: coverUrl.trim() || undefined,
        coverTintRgb: coverUrl.trim() ? coverTintRgb : undefined,
        content,
        status: targetStatus,
        visibility,
        allowedRoles: visibility === "custom" ? allowedRoles : undefined,
        commentsLocked,
        pinned,
        pinnedAt: pinned ? initialItem.pinnedAt || new Date().toISOString() : undefined,
        aiEnabled: targetStatus === "published" ? aiEnabled : false,
      })
    } finally {
      setSavingTarget(null)
    }
  }

  return (
    <div className="w-full space-y-4 pb-10">
      {/* Full-width Sticky Top Action Bar */}
      <div className="sticky top-2 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/95 px-4 py-2.5 shadow-sm backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            tactile
            onClick={onCancel}
            className="h-8 gap-1.5 text-xs cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại</span>
          </Button>
          <Badge variant={initialItem.status === "published" ? "success" : "warning"} size="xs">
            {initialItem.status === "published" ? "Đã đăng" : "Bản nháp"}
          </Badge>
          <span className="hidden sm:inline text-xs text-slate-400 tabular-nums">
            · {wordCount} từ
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-slate-100 p-0.5 rounded-lg flex items-center gap-0.5">
            {(
              [
                { id: "notion", label: "Soạn thảo", icon: Sparkles },
                { id: "markdown", label: "Markdown", icon: Code },
                { id: "preview", label: "Xem trước", icon: Eye },
              ] as const
            ).map((m) => {
              const Icon = m.icon
              const active = mode === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={cn(
                    "relative inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors",
                    active ? "text-slate-900" : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="kb-doc-editor-mode-pill"
                      transition={springs.indicator}
                      className="absolute inset-0 rounded-md bg-white shadow-2xs"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">{m.label}</span>
                </button>
              )
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            tactile
            aria-pressed={showAssistantCard}
            onClick={() => {
              if (showAssistantCard) {
                setAssistantManualOpen(false)
                if (analysis.suggestions.length > 0) {
                  setDismissedSignature(analysis.signature)
                }
              } else {
                setDismissedSignature(null)
                setAssistantManualOpen(true)
              }
            }}
            className={cn(
              "h-8 gap-1.5 text-xs cursor-pointer",
              showAssistantCard &&
                "border-violet-600 bg-violet-600 text-white hover:bg-violet-700 hover:text-white",
            )}
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Làm đẹp</span>
            {analysis.suggestions.length > 0 && (
              <span
                className={cn(
                  "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums",
                  showAssistantCard
                    ? "bg-white/20 text-white"
                    : "bg-violet-100 text-violet-700",
                )}
              >
                {analysis.suggestions.length}
              </span>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            tactile
            aria-pressed={settingsOpen}
            onClick={() => setSettingsOpen((v) => !v)}
            className={cn(
              "h-8 gap-1.5 text-xs cursor-pointer",
              settingsOpen && "border-slate-900 bg-slate-900 text-white hover:bg-slate-800 hover:text-white",
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cài đặt</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            tactile
            disabled={isBusy}
            aria-busy={savingTarget === "draft"}
            onClick={() => handleSubmit("draft")}
            className={cn(
              "h-8 gap-1.5 text-xs cursor-pointer",
              savingTarget === "draft" && "disabled:opacity-85 border-slate-300 bg-slate-50 text-slate-900",
            )}
          >
            {savingTarget === "draft" ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Đang lưu nháp...</span>
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                <span>Lưu nháp</span>
              </>
            )}
          </Button>
          <Button
            type="button"
            size="sm"
            tactile
            disabled={isBusy}
            aria-busy={savingTarget === "published" || uploadingCover}
            onClick={() => handleSubmit("published")}
            className={cn(
              "h-8 gap-1.5 bg-slate-900 text-white hover:bg-slate-800 text-xs cursor-pointer",
              (savingTarget === "published" || uploadingCover) && "disabled:opacity-85",
            )}
          >
            {uploadingCover ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Đang tải ảnh...</span>
              </>
            ) : savingTarget === "published" ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{isPublished ? "Đang cập nhật..." : "Đang xuất bản..."}</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                <span>{isPublished ? "Cập nhật" : "Xuất bản"}</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Hidden Cover File Input */}
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void handleCoverUpload(f)
          e.target.value = ""
        }}
      />

      {/* 2-Column Editorial Studio */}
      <div className="flex flex-col xl:flex-row items-start gap-5">
        {/* LEFT: Clean Document Sheet */}
        <div className="flex-1 min-w-0 w-full rounded-2xl border border-slate-200/80 bg-white shadow-2xs overflow-visible min-h-[calc(100vh-148px)]">
          <AnimatePresence initial={false}>
            {(coverUrl || localCoverPreview) && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22, ease: easings.easeOutCubic }}
                className="overflow-hidden rounded-t-2xl"
              >
                <div className="group relative h-44 sm:h-56 w-full overflow-hidden border-b border-slate-100 bg-slate-100">
                  <KnowledgeImage
                    src={coverUrl || localCoverPreview}
                    fallbackSrc={localCoverPreview || undefined}
                    alt={title || "Cover"}
                    className="size-full object-cover"
                  />
                  <div className="absolute top-3 right-3 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => coverInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md hover:bg-black/80 cursor-pointer"
                    >
                      {uploadingCover ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="h-3.5 w-3.5" />
                      )}
                      <span>Đổi ảnh bìa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCoverUrl("")
                        setCoverTintRgb(undefined)
                        if (localCoverPreviewRef.current.startsWith("blob:")) {
                          URL.revokeObjectURL(localCoverPreviewRef.current)
                          localCoverPreviewRef.current = ""
                        }
                        setLocalCoverPreview("")
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md hover:bg-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Xóa</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="mx-auto w-full max-w-[760px] px-6 sm:px-14 py-8 sm:py-10">
            {!coverUrl && (
              <div className="mb-3">
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
                >
                  {uploadingCover ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5" />
                  )}
                  <span>Thêm ảnh bìa</span>
                </button>
              </div>
            )}

            {/* Giant Borderless Notion Title (auto-grow CSS Grid) */}
            <div className="grid w-full">
              <div
                aria-hidden="true"
                className="col-start-1 row-start-1 invisible whitespace-pre-wrap break-words pointer-events-none select-none m-0 py-1 text-3xl sm:text-4xl font-bold tracking-tight leading-[1.25]"
              >
                {title ? (title.endsWith("\n") ? `${title} ` : title) : " "}
              </div>
              <textarea
                rows={1}
                value={title}
                onChange={(e) => setTitle(e.target.value.replace(/\r?\n/g, " "))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    summaryRef.current?.focus()
                  }
                }}
                placeholder="Tiêu đề tài liệu..."
                className="col-start-1 row-start-1 m-0 w-full resize-none overflow-hidden bg-transparent py-1 text-3xl sm:text-4xl font-bold text-slate-950 placeholder:text-slate-300 tracking-tight leading-[1.25] focus:outline-none"
              />
            </div>

            {/* Summary Lead (auto-grow CSS Grid) */}
            <div className="mt-2 grid w-full">
              <div
                aria-hidden="true"
                className="col-start-1 row-start-1 invisible whitespace-pre-wrap break-words pointer-events-none select-none m-0 text-sm sm:text-base leading-relaxed"
              >
                {summary ? (summary.endsWith("\n") ? `${summary} ` : summary) : " "}
              </div>
              <textarea
                ref={summaryRef}
                rows={1}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Mô tả ngắn gọn nội dung tài liệu (hiển thị trên thẻ Card & đầu bài viết)..."
                className="col-start-1 row-start-1 m-0 w-full resize-none overflow-hidden bg-transparent text-sm sm:text-base text-slate-500 placeholder:text-slate-300 leading-relaxed focus:outline-none"
              />
            </div>

            <div className="my-5 border-t border-slate-100" />

            {/* Undo Banner + Auto-Detect & Beautify Assistant */}
            <AnimatePresence initial={false}>
              {undoSnapshot && (
                <motion.div
                  key="beautify-undo-banner"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={springs.snappy}
                  className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/90 bg-emerald-50/80 px-3.5 py-2 text-xs text-emerald-900"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span className="truncate font-medium">
                      Đã làm đẹp bài viết · {undoSnapshot.appliedLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleUndoBeautify}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 border border-emerald-200 hover:bg-emerald-100/70 transition-colors cursor-pointer"
                    >
                      <Undo2 className="h-3 w-3" />
                      <span>Hoàn tác</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setUndoSnapshot(null)}
                      aria-label="Đóng thông báo hoàn tác"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              )}

              {showAssistantCard && (
                <motion.div
                  key="beautify-assistant-card"
                  initial={{ opacity: 0, y: -8, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.99 }}
                  transition={springs.gentle}
                  className="mb-5 rounded-2xl border border-violet-200/80 bg-gradient-to-br from-violet-50/75 via-white to-indigo-50/40 p-3.5 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                        <Wand2 className="h-3.5 w-3.5" />
                      </span>
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="text-xs font-bold text-slate-900">
                          {analysis.suggestions.length > 0
                            ? `Phát hiện ${analysis.suggestions.length} điểm có thể làm đẹp`
                            : "Bài viết đã gọn đẹp"}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums",
                            analysis.score >= 88
                              ? "bg-emerald-100 text-emerald-700"
                              : analysis.score >= 68
                                ? "bg-amber-100 text-amber-800"
                                : "bg-violet-100 text-violet-800",
                          )}
                        >
                          {analysis.score}/100 · {analysis.scoreLabel}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        tactile
                        disabled={analysis.suggestions.length === 0}
                        onClick={() => handleApplyLocalBeautify()}
                        className="h-7 gap-1 rounded-lg bg-violet-600 px-2.5 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-45 cursor-pointer"
                      >
                        <Wand2 className="h-3 w-3" />
                        <span>Làm đẹp nhanh</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        tactile
                        disabled={wordCount < 5 || beautifyingAI}
                        onClick={() => void handleApplyAIBeautify()}
                        className="h-7 gap-1 rounded-lg border-violet-200 bg-white px-2.5 text-[11px] font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-45 cursor-pointer"
                      >
                        {beautifyingAI ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        <span>{beautifyingAI ? "Đang xử lý..." : "AI làm đẹp"}</span>
                      </Button>

                      {analysis.suggestions.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setDetailsExpanded((v) => !v)}
                          title={detailsExpanded ? "Thu gọn chi tiết" : "Xem chi tiết đề xuất"}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200/80 bg-white text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          {detailsExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setAssistantManualOpen(false)
                          if (analysis.suggestions.length > 0) {
                            setDismissedSignature(analysis.signature)
                          }
                        }}
                        title="Ẩn trợ lý làm đẹp"
                        aria-label="Ẩn trợ lý làm đẹp"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Quick 1-click suggestion chips */}
                  {analysis.suggestions.length > 0 && !detailsExpanded && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {analysis.suggestions.map((sug) => (
                        <button
                          key={sug.id}
                          type="button"
                          title={sug.description}
                          onClick={() => handleApplyLocalBeautify([sug.id], sug.shortLabel)}
                          className="inline-flex items-center gap-1 rounded-lg border border-violet-200/70 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-violet-400 hover:bg-violet-50 hover:text-violet-900 transition-colors cursor-pointer"
                        >
                          <Sparkles className="h-2.5 w-2.5 text-violet-500" />
                          <span>{sug.shortLabel}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Expanded detailed suggestions list */}
                  {analysis.suggestions.length > 0 && detailsExpanded && (
                    <div className="mt-3 space-y-1.5 border-t border-violet-100 pt-2.5">
                      {analysis.suggestions.map((sug) => (
                        <div
                          key={sug.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-white/90 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800">{sug.title}</p>
                            <p className="text-[11px] text-slate-500 leading-snug">
                              {sug.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleApplyLocalBeautify([sug.id], sug.shortLabel)}
                            className="shrink-0 rounded-lg bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-100 transition-colors cursor-pointer"
                          >
                            Áp dụng
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Main Editor Area */}
            <AnimatePresence mode="wait">
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: easings.easeOutCubic }}
              >
                {mode === "notion" && (
                  <NotionBlockEditor
                    value={content}
                    onChange={setContent}
                    onUploadImage={uploadDriveImage}
                  />
                )}

                {mode === "markdown" && (
                  <textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="# Tiêu đề mục&#10;&#10;Viết nội dung Markdown tại đây..."
                    className="w-full min-h-[480px] rounded-xl border border-slate-200 bg-slate-50/40 p-5 font-mono text-xs sm:text-[13px] text-slate-800 leading-relaxed focus:bg-white focus:border-slate-400 focus:outline-none resize-y"
                  />
                )}

                {mode === "preview" && (
                  <div className="pt-2">
                    {content.trim() ? (
                      <KnowledgeDocRenderer markdown={content} variant="editorial" />
                    ) : (
                      <p className="text-sm text-slate-400 italic">
                        Chưa có nội dung để xem trước...
                      </p>
                    )}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* RIGHT: Docked Settings Panel */}
        <AnimatePresence initial={false}>
          {settingsOpen && (
            <motion.aside
              initial={{ opacity: 0, x: 20, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 16, scale: 0.98 }}
              transition={springs.gentle}
              className="w-full xl:w-80 shrink-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-5 xl:sticky xl:top-16"
            >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Cài đặt bài viết
              </span>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Category */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Danh mục</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-medium text-slate-800 focus:bg-white focus:border-slate-400 focus:outline-none cursor-pointer"
              >
                {KNOWLEDGE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* Cover URL */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Ảnh bìa</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={coverUrl}
                  onChange={(e) => {
                    setCoverUrl(e.target.value)
                    setCoverTintRgb(undefined)
                  }}
                  placeholder="Dán link ảnh hoặc tải lên..."
                  className="h-8 flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 text-xs text-slate-700 focus:bg-white focus:border-slate-400 focus:outline-none"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingCover}
                  onClick={() => coverInputRef.current?.click()}
                  className="h-8 px-2.5 shrink-0 cursor-pointer"
                >
                  {uploadingCover ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
            </div>

            {/* Tags */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Tags</label>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  <AnimatePresence mode="popLayout">
                    {tags.map((tag) => (
                      <motion.span
                        key={tag}
                        layout
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        transition={springs.snappy}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                      >
                        <span>#{tag}</span>
                        <button
                          type="button"
                          onClick={() => setTags(tags.filter((t) => t !== tag))}
                          className="text-slate-400 hover:text-slate-800 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </motion.span>
                    ))}
                  </AnimatePresence>
                </div>
              )}
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    handleAddTag()
                  }
                }}
                placeholder="+ Thêm tag rồi nhấn Enter"
                className="h-8 w-full rounded-xl border border-dashed border-slate-300 bg-slate-50/40 px-2.5 text-xs text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-slate-500 focus:outline-none"
              />
            </div>

            {/* Toggles */}
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <span className="block text-xs font-semibold text-slate-700">Tùy chọn</span>
              <SettingSwitch
                checked={!commentsLocked}
                onChange={(next) => setCommentsLocked(!next)}
                icon={<MessageSquare className="h-4 w-4 text-slate-500" />}
                label="Cho phép bình luận"
                hint="Tắt để ẩn mục bình luận ở cuối bài"
              />
              <SettingSwitch
                checked={pinned}
                onChange={setPinned}
                icon={<Pin className="h-4 w-4 text-amber-500" />}
                label="Ghim lên đầu trang"
                hint="Hiển thị trong mục Bài viết đã ghim"
              />
              <SettingSwitch
                checked={aiEnabled}
                onChange={setAiEnabled}
                icon={<Bot className="h-4 w-4 text-violet-600" />}
                label="Đồng bộ AI Chats"
                hint="Cho phép AI tham khảo khi đã xuất bản"
              />
            </div>

            {/* Visibility */}
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <span className="block text-xs font-semibold text-slate-700">Phân quyền xem</span>
              <KnowledgeVisibilityControl
                stacked
                visibility={visibility}
                allowedRoles={allowedRoles}
                onChange={(v, roles) => {
                  setVisibility(v)
                  setAllowedRoles(roles)
                }}
              />
            </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
