import React, { useRef, useState } from "react"
import {
  ArrowLeft,
  Bold,
  Bot,
  CheckSquare,
  Code,
  Columns,
  Eye,
  FileEdit,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  List,
  Loader2,
  MessageSquare,
  MessageSquareQuote,
  Save,
  Send,
  Table,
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
  const [mode, setMode] = useState<"write" | "split" | "preview">("split")
  const [saving, setSaving] = useState(false)
  const [uploadingImg, setUploadingImg] = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const coverInputRef = useRef<HTMLInputElement>(null)

  const insertSnippet = (before: string, after = "", placeholder = "") => {
    const el = textareaRef.current
    if (!el) {
      setContent((prev) => `${prev}\n${before}${placeholder}${after}`)
      return
    }
    const start = el.selectionStart
    const end = el.selectionEnd
    const selected = content.slice(start, end) || placeholder
    const next = content.slice(0, start) + before + selected + after + content.slice(end)
    setContent(next)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + before.length, start + before.length + selected.length)
    })
  }

  const handleUploadImage = async (file: File, isCover = false) => {
    setUploadingImg(true)
    try {
      const res = await uploadFileToDrive(file, "UX_Knowledge_Hub")
      const uploadedUrl = res?.fileUrl || res?.thumbnailUrl || res?.downloadUrl
      if (res?.success && uploadedUrl) {
        if (isCover) {
          setCoverUrl(uploadedUrl)
        } else {
          insertSnippet(`\n![${file.name}](${uploadedUrl})\n`)
        }
        toast.success("Đã tải ảnh lên Drive", file.name)
      } else {
        toast.error("Không thể tải ảnh", res?.error || "Vui lòng thử lại.")
      }
    } catch {
      toast.error("Lỗi tải ảnh lên Drive")
    } finally {
      setUploadingImg(false)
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
        aiEnabled: targetStatus === "published" ? aiEnabled : false,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Sticky Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <Button type="button" variant="outline" size="sm" onClick={onCancel} className="h-8 gap-1.5 text-xs">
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
                { id: "write", label: "Viết", icon: FileEdit },
                { id: "split", label: "Chia đôi", icon: Columns },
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
                    mode === m.id ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900",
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
            className="h-8 gap-1.5 text-xs"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Lưu nháp</span>
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() => handleSubmit("published")}
            className="h-8 gap-1.5 bg-slate-900 text-white hover:bg-slate-800 text-xs"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{saving ? "Đang lưu..." : "Xuất bản"}</span>
          </Button>
        </div>
      </div>

      {/* Metadata & Governance Card */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 space-y-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Tiêu đề tài liệu..."
              className="w-full text-lg sm:text-xl font-bold text-slate-950 placeholder:text-slate-400 border-b border-slate-200 pb-2 focus:border-slate-900 focus:outline-none"
            />
            <textarea
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              rows={2}
              placeholder="Mô tả ngắn gọn nội dung tài liệu (hiển thị trên thẻ Card Grid)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:outline-none resize-none"
            />
          </div>

          <div className="lg:col-span-4 space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Danh mục</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-xs font-medium text-slate-800 focus:outline-none focus:border-slate-400"
              >
                {KNOWLEDGE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Ảnh bìa (tùy chọn)</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={coverUrl}
                  onChange={(e) => setCoverUrl(e.target.value)}
                  placeholder="Dán link ảnh hoặc tải lên..."
                  className="flex-1 h-9 rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-xs text-slate-800 focus:outline-none focus:border-slate-400"
                />
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) handleUploadImage(f, true)
                    e.target.value = ""
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingImg}
                  onClick={() => coverInputRef.current?.click()}
                  className="h-9 px-2.5 text-xs shrink-0"
                >
                  {uploadingImg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Tags */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">Tags:</span>
          {tags.map((tag) => (
            <span
              key={tag}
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
            placeholder="+ Thêm tag rồi Enter"
            className="h-7 rounded-lg border border-dashed border-slate-300 px-2.5 text-xs text-slate-700 focus:border-slate-500 focus:outline-none"
          />
        </div>

        {/* Visibility + AI Chats Sync */}
        <div className="pt-2 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-800">Chế độ xem & Cài đặt bài viết</span>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!commentsLocked}
                  onChange={(e) => setCommentsLocked(!e.target.checked)}
                  className="accent-slate-900 rounded"
                />
                <MessageSquare className="h-3.5 w-3.5 text-slate-600" />
                <span>Cho phép bình luận</span>
              </label>
              <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiEnabled}
                  onChange={(e) => setAiEnabled(e.target.checked)}
                  className="accent-violet-600 rounded"
                />
                <Bot className="h-3.5 w-3.5 text-violet-600" />
                <span>Cho AI Chats tham khảo khi đã xuất bản</span>
              </label>
            </div>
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
      </div>

      {/* Markdown Toolbar + Editor / Preview */}
      <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-2xs">
        {mode !== "preview" && (
          <div className="flex flex-wrap items-center gap-1 border-b border-slate-200/80 bg-slate-50/70 px-3 py-2">
            <button type="button" onClick={() => insertSnippet("# ", "", "Tiêu đề lớn")} title="Heading 1" className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"><Heading1 className="h-4 w-4" /></button>
            <button type="button" onClick={() => insertSnippet("## ", "", "Tiêu đề mục")} title="Heading 2" className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"><Heading2 className="h-4 w-4" /></button>
            <button type="button" onClick={() => insertSnippet("### ", "", "Tiêu đề nhỏ")} title="Heading 3" className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"><Heading3 className="h-4 w-4" /></button>
            <span className="h-4 w-px bg-slate-200 mx-1" />
            <button type="button" onClick={() => insertSnippet("**", "**", "in đậm")} title="Bold" className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"><Bold className="h-4 w-4" /></button>
            <button type="button" onClick={() => insertSnippet("*", "*", "in nghiêng")} title="Italic" className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"><Italic className="h-4 w-4" /></button>
            <button type="button" onClick={() => insertSnippet("- ", "", "Mục danh sách")} title="Bullet List" className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"><List className="h-4 w-4" /></button>
            <button type="button" onClick={() => insertSnippet("- [ ] ", "", "Việc cần làm")} title="Checklist" className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"><CheckSquare className="h-4 w-4" /></button>
            <span className="h-4 w-px bg-slate-200 mx-1" />
            <button type="button" onClick={() => insertSnippet("\n| Cột 1 | Cột 2 |\n| --- | --- |\n| Giá trị | Mô tả |\n")} title="Table" className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"><Table className="h-4 w-4" /></button>
            <button type="button" onClick={() => insertSnippet("\n> [!NOTE]\n> ", "", "Ghi chú quan trọng")} title="Callout" className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"><MessageSquareQuote className="h-4 w-4" /></button>
            <button type="button" onClick={() => insertSnippet("\n```ts\n", "\n```\n", "// Code")} title="Code Block" className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"><Code className="h-4 w-4" /></button>
            <button type="button" onClick={() => insertSnippet("\n```mermaid\nflowchart LR\n  A[Bắt đầu] --> B[Xử lý]\n  B --> C[Hoàn thành]\n```\n")} title="Mermaid Diagram" className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700 cursor-pointer"><GitBranch className="h-4 w-4" /></button>
            <span className="h-4 w-px bg-slate-200 mx-1" />
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) handleUploadImage(f, false)
                e.target.value = ""
              }}
            />
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={uploadingImg}
              title="Chèn ảnh (tải lên Google Drive)"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200/70 cursor-pointer"
            >
              {uploadingImg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
              <span>Chèn ảnh</span>
            </button>
          </div>
        )}

        <div className={cn("grid min-h-[460px]", mode === "split" ? "grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80" : "grid-cols-1")}>
          {mode !== "preview" && (
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="# Tiêu đề mục&#10;&#10;Viết nội dung Markdown tại đây..."
              className="w-full min-h-[460px] p-5 font-mono text-xs sm:text-[13px] text-slate-800 leading-relaxed focus:outline-none resize-y bg-white"
            />
          )}
          {mode !== "write" && (
            <div className="p-5 sm:p-6 bg-white overflow-y-auto max-h-[680px]">
              {content.trim() ? (
                <KnowledgeDocRenderer markdown={content} />
              ) : (
                <p className="text-xs text-slate-400 italic">Bản xem trước sẽ hiển thị tại đây...</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
