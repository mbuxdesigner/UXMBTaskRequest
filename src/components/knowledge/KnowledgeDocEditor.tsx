import React, { useRef, useState } from "react"
import {
  ArrowLeft,
  Bot,
  Code,
  Eye,
  ImagePlus,
  Loader2,
  MessageSquare,
  Pin,
  Save,
  Send,
  Shield,
  Sparkles,
  Trash2,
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
import { NotionBlockEditor } from "./NotionBlockEditor"
import { KnowledgeVisibilityControl } from "./KnowledgeVisibilityControl"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/components/ui/toast"
import { cn } from "@/lib/utils"

interface KnowledgeDocEditorProps {
  initialItem: KnowledgeItem
  onCancel: () => void
  onSave: (updated: KnowledgeItem) => Promise<void>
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
  const [content, setContent] = useState(initialItem.content || "")
  const [visibility, setVisibility] = useState<KnowledgeVisibility>(initialItem.visibility)
  const [allowedRoles, setAllowedRoles] = useState<UserRole[]>(initialItem.allowedRoles || [])
  const [aiEnabled, setAiEnabled] = useState<boolean>(initialItem.aiEnabled)
  const [commentsLocked, setCommentsLocked] = useState<boolean>(Boolean(initialItem.commentsLocked))
  const [pinned, setPinned] = useState<boolean>(Boolean(initialItem.pinned))
  const [visibilityOpen, setVisibilityOpen] = useState(false)
  const [mode, setMode] = useState<"notion" | "markdown" | "preview">("notion")
  const [saving, setSaving] = useState(false)
  const [uploadingCover, setUploadingCover] = useState(false)

  const coverInputRef = useRef<HTMLInputElement>(null)

  const uploadDriveImage = async (file: File): Promise<string | null> => {
    try {
      const res = await uploadFileToDrive(file, "UX_Knowledge_Hub")
      const uploadedUrl = res?.fileUrl || res?.thumbnailUrl || res?.downloadUrl
      if (res?.success && uploadedUrl) {
        toast.success("Đã tải ảnh lên Drive", file.name)
        return uploadedUrl
      }
      toast.error("Không thể tải ảnh", res?.error || "Vui lòng thử lại.")
      return null
    } catch {
      toast.error("Lỗi tải ảnh lên Drive")
      return null
    }
  }

  const handleCoverUpload = async (file: File) => {
    setUploadingCover(true)
    const url = await uploadDriveImage(file)
    setUploadingCover(false)
    if (url) setCoverUrl(url)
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
    if (!title.trim()) {
      toast.error("Vui lòng nhập tiêu đề bài viết")
      return
    }
    setSaving(true)
    try {
      await onSave({
        ...initialItem,
        title: title.trim(),
        summary: summary.trim(),
        category,
        tags,
        coverUrl: coverUrl.trim() || undefined,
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
      setSaving(false)
    }
  }

  const visibilityLabel =
    visibility === "all"
      ? "Công khai tất cả"
      : visibility === "internal"
        ? "Nội bộ UX"
        : `Chỉ định (${allowedRoles.length})`

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-10">
      {/* Sticky Top Action Bar */}
      <div className="sticky top-2 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/95 px-4 py-2.5 shadow-sm backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            className="h-8 gap-1.5 text-xs cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại</span>
          </Button>
          <Badge variant={initialItem.status === "published" ? "success" : "warning"} size="xs">
            {initialItem.status === "published" ? "Đã đăng" : "Bản nháp"}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-slate-100 p-0.5 rounded-lg flex items-center gap-0.5">
            {(
              [
                { id: "notion", label: "Notion", icon: Sparkles },
                { id: "markdown", label: "Markdown", icon: Code },
                { id: "preview", label: "Xem trước", icon: Eye },
              ] as const
            ).map((m) => {
              const Icon = m.icon
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition-all",
                    mode === m.id
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{m.label}</span>
                </button>
              )
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => handleSubmit("draft")}
            className="h-8 gap-1.5 text-xs cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Lưu nháp</span>
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() => handleSubmit("published")}
            className="h-8 gap-1.5 bg-slate-900 text-white hover:bg-slate-800 text-xs cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{saving ? "Đang lưu..." : "Xuất bản"}</span>
          </Button>
        </div>
      </div>

      {/* Notion-style Document Surface */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs overflow-visible">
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

        {/* Cover Image Banner */}
        {coverUrl ? (
          <div className="group relative h-44 sm:h-56 w-full overflow-hidden rounded-t-2xl border-b border-slate-100 bg-slate-100">
            <img
              src={coverUrl}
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
                onClick={() => setCoverUrl("")}
                className="inline-flex items-center gap-1 rounded-lg bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md hover:bg-rose-600 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* Page Header Area */}
        <div className="px-6 sm:px-14 pt-7 pb-4 space-y-4">
          {!coverUrl && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <button
                type="button"
                disabled={uploadingCover}
                onClick={() => coverInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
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

          {/* Giant Borderless Notion Title */}
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Tiêu đề tài liệu..."
            className="w-full text-2xl sm:text-4xl font-bold text-slate-950 placeholder:text-slate-300 tracking-tight focus:outline-none bg-transparent"
          />

          {/* Summary Lead */}
          <textarea
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            rows={2}
            placeholder="Mô tả ngắn gọn nội dung tài liệu (hiển thị trên thẻ Card & đầu bài viết)..."
            className="w-full resize-none bg-transparent text-sm sm:text-base text-slate-600 placeholder:text-slate-300 leading-relaxed focus:outline-none"
          />

          {/* Compact Notion Properties Row */}
          <div className="flex flex-wrap items-center gap-2 pt-2 pb-3 border-y border-slate-100 text-xs">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-7 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs font-medium text-slate-700 focus:outline-none hover:bg-slate-100 cursor-pointer"
            >
              {KNOWLEDGE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setVisibilityOpen((v) => !v)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium cursor-pointer transition-colors",
                visibilityOpen
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100",
              )}
            >
              <Shield className="h-3.5 w-3.5" />
              <span>{visibilityLabel}</span>
            </button>

            <label className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={!commentsLocked}
                onChange={(e) => setCommentsLocked(!e.target.checked)}
                className="accent-slate-900 rounded"
              />
              <MessageSquare className="h-3.5 w-3.5 text-slate-500" />
              <span>Cho phép bình luận</span>
            </label>

            <label className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="accent-amber-500 rounded"
              />
              <Pin className="h-3.5 w-3.5 text-amber-500" />
              <span>Ghim lên đầu</span>
            </label>

            <label className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={aiEnabled}
                onChange={(e) => setAiEnabled(e.target.checked)}
                className="accent-violet-600 rounded"
              />
              <Bot className="h-3.5 w-3.5 text-violet-600" />
              <span>Đồng bộ AI Chats</span>
            </label>
          </div>

          {visibilityOpen && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Phân quyền xem bài viết
                </span>
                <button
                  type="button"
                  onClick={() => setVisibilityOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <KnowledgeVisibilityControl
                visibility={visibility}
                allowedRoles={allowedRoles}
                onChange={(v, roles) => {
                  setVisibility(v)
                  setAllowedRoles(roles)
                }}
              />
            </div>
          )}

          {/* Tags */}
          <div className="flex flex-wrap items-center gap-1.5">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
              >
                <span>#{tag}</span>
                <button
                  type="button"
                  onClick={() => setTags(tags.filter((t) => t !== tag))}
                  className="text-slate-400 hover:text-slate-800 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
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
              placeholder="+ Thêm tag (Enter)"
              className="h-6 w-32 rounded-md border border-dashed border-slate-300 px-2 text-xs text-slate-700 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Main Editor Area */}
        <div className="px-6 sm:px-14 pb-12 pt-2">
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
        </div>
      </div>
    </div>
  )
}
