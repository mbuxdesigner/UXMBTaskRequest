import React, { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Lock, MessageSquare, Send, Trash2, Unlock } from "lucide-react"
import type { UserSession } from "@/services/otpAuthService"
import type { KnowledgeComment, KnowledgeItem } from "@/types/knowledge"
import {
  canCommentOnKnowledge,
  canDeleteKnowledgeComment,
  canLockKnowledgeComments,
} from "@/lib/knowledgePermissions"
import { UserAvatar } from "@/components/common/UserAvatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { springs } from "@/lib/motion"

interface KnowledgeCommentsSectionProps {
  item: KnowledgeItem
  session: UserSession | null
  onAddComment: (content: string) => Promise<void>
  onDeleteComment: (commentId: string) => Promise<void>
  onToggleLock: (locked: boolean) => Promise<void>
}

function formatCommentTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function KnowledgeCommentsSection({
  item,
  session,
  onAddComment,
  onDeleteComment,
  onToggleLock,
}: KnowledgeCommentsSectionProps) {
  const [draft, setDraft] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const canComment = canCommentOnKnowledge(session?.role, item)
  const canLock = canLockKnowledgeComments(session?.role)
  const comments: KnowledgeComment[] = Array.isArray(item.comments) ? item.comments : []

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft.trim() || submitting) return
    setSubmitting(true)
    try {
      await onAddComment(draft.trim())
      setDraft("")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-slate-700" />
          <h3 className="text-sm font-bold text-slate-900">
            Thảo luận & Góp ý
          </h3>
          <Badge variant="secondary" size="xs">{comments.length}</Badge>
          {item.commentsLocked && (
            <Badge variant="warning" size="xs" icon={<Lock className="h-3 w-3" />}>
              Đã khóa bình luận
            </Badge>
          )}
        </div>

        {canLock && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            tactile
            onClick={() => onToggleLock(!item.commentsLocked)}
            className="h-8 gap-1.5 text-xs"
          >
            {item.commentsLocked ? (
              <>
                <Unlock className="h-3.5 w-3.5 text-emerald-600" />
                <span>Mở lại bình luận</span>
              </>
            ) : (
              <>
                <Lock className="h-3.5 w-3.5 text-amber-600" />
                <span>Khóa bình luận</span>
              </>
            )}
          </Button>
        )}
      </div>

      {item.commentsLocked ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
          <Lock className="h-4 w-4 text-amber-600 shrink-0" />
          <span>Admin đã khóa bình luận cho nội dung này.</span>
        </div>
      ) : canComment ? (
        <form onSubmit={handleSubmit} className="flex items-start gap-3">
          <div className="pt-0.5 shrink-0">
            <UserAvatar
              name={session?.displayName || "User"}
              avatarUrl={session?.avatarUrl}
              size="sm"
            />
          </div>
          <div className="flex-1 space-y-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={2}
              placeholder="Viết góp ý, câu hỏi hoặc bổ sung tài liệu..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:outline-none resize-none"
            />
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                tactile
                disabled={!draft.trim() || submitting}
                className="h-8 gap-1.5 bg-slate-900 text-white hover:bg-slate-800 text-xs"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{submitting ? "Đang gửi..." : "Gửi bình luận"}</span>
              </Button>
            </div>
          </div>
        </form>
      ) : (
        <p className="text-xs text-slate-500 bg-slate-50 rounded-xl px-3 py-2 border border-slate-200/70">
          Chỉ thành viên UX Team (Admin, Design Owner, Designer) mới có quyền bình luận.
        </p>
      )}

      {comments.length === 0 ? (
        <p className="text-xs text-slate-400 py-2 text-center">
          Chưa có bình luận nào.
        </p>
      ) : (
        <div className="divide-y divide-slate-100">
          <AnimatePresence initial={false}>
            {comments.map((c) => {
              const canDelete = canDeleteKnowledgeComment(session, c)
              return (
                <motion.div
                  key={c.id}
                  layout="position"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={springs.snappy}
                  className="py-3 flex items-start gap-3 group"
                >
                  <UserAvatar
                    name={c.authorName}
                    avatarUrl={c.authorAvatar}
                    size="sm"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {c.authorName}
                        </span>
                        <Badge variant="secondary" size="xs">{c.authorRole}</Badge>
                        <span className="text-[11px] text-slate-400">
                          {formatCommentTime(c.createdAt)}
                        </span>
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => onDeleteComment(c.id)}
                          title="Xóa bình luận"
                          className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 p-1 rounded transition-all cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-xs sm:text-[13px] text-slate-700 whitespace-pre-wrap leading-relaxed">
                      {c.content}
                    </p>
                  </div>
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
      )}
    </section>
  )
}
