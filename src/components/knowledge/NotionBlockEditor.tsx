import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  CheckSquare,
  ChevronRight,
  Code,
  Copy,
  Eye,
  FileText,
  GitBranch,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  MessageSquareQuote,
  Minus,
  Paintbrush,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Table,
  Trash2,
} from "lucide-react"
import { KnowledgeDocRenderer } from "./KnowledgeDocRenderer"
import {
  BLOCK_BG_COLORS,
  BLOCK_TEXT_COLORS,
  BLOCK_TYPE_LABELS,
  blocksToMarkdown,
  createBlock,
  markdownToBlocks,
  SLASH_COMMANDS,
  type BlockBgColor,
  type BlockTextColor,
  type CalloutKind,
  type DocBlock,
  type DocBlockType,
  type SlashCommandDef,
} from "./notionBlocks"
import { toast } from "@/components/ui/toast"
import { easings, springs } from "@/lib/motion"
import { cn } from "@/lib/utils"

interface NotionBlockEditorProps {
  value: string
  onChange: (markdown: string) => void
  onUploadImage: (file: File) => Promise<string | null>
}

const SLASH_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  paragraph: FileText,
  h1: Heading1,
  h2: Heading2,
  h3: Heading3,
  bullet: List,
  numbered: ListOrdered,
  todo: CheckSquare,
  callout: Sparkles,
  quote: MessageSquareQuote,
  table: Table,
  image: ImagePlus,
  code: Code,
  mermaid: GitBranch,
  divider: Minus,
}

function normalizeText(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim()
}

function AutoSizeTextarea({
  value,
  onChange,
  onKeyDown,
  onSelect,
  onPaste,
  onFocus,
  placeholder,
  className,
  textareaRef,
}: {
  value: string
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  onSelect?: (e: React.SyntheticEvent<HTMLTextAreaElement>) => void
  onPaste?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void
  onFocus?: () => void
  placeholder?: string
  className?: string
  textareaRef?: (el: HTMLTextAreaElement | null) => void
}) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null)

  const resize = useCallback(() => {
    const el = innerRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.max(el.scrollHeight, 24)}px`
  }, [])

  useEffect(() => {
    resize()
  }, [value, resize])

  return (
    <textarea
      ref={(el) => {
        innerRef.current = el
        textareaRef?.(el)
      }}
      rows={1}
      value={value}
      onChange={(e) => {
        onChange(e)
        resize()
      }}
      onKeyDown={onKeyDown}
      onSelect={onSelect}
      onPaste={onPaste}
      onFocus={onFocus}
      placeholder={placeholder}
      className={cn("w-full resize-none overflow-hidden bg-transparent focus:outline-none", className)}
    />
  )
}

export function NotionBlockEditor({
  value,
  onChange,
  onUploadImage,
}: NotionBlockEditorProps) {
  const [blocks, setBlocks] = useState<DocBlock[]>(() => markdownToBlocks(value))
  const lastEmittedRef = useRef<string>(blocksToMarkdown(markdownToBlocks(value)))

  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null)
  const [slashMenu, setSlashMenu] = useState<{
    blockId: string
    query: string
    insertNewBelow?: boolean
  } | null>(null)
  const [slashActiveIdx, setSlashActiveIdx] = useState(0)
  const [actionMenu, setActionMenu] = useState<{
    blockId: string
    top: number
    left: number
  } | null>(null)
  const [actionSearch, setActionSearch] = useState("")
  const [actionSubmenu, setActionSubmenu] = useState<"turnInto" | "color" | null>(null)
  const [selectionBar, setSelectionBar] = useState<{
    blockId: string
    start: number
    end: number
  } | null>(null)
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null)
  const [dropTargetBlockId, setDropTargetBlockId] = useState<string | null>(null)
  const [mermaidPreviewIds, setMermaidPreviewIds] = useState<Record<string, boolean>>({})
  const [uploadingBlockId, setUploadingBlockId] = useState<string | null>(null)

  const inputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({})
  const editorContainerRef = useRef<HTMLDivElement>(null)

  // Sync if value changes externally (e.g., switching from Markdown mode)
  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      const parsed = markdownToBlocks(value)
      lastEmittedRef.current = blocksToMarkdown(parsed)
      setBlocks(parsed)
    }
  }, [value])

  // Close menus when clicking outside or pressing Escape
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (!target.closest("[data-notion-menu]")) {
        setSlashMenu(null)
        setActionMenu(null)
        setActionSubmenu(null)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActionMenu(null)
        setActionSubmenu(null)
      }
    }
    document.addEventListener("mousedown", onDocMouseDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [])

  const commitBlocks = useCallback(
    (updater: DocBlock[] | ((prev: DocBlock[]) => DocBlock[])) => {
      setBlocks((prev) => {
        const nextRaw = typeof updater === "function" ? updater(prev) : updater
        const next = nextRaw.length > 0 ? nextRaw : [createBlock("paragraph")]
        const md = blocksToMarkdown(next)
        lastEmittedRef.current = md
        onChange(md)
        return next
      })
    },
    [onChange],
  )

  const focusBlock = useCallback((blockId: string, cursorPos?: "start" | "end" | number) => {
    requestAnimationFrame(() => {
      const el = inputRefs.current[blockId]
      if (!el) return
      el.focus()
      const len = el.value.length
      const pos =
        cursorPos === "start"
          ? 0
          : cursorPos === "end" || cursorPos === undefined
            ? len
            : Math.min(len, Math.max(0, cursorPos))
      el.setSelectionRange(pos, pos)
    })
  }, [])

  const filteredSlashCommands = useMemo(() => {
    if (!slashMenu) return []
    const q = normalizeText(slashMenu.query)
    if (!q) return SLASH_COMMANDS
    return SLASH_COMMANDS.filter(
      (cmd) =>
        normalizeText(cmd.label).includes(q) ||
        normalizeText(cmd.description).includes(q) ||
        cmd.keywords.some((kw) => normalizeText(kw).includes(q)),
    )
  }, [slashMenu])

  useEffect(() => {
    setSlashActiveIdx(0)
  }, [slashMenu?.query, slashMenu?.blockId])

  const applySlashCommand = useCallback(
    (cmd: SlashCommandDef) => {
      if (!slashMenu) return
      const { blockId, insertNewBelow } = slashMenu
      const created = createBlock(cmd.type, {
        language: cmd.presetLanguage ?? (cmd.type === "code" ? "ts" : undefined),
        calloutKind: cmd.presetCalloutKind ?? (cmd.type === "callout" ? "NOTE" : undefined),
        text: cmd.presetText ?? "",
      })

      let focusId = blockId
      commitBlocks((prev) => {
        const idx = prev.findIndex((b) => b.id === blockId)
        if (idx < 0) return prev
        if (insertNewBelow) {
          focusId = created.id
          const next = [...prev]
          next.splice(idx + 1, 0, created)
          if (cmd.type === "divider") {
            const trailing = createBlock("paragraph")
            next.splice(idx + 2, 0, trailing)
            focusId = trailing.id
          }
          return next
        }

        const next = [...prev]
        next[idx] = {
          ...created,
          id: blockId,
          text: cmd.presetText ?? "",
        }
        if (cmd.type === "divider") {
          const trailing = createBlock("paragraph")
          next.splice(idx + 1, 0, trailing)
          focusId = trailing.id
        }
        return next
      })

      setSlashMenu(null)
      if (cmd.type !== "image" && cmd.type !== "table") {
        focusBlock(focusId, "end")
      }
    },
    [commitBlocks, focusBlock, slashMenu],
  )

  const wrapSelection = useCallback(
    (blockId: string, prefix: string, suffix = prefix) => {
      const el = inputRefs.current[blockId]
      const target = blocks.find((b) => b.id === blockId)
      if (!el || !target) return
      const start = selectionBar?.blockId === blockId ? selectionBar.start : el.selectionStart
      const end = selectionBar?.blockId === blockId ? selectionBar.end : el.selectionEnd
      if (start === end) return

      const selected = target.text.slice(start, end)
      const nextText =
        target.text.slice(0, start) + prefix + selected + suffix + target.text.slice(end)
      commitBlocks((prev) => prev.map((b) => (b.id === blockId ? { ...b, text: nextText } : b)))
      setSelectionBar(null)
      requestAnimationFrame(() => {
        el.focus()
        el.setSelectionRange(start + prefix.length, end + prefix.length)
      })
    },
    [blocks, commitBlocks, selectionBar],
  )

  const handleBlockTextChange = (block: DocBlock, nextText: string) => {
    // Markdown auto-shortcuts when typing at start of a paragraph
    if (block.type === "paragraph") {
      const autoMap: Array<{ pattern: RegExp; type: DocBlockType; lang?: string }> = [
        { pattern: /^### $/, type: "h3" },
        { pattern: /^## $/, type: "h2" },
        { pattern: /^# $/, type: "h1" },
        { pattern: /^[-*] $/, type: "bullet" },
        { pattern: /^1\. $/, type: "numbered" },
        { pattern: /^(\[\] |\[ \] )$/, type: "todo" },
        { pattern: /^> $/, type: "quote" },
      ]
      for (const rule of autoMap) {
        if (rule.pattern.test(nextText)) {
          commitBlocks((prev) =>
            prev.map((b) =>
              b.id === block.id
                ? { ...b, type: rule.type, text: "", checked: rule.type === "todo" ? false : undefined }
                : b,
            ),
          )
          setSlashMenu(null)
          focusBlock(block.id, "start")
          return
        }
      }

      if (nextText === "---") {
        const trailing = createBlock("paragraph")
        commitBlocks((prev) => {
          const idx = prev.findIndex((b) => b.id === block.id)
          if (idx < 0) return prev
          const next = [...prev]
          next[idx] = { ...block, type: "divider", text: "" }
          next.splice(idx + 1, 0, trailing)
          return next
        })
        focusBlock(trailing.id, "start")
        return
      }

      if (/^```([a-z0-9]*)$/i.test(nextText) && nextText.length >= 3 && nextText.endsWith(" ")) {
        const lang = nextText.slice(3).trim() || "ts"
        commitBlocks((prev) =>
          prev.map((b) => (b.id === block.id ? { ...b, type: "code", language: lang, text: "" } : b)),
        )
        focusBlock(block.id, "start")
        return
      }
    }

    // Slash menu trigger when typing /... at start of paragraph/heading/list
    if (
      (block.type === "paragraph" ||
        block.type === "h1" ||
        block.type === "h2" ||
        block.type === "h3" ||
        block.type === "bullet" ||
        block.type === "numbered" ||
        block.type === "todo") &&
      nextText.startsWith("/") &&
      !nextText.includes("\n")
    ) {
      setSlashMenu({ blockId: block.id, query: nextText.slice(1) })
    } else if (slashMenu?.blockId === block.id && !slashMenu.insertNewBelow) {
      setSlashMenu(null)
    }

    commitBlocks((prev) => prev.map((b) => (b.id === block.id ? { ...b, text: nextText } : b)))
  }

  const handleBlockKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    block: DocBlock,
    index: number,
  ) => {
    // Slash menu keyboard navigation
    if (slashMenu && slashMenu.blockId === block.id && !slashMenu.insertNewBelow) {
      if (e.key === "ArrowDown") {
        e.preventDefault()
        setSlashActiveIdx((prev) =>
          filteredSlashCommands.length ? (prev + 1) % filteredSlashCommands.length : 0,
        )
        return
      }
      if (e.key === "ArrowUp") {
        e.preventDefault()
        setSlashActiveIdx((prev) =>
          filteredSlashCommands.length
            ? (prev - 1 + filteredSlashCommands.length) % filteredSlashCommands.length
            : 0,
        )
        return
      }
      if (e.key === "Enter" && filteredSlashCommands[slashActiveIdx]) {
        e.preventDefault()
        applySlashCommand(filteredSlashCommands[slashActiveIdx])
        return
      }
      if (e.key === "Escape") {
        e.preventDefault()
        setSlashMenu(null)
        return
      }
    }

    // Inline formatting shortcuts
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey) {
      const k = e.key.toLowerCase()
      if (k === "b") {
        e.preventDefault()
        wrapSelection(block.id, "**")
        return
      }
      if (k === "i") {
        e.preventDefault()
        wrapSelection(block.id, "*")
        return
      }
      if (k === "e") {
        e.preventDefault()
        wrapSelection(block.id, "`")
        return
      }
    }

    // Enter handling
    if (e.key === "Enter" && !e.shiftKey) {
      if (block.type === "code" || block.type === "callout" || block.type === "quote") {
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault()
          const nextBlk = createBlock("paragraph")
          commitBlocks((prev) => {
            const copy = [...prev]
            copy.splice(index + 1, 0, nextBlk)
            return copy
          })
          focusBlock(nextBlk.id, "start")
        }
        return
      }

      e.preventDefault()
      setSelectionBar(null)

      // Exit list if pressing Enter on an empty list/todo item
      if (
        (block.type === "bullet" || block.type === "numbered" || block.type === "todo") &&
        !block.text.trim()
      ) {
        commitBlocks((prev) =>
          prev.map((b) => (b.id === block.id ? { ...b, type: "paragraph", checked: undefined } : b)),
        )
        focusBlock(block.id, "start")
        return
      }

      const el = e.currentTarget
      const pos = el.selectionStart
      const before = block.text.slice(0, pos)
      const after = block.text.slice(pos)
      const nextType: DocBlockType =
        block.type === "bullet" || block.type === "numbered" || block.type === "todo"
          ? block.type
          : "paragraph"
      const newBlock = createBlock(nextType, { text: after })

      commitBlocks((prev) => {
        const copy = [...prev]
        copy[index] = { ...block, text: before }
        copy.splice(index + 1, 0, newBlock)
        return copy
      })
      focusBlock(newBlock.id, "start")
      return
    }

    // Backspace at start of block
    if (e.key === "Backspace") {
      const el = e.currentTarget
      if (el.selectionStart === 0 && el.selectionEnd === 0) {
        if (block.type !== "paragraph") {
          e.preventDefault()
          commitBlocks((prev) =>
            prev.map((b) =>
              b.id === block.id ? { ...b, type: "paragraph", checked: undefined } : b,
            ),
          )
          focusBlock(block.id, "start")
          return
        }
        if (index > 0) {
          const prevBlk = blocks[index - 1]
          if (!block.text) {
            e.preventDefault()
            commitBlocks((prev) => prev.filter((b) => b.id !== block.id))
            focusBlock(prevBlk.id, "end")
          } else if (
            prevBlk.type === "paragraph" ||
            prevBlk.type === "h1" ||
            prevBlk.type === "h2" ||
            prevBlk.type === "h3" ||
            prevBlk.type === "bullet" ||
            prevBlk.type === "numbered" ||
            prevBlk.type === "todo"
          ) {
            e.preventDefault()
            const joinPos = prevBlk.text.length
            commitBlocks((prev) => {
              const copy = prev.filter((b) => b.id !== block.id)
              copy[index - 1] = { ...prevBlk, text: prevBlk.text + block.text }
              return copy
            })
            focusBlock(prevBlk.id, joinPos)
          }
        }
      }
    }

    // ArrowUp / ArrowDown between blocks
    if (e.key === "ArrowUp" && index > 0) {
      const el = e.currentTarget
      if (el.selectionStart === 0 && el.selectionEnd === 0) {
        e.preventDefault()
        focusBlock(blocks[index - 1].id, "end")
      }
    }
    if (e.key === "ArrowDown" && index < blocks.length - 1) {
      const el = e.currentTarget
      if (el.selectionStart === el.value.length) {
        e.preventDefault()
        focusBlock(blocks[index + 1].id, "start")
      }
    }
  }

  const handlePasteInBlock = async (
    e: React.ClipboardEvent<HTMLTextAreaElement>,
    blockIndex: number,
  ) => {
    const items = Array.from(e.clipboardData?.items || [])
    const imgItem = items.find((it) => it.type.startsWith("image/"))
    if (!imgItem) return
    const file = imgItem.getAsFile()
    if (!file) return

    e.preventDefault()
    const tempBlock = createBlock("image", { caption: file.name })
    setUploadingBlockId(tempBlock.id)
    commitBlocks((prev) => {
      const copy = [...prev]
      copy.splice(blockIndex + 1, 0, tempBlock)
      return copy
    })

    const url = await onUploadImage(file)
    setUploadingBlockId(null)
    if (url) {
      commitBlocks((prev) =>
        prev.map((b) => (b.id === tempBlock.id ? { ...b, imageUrl: url } : b)),
      )
    } else {
      commitBlocks((prev) => prev.filter((b) => b.id !== tempBlock.id))
    }
  }

  const moveBlock = (fromId: string, toId: string) => {
    if (fromId === toId) return
    commitBlocks((prev) => {
      const fromIdx = prev.findIndex((b) => b.id === fromId)
      const toIdx = prev.findIndex((b) => b.id === toId)
      if (fromIdx < 0 || toIdx < 0) return prev
      const copy = [...prev]
      const [moved] = copy.splice(fromIdx, 1)
      copy.splice(toIdx, 0, moved)
      return copy
    })
  }

  let runningNumber = 0

  const quickInsertBlock = (cmd: SlashCommandDef) => {
    const targetId = focusedBlockId || blocks[blocks.length - 1]?.id
    const targetIdx = blocks.findIndex((b) => b.id === targetId)
    const targetBlk = targetIdx >= 0 ? blocks[targetIdx] : null
    const created = createBlock(cmd.type, {
      language: cmd.presetLanguage ?? (cmd.type === "code" ? "ts" : undefined),
      calloutKind: cmd.presetCalloutKind ?? (cmd.type === "callout" ? "NOTE" : undefined),
      text: cmd.presetText ?? "",
    })

    let focusId = created.id
    if (targetBlk && targetBlk.type === "paragraph" && !targetBlk.text.trim()) {
      focusId = targetBlk.id
      commitBlocks((prev) =>
        prev.map((b) => (b.id === targetBlk.id ? { ...created, id: targetBlk.id } : b)),
      )
    } else {
      commitBlocks((prev) => {
        const copy = [...prev]
        const insertAt = targetIdx >= 0 ? targetIdx + 1 : copy.length
        copy.splice(insertAt, 0, created)
        if (cmd.type === "divider") {
          const trailing = createBlock("paragraph")
          copy.splice(insertAt + 1, 0, trailing)
          focusId = trailing.id
        }
        return copy
      })
    }
    if (cmd.type !== "image" && cmd.type !== "table") {
      focusBlock(focusId, "end")
    }
  }

  const QUICK_RIBBON_IDS = [
    "h1",
    "h2",
    "h3",
    "bullet",
    "numbered",
    "todo",
    "callout",
    "quote",
    "table",
    "image",
    "code",
    "mermaid",
    "divider",
  ]

  return (
    <div ref={editorContainerRef} className="relative space-y-1.5">
      {/* Quick-Insert Block Ribbon */}
      <div className="flex flex-wrap items-center gap-1 pb-3 mb-3 border-b border-slate-100">
        {QUICK_RIBBON_IDS.map((id) => {
          const cmd = SLASH_COMMANDS.find((c) => c.id === id)
          if (!cmd) return null
          const Icon = SLASH_ICON_MAP[id] || FileText
          const shortLabel =
            id === "h1"
              ? "H1"
              : id === "h2"
                ? "H2"
                : id === "h3"
                  ? "H3"
                  : id === "bullet"
                    ? "Danh sách"
                    : id === "numbered"
                      ? "Đánh số"
                      : id === "todo"
                        ? "Checklist"
                        : id === "callout"
                          ? "Callout"
                          : id === "quote"
                            ? "Trích dẫn"
                            : id === "table"
                              ? "Bảng"
                              : id === "image"
                                ? "Ảnh"
                                : id === "code"
                                  ? "Code"
                                  : id === "mermaid"
                                    ? "Mermaid"
                                    : "Kẻ ngang"
          return (
            <motion.button
              key={id}
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.93 }}
              transition={springs.snappy}
              title={cmd.description}
              onMouseDown={(e) => {
                e.preventDefault()
                quickInsertBlock(cmd)
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950 transition-colors cursor-pointer"
            >
              <Icon className="h-3 w-3 text-slate-500" />
              <span>{shortLabel}</span>
            </motion.button>
          )
        })}
      </div>

      {blocks.map((block, index) => {
        if (block.type === "numbered") {
          runningNumber = blocks[index - 1]?.type === "numbered" ? runningNumber + 1 : 1
        } else {
          runningNumber = 0
        }

        const isSlashOpen = slashMenu?.blockId === block.id
        const isActionOpen = actionMenu?.blockId === block.id
        const isSelectionOpen = selectionBar?.blockId === block.id
        const isFocused = focusedBlockId === block.id
        const blockTextCls =
          block.textColor && block.textColor !== "default"
            ? BLOCK_TEXT_COLORS[block.textColor]?.textClass
            : ""
        const blockBgCls =
          block.bgColor && block.bgColor !== "default"
            ? BLOCK_BG_COLORS[block.bgColor]?.bgClass
            : ""

        return (
          <motion.div
            key={block.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: easings.easeOutCubic }}
            onDragOver={(e) => {
              if (!draggedBlockId || draggedBlockId === block.id) return
              e.preventDefault()
              setDropTargetBlockId(block.id)
            }}
            onDragLeave={() => {
              if (dropTargetBlockId === block.id) setDropTargetBlockId(null)
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (draggedBlockId) moveBlock(draggedBlockId, block.id)
              setDraggedBlockId(null)
              setDropTargetBlockId(null)
            }}
            className={cn(
              "group relative flex items-start rounded-lg py-0.5 transition-colors",
              blockBgCls && `${blockBgCls} px-2.5 py-1.5`,
              blockTextCls,
              dropTargetBlockId === block.id && "border-t-2 border-blue-500",
              isActionOpen
                ? "bg-blue-50/90 ring-1 ring-blue-200/90"
                : !blockBgCls && isFocused && "bg-slate-50/60",
            )}
          >
            {/* Left Notion Gutter (+ and Drag Handle) in margin on sm+ so text aligns flush with page title */}
            <div
              className={cn(
                "flex shrink-0 items-center gap-0.5 pt-1 transition-opacity sm:absolute sm:-left-11 sm:top-0.5",
                isFocused || isActionOpen
                  ? "opacity-100"
                  : "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
              )}
            >
              <button
                type="button"
                data-notion-menu
                title="Thêm khối bên dưới"
                onClick={() =>
                  setSlashMenu({ blockId: block.id, query: "", insertNewBelow: true })
                }
                className="flex h-6 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                data-notion-menu
                draggable
                onDragStart={() => setDraggedBlockId(block.id)}
                onDragEnd={() => {
                  setDraggedBlockId(null)
                  setDropTargetBlockId(null)
                }}
                onClick={(e) => {
                  if (actionMenu?.blockId === block.id) {
                    setActionMenu(null)
                    setActionSubmenu(null)
                    return
                  }
                  const rect = e.currentTarget.getBoundingClientRect()
                  const menuW = 256
                  const left =
                    rect.left >= menuW + 16
                      ? rect.left - menuW - 8
                      : Math.min(window.innerWidth - menuW - 12, Math.max(12, rect.right + 8))
                  const top = Math.min(window.innerHeight - 380, Math.max(12, rect.top - 8))
                  setActionSearch("")
                  setActionSubmenu(null)
                  setActionMenu({ blockId: block.id, top, left })
                }}
                title="Kéo để sắp xếp hoặc nhấn để mở menu khối"
                className={cn(
                  "flex h-6 w-5 items-center justify-center rounded cursor-grab active:cursor-grabbing",
                  isActionOpen
                    ? "bg-blue-100 text-blue-700"
                    : "text-slate-400 hover:bg-slate-100 hover:text-slate-700",
                )}
              >
                <GripVertical className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Main Block Content */}
            <div className="relative flex-1 min-w-0">
              {/* Floating Format Bubble Bar when text is selected */}
              <AnimatePresence>
                {isSelectionOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.94 }}
                    transition={springs.popover}
                    className="absolute -top-9 left-0 z-40 inline-flex items-center gap-0.5 rounded-lg bg-slate-900 px-1.5 py-1 text-white shadow-lg"
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault()
                        wrapSelection(block.id, "**")
                      }}
                      title="In đậm (Ctrl+B)"
                      className="rounded p-1 hover:bg-white/15 cursor-pointer"
                    >
                      <Bold className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault()
                        wrapSelection(block.id, "*")
                      }}
                      title="In nghiêng (Ctrl+I)"
                      className="rounded p-1 hover:bg-white/15 cursor-pointer"
                    >
                      <Italic className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault()
                        wrapSelection(block.id, "`")
                      }}
                      title="Inline code (Ctrl+E)"
                      className="rounded p-1 hover:bg-white/15 cursor-pointer"
                    >
                      <Code className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault()
                        const url = window.prompt("Nhập đường dẫn URL:", "https://")
                        if (url) wrapSelection(block.id, "[", `](${url})`)
                      }}
                      title="Gắn link"
                      className="rounded p-1 hover:bg-white/15 cursor-pointer"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* DIVIDER */}
              {block.type === "divider" && (
                <div className="py-3 flex items-center gap-2">
                  <hr className="flex-1 border-slate-200" />
                </div>
              )}

              {/* IMAGE */}
              {block.type === "image" && (
                <div className="my-1 rounded-xl border border-slate-200/90 bg-slate-50/50 p-3 space-y-2.5">
                  {block.imageUrl ? (
                    <img
                      src={block.imageUrl}
                      alt={block.caption || "Knowledge image"}
                      className="max-h-80 w-full rounded-lg object-contain bg-white border border-slate-100"
                    />
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-white py-6 text-xs text-slate-500 hover:border-slate-400 cursor-pointer">
                      {uploadingBlockId === block.id ? (
                        <>
                          <Loader2 className="h-5 w-5 animate-spin text-slate-600" />
                          <span>Đang tải ảnh lên Google Drive...</span>
                        </>
                      ) : (
                        <>
                          <ImagePlus className="h-5 w-5 text-slate-400" />
                          <span className="font-medium text-slate-700">
                            Nhấn để chọn ảnh tải lên Drive
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Hoặc dán link ảnh vào ô bên dưới
                          </span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          if (!file) return
                          setUploadingBlockId(block.id)
                          const url = await onUploadImage(file)
                          setUploadingBlockId(null)
                          if (url) {
                            commitBlocks((prev) =>
                              prev.map((b) =>
                                b.id === block.id
                                  ? { ...b, imageUrl: url, caption: b.caption || file.name }
                                  : b,
                              ),
                            )
                          }
                          e.target.value = ""
                        }}
                      />
                    </label>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={block.imageUrl || ""}
                      onChange={(e) =>
                        commitBlocks((prev) =>
                          prev.map((b) =>
                            b.id === block.id ? { ...b, imageUrl: e.target.value } : b,
                          ),
                        )
                      }
                      placeholder="URL ảnh..."
                      className="h-7 flex-1 min-w-[160px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-slate-400 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={block.caption || ""}
                      onChange={(e) =>
                        commitBlocks((prev) =>
                          prev.map((b) =>
                            b.id === block.id ? { ...b, caption: e.target.value } : b,
                          ),
                        )
                      }
                      placeholder="Chú thích ảnh..."
                      className="h-7 flex-1 min-w-[140px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-slate-400 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* TABLE */}
              {block.type === "table" && (() => {
                const rows = block.rows && block.rows.length > 0 ? block.rows : [["Cột 1", "Cột 2"], ["", ""]]
                const colCount = rows[0]?.length || 2
                return (
                  <div className="my-1.5 space-y-2">
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-xs">
                        <tbody>
                          {rows.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className={cn(
                                "border-b border-slate-100 last:border-b-0",
                                rIdx === 0 ? "bg-slate-50 font-semibold" : "bg-white",
                              )}
                            >
                              {Array.from({ length: colCount }).map((_, cIdx) => (
                                <td key={cIdx} className="border-r border-slate-100 last:border-r-0 p-1">
                                  <input
                                    type="text"
                                    value={row[cIdx] ?? ""}
                                    onChange={(e) => {
                                      const val = e.target.value
                                      commitBlocks((prev) =>
                                        prev.map((b) => {
                                          if (b.id !== block.id) return b
                                          const nextRows = rows.map((r, ri) =>
                                            ri === rIdx
                                              ? Array.from({ length: colCount }, (_, ci) =>
                                                  ci === cIdx ? val : r[ci] ?? "",
                                                )
                                              : r,
                                          )
                                          return { ...b, rows: nextRows }
                                        }),
                                      )
                                    }}
                                    className="w-full bg-transparent px-2 py-1 text-slate-800 focus:outline-none focus:bg-blue-50/40 rounded"
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          commitBlocks((prev) =>
                            prev.map((b) =>
                              b.id === block.id
                                ? { ...b, rows: [...rows, Array(colCount).fill("")] }
                                : b,
                            ),
                          )
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        + Thêm hàng
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          commitBlocks((prev) =>
                            prev.map((b) =>
                              b.id === block.id
                                ? { ...b, rows: rows.map((r, ri) => [...r, ri === 0 ? `Cột ${colCount + 1}` : ""]) }
                                : b,
                            ),
                          )
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        + Thêm cột
                      </button>
                      {rows.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            commitBlocks((prev) =>
                              prev.map((b) =>
                                b.id === block.id ? { ...b, rows: rows.slice(0, -1) } : b,
                              ),
                            )
                          }
                          className="rounded-md px-2 py-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          Xóa hàng cuối
                        </button>
                      )}
                    </div>
                  </div>
                )
              })()}

              {/* CODE / MERMAID */}
              {block.type === "code" && (() => {
                const lang = block.language || "ts"
                const isMermaid = lang.toLowerCase() === "mermaid"
                const showMermaidPreview = Boolean(mermaidPreviewIds[block.id])
                return (
                  <div className="my-1.5 rounded-xl border border-slate-200 bg-slate-950 text-slate-100 overflow-hidden">
                    <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[11px]">
                      <select
                        value={lang}
                        onChange={(e) =>
                          commitBlocks((prev) =>
                            prev.map((b) =>
                              b.id === block.id ? { ...b, language: e.target.value } : b,
                            ),
                          )
                        }
                        className="rounded bg-slate-900 px-2 py-0.5 text-slate-200 font-mono uppercase focus:outline-none"
                      >
                        {["ts", "js", "json", "css", "html", "sql", "bash", "mermaid"].map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-2">
                        {isMermaid && (
                          <button
                            type="button"
                            onClick={() =>
                              setMermaidPreviewIds((prev) => ({
                                ...prev,
                                [block.id]: !prev[block.id],
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-slate-200 hover:bg-white/20 cursor-pointer"
                          >
                            <Eye className="h-3 w-3" />
                            <span>{showMermaidPreview ? "Sửa code" : "Xem sơ đồ"}</span>
                          </button>
                        )}
                        <span className="text-slate-500">Ctrl+Enter xuống dòng mới</span>
                      </div>
                    </div>
                    {isMermaid && showMermaidPreview ? (
                      <div className="bg-white p-3 text-slate-900">
                        <KnowledgeDocRenderer
                          markdown={`\`\`\`mermaid\n${block.text}\n\`\`\``}
                        />
                      </div>
                    ) : (
                      <AutoSizeTextarea
                        textareaRef={(el) => {
                          inputRefs.current[block.id] = el
                        }}
                        value={block.text}
                        onChange={(e) => handleBlockTextChange(block, e.target.value)}
                        onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                        onFocus={() => setFocusedBlockId(block.id)}
                        placeholder="// Nhập mã hoặc sơ đồ..."
                        className="p-3.5 font-mono text-xs leading-relaxed text-slate-100 placeholder:text-slate-500"
                      />
                    )}
                  </div>
                )
              })()}

              {/* CALLOUT */}
              {block.type === "callout" && (() => {
                const kind: CalloutKind = block.calloutKind || "NOTE"
                const tone =
                  kind === "WARNING"
                    ? "border-amber-200 bg-amber-50/80 text-amber-950"
                    : kind === "TIP"
                      ? "border-emerald-200 bg-emerald-50/80 text-emerald-950"
                      : "border-blue-200 bg-blue-50/70 text-slate-900"
                return (
                  <div className={cn("my-1.5 rounded-xl border p-3.5 space-y-2", tone)}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        {(["NOTE", "TIP", "WARNING"] as const).map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() =>
                              commitBlocks((prev) =>
                                prev.map((b) =>
                                  b.id === block.id ? { ...b, calloutKind: k } : b,
                                ),
                              )
                            }
                            className={cn(
                              "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase cursor-pointer",
                              kind === k
                                ? "bg-slate-900 text-white"
                                : "bg-white/60 text-slate-600 hover:bg-white",
                            )}
                          >
                            {k}
                          </button>
                        ))}
                      </div>
                      <span className="text-[10px] text-slate-500">Ctrl+Enter để tách khối</span>
                    </div>
                    <AutoSizeTextarea
                      textareaRef={(el) => {
                        inputRefs.current[block.id] = el
                      }}
                      value={block.text}
                      onChange={(e) => handleBlockTextChange(block, e.target.value)}
                      onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                      onFocus={() => setFocusedBlockId(block.id)}
                      placeholder="Nhập nội dung lưu ý..."
                      className="text-sm leading-relaxed"
                    />
                  </div>
                )
              })()}

              {/* QUOTE */}
              {block.type === "quote" && (
                <div className="my-1 border-l-4 border-slate-300 pl-4 py-1">
                  <AutoSizeTextarea
                    textareaRef={(el) => {
                      inputRefs.current[block.id] = el
                    }}
                    value={block.text}
                    onChange={(e) => handleBlockTextChange(block, e.target.value)}
                    onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                    onFocus={() => setFocusedBlockId(block.id)}
                    placeholder="Nhập trích dẫn..."
                    className="text-base italic text-slate-700 leading-relaxed"
                  />
                </div>
              )}

              {/* TEXT / HEADING / LIST / TODO */}
              {(block.type === "paragraph" ||
                block.type === "h1" ||
                block.type === "h2" ||
                block.type === "h3" ||
                block.type === "bullet" ||
                block.type === "numbered" ||
                block.type === "todo") && (
                <div className="flex items-start gap-2.5">
                  {block.type === "bullet" && (
                    <span className="mt-2.5 h-1.5 w-1.5 rounded-full bg-slate-700 shrink-0" />
                  )}
                  {block.type === "numbered" && (
                    <span className="mt-0.5 min-w-[18px] text-sm font-semibold text-slate-500 tabular-nums shrink-0">
                      {runningNumber}.
                    </span>
                  )}
                  {block.type === "todo" && (
                    <button
                      type="button"
                      onClick={() =>
                        commitBlocks((prev) =>
                          prev.map((b) =>
                            b.id === block.id ? { ...b, checked: !b.checked } : b,
                          ),
                        )
                      }
                      className={cn(
                        "mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors cursor-pointer",
                        block.checked
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-300 bg-white hover:border-slate-500",
                      )}
                    >
                      {block.checked && <Check className="h-3 w-3 stroke-[3]" />}
                    </button>
                  )}

                  <AutoSizeTextarea
                    textareaRef={(el) => {
                      inputRefs.current[block.id] = el
                    }}
                    value={block.text}
                    onChange={(e) => handleBlockTextChange(block, e.target.value)}
                    onKeyDown={(e) => handleBlockKeyDown(e, block, index)}
                    onSelect={(e) => {
                      const el = e.currentTarget
                      if (el.selectionStart !== el.selectionEnd) {
                        setSelectionBar({
                          blockId: block.id,
                          start: el.selectionStart,
                          end: el.selectionEnd,
                        })
                      } else if (selectionBar?.blockId === block.id) {
                        setSelectionBar(null)
                      }
                    }}
                    onPaste={(e) => void handlePasteInBlock(e, index)}
                    onFocus={() => setFocusedBlockId(block.id)}
                    placeholder={
                      block.type === "h1"
                        ? "Tiêu đề lớn..."
                        : block.type === "h2"
                          ? "Tiêu đề mục..."
                          : block.type === "h3"
                            ? "Tiêu đề nhỏ..."
                            : block.type === "todo"
                              ? "Việc cần làm..."
                              : focusedBlockId === block.id || blocks.length === 1
                                ? "Gõ '/' để mở lệnh nhanh, hoặc '#', '-', '[]'..."
                                : ""
                    }
                    className={cn(
                      "leading-relaxed",
                      block.type === "h1" &&
                        "mt-3 mb-0.5 text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight",
                      block.type === "h2" &&
                        "mt-2.5 mb-0.5 text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight",
                      block.type === "h3" && "mt-2 text-lg font-semibold text-slate-900",
                      block.type === "paragraph" && "text-base text-slate-700 leading-7",
                      (block.type === "bullet" || block.type === "numbered") &&
                        "text-base text-slate-700 leading-7",
                      block.type === "todo" &&
                        cn(
                          "text-base leading-7",
                          block.checked ? "line-through text-slate-400" : "text-slate-700",
                        ),
                      blockTextCls && "text-inherit",
                    )}
                  />
                </div>
              )}

              {/* Slash Command Menu */}
              <AnimatePresence>
                {isSlashOpen && slashMenu && (
                  <motion.div
                    data-notion-menu
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.96 }}
                    transition={springs.popover}
                    style={{ transformOrigin: "top left" }}
                    className="absolute top-full left-0 mt-1.5 z-40 w-72 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"
                  >
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Khối nội dung {slashMenu.query ? `— "${slashMenu.query}"` : ""}
                    </div>
                    {filteredSlashCommands.length === 0 ? (
                      <div className="px-3 py-4 text-center text-xs text-slate-400">
                        Không tìm thấy lệnh phù hợp
                      </div>
                    ) : (
                      filteredSlashCommands.map((cmd, cmdIdx) => {
                        const Icon = SLASH_ICON_MAP[cmd.id] || FileText
                        const isActive = cmdIdx === slashActiveIdx
                        return (
                          <button
                            key={cmd.id}
                            type="button"
                            onMouseEnter={() => setSlashActiveIdx(cmdIdx)}
                            onClick={() => applySlashCommand(cmd)}
                            className={cn(
                              "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors cursor-pointer",
                              isActive ? "bg-slate-100 text-slate-950" : "text-slate-700 hover:bg-slate-50",
                            )}
                          >
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600">
                              <Icon className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{cmd.label}</p>
                              <p className="text-[11px] text-slate-400 truncate">{cmd.description}</p>
                            </div>
                          </button>
                        )
                      })
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )
      })}

      {/* Bottom Click Zone */}
      <div
        onClick={() => {
          const last = blocks[blocks.length - 1]
          if (last && last.type === "paragraph" && !last.text.trim()) {
            focusBlock(last.id, "start")
          } else {
            const appended = createBlock("paragraph")
            commitBlocks((prev) => [...prev, appended])
            focusBlock(appended.id, "start")
          }
        }}
        className="min-h-[120px] cursor-text pt-4 text-xs text-slate-400 hover:text-slate-500 transition-colors"
      >
        Nhấp vào đây hoặc gõ <kbd className="rounded border border-slate-200 px-1 text-[10px]">/</kbd> để thêm khối mới...
      </div>

      {/* Portaled Notion Block Action Menu (never overlaps block text) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {actionMenu &&
              (() => {
                const targetIdx = blocks.findIndex((b) => b.id === actionMenu.blockId)
                const targetBlk = targetIdx >= 0 ? blocks[targetIdx] : null
                if (!targetBlk) return null

                const q = normalizeText(actionSearch)
                const words = targetBlk.text.trim() ? targetBlk.text.trim().split(/\s+/).length : 0
                const chars = targetBlk.text.length

                const turnIntoTargets: Array<{ type: DocBlockType; label: string; lang?: string }> = [
                  { type: "paragraph", label: "Văn bản" },
                  { type: "h1", label: "Heading 1" },
                  { type: "h2", label: "Heading 2" },
                  { type: "h3", label: "Heading 3" },
                  { type: "bullet", label: "Danh sách" },
                  { type: "numbered", label: "Đánh số" },
                  { type: "todo", label: "Checklist" },
                  { type: "callout", label: "Callout" },
                  { type: "quote", label: "Trích dẫn" },
                  { type: "code", label: "Code Block" },
                ]

                const showTurnInto = !q || normalizeText("chuyen doi turn into").includes(q)
                const showColor = !q || normalizeText("mau sac color nen chu").includes(q)
                const showCopy = !q || normalizeText("sao chep copy").includes(q)
                const showDup = !q || normalizeText("nhan ban duplicate").includes(q)
                const showUp = targetIdx > 0 && (!q || normalizeText("di chuyen len up").includes(q))
                const showDown =
                  targetIdx < blocks.length - 1 &&
                  (!q || normalizeText("di chuyen xuong down").includes(q))
                const showDelete = !q || normalizeText("xoa khoi delete").includes(q)

                return (
                  <motion.div
                    key={actionMenu.blockId}
                    data-notion-menu
                    initial={{ opacity: 0, scale: 0.95, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -4 }}
                    transition={springs.popover}
                    style={{ top: actionMenu.top, left: actionMenu.left, transformOrigin: "top right" }}
                    className="fixed z-[9999] w-64 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-2xl text-xs text-slate-700"
                  >
                    {/* Search actions */}
                    <div className="p-1">
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          autoFocus
                          type="text"
                          value={actionSearch}
                          onChange={(e) => setActionSearch(e.target.value)}
                          placeholder="Tìm thao tác..."
                          className="h-8 w-full rounded-lg border border-blue-500 bg-white pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 ring-2 ring-blue-500/20 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium text-slate-400">
                      {BLOCK_TYPE_LABELS[targetBlk.type]}
                    </div>

                    {/* Submenu triggers */}
                    {showTurnInto && (
                      <div
                        className="relative"
                        onMouseEnter={() => setActionSubmenu("turnInto")}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setActionSubmenu((s) => (s === "turnInto" ? null : "turnInto"))
                          }
                          className={cn(
                            "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-slate-100 cursor-pointer",
                            actionSubmenu === "turnInto" && "bg-slate-100 text-slate-950",
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <RefreshCw className="h-3.5 w-3.5 text-slate-500" />
                            <span>Chuyển đổi sang</span>
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                        </button>

                        <AnimatePresence>
                          {actionSubmenu === "turnInto" && (
                            <motion.div
                              data-notion-menu
                              initial={{ opacity: 0, x: -6, scale: 0.96 }}
                              animate={{ opacity: 1, x: 0, scale: 1 }}
                              exit={{ opacity: 0, x: -4, scale: 0.96 }}
                              transition={springs.popover}
                              style={{ transformOrigin: "top left" }}
                              className="absolute top-0 left-full ml-1.5 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"
                            >
                              {turnIntoTargets.map((opt) => {
                                const Icon = SLASH_ICON_MAP[opt.type] || FileText
                                const active = targetBlk.type === opt.type
                                return (
                                  <button
                                    key={opt.type}
                                    type="button"
                                    onClick={() => {
                                      commitBlocks((prev) =>
                                        prev.map((b) =>
                                          b.id === targetBlk.id
                                            ? {
                                                ...b,
                                                type: opt.type,
                                                checked: opt.type === "todo" ? false : b.checked,
                                                calloutKind:
                                                  opt.type === "callout" ? b.calloutKind || "NOTE" : b.calloutKind,
                                                language:
                                                  opt.type === "code" ? b.language || "ts" : b.language,
                                              }
                                            : b,
                                        ),
                                      )
                                      setActionMenu(null)
                                      setActionSubmenu(null)
                                      focusBlock(targetBlk.id, "end")
                                    }}
                                    className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-slate-100 cursor-pointer"
                                  >
                                    <span className="flex items-center gap-2">
                                      <Icon className="h-3.5 w-3.5 text-slate-500" />
                                      <span>{opt.label}</span>
                                    </span>
                                    {active && <Check className="h-3.5 w-3.5 text-blue-600" />}
                                  </button>
                                )
                              })}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}

                    {showColor && (
                      <div
                        className="relative"
                        onMouseEnter={() => setActionSubmenu("color")}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setActionSubmenu((s) => (s === "color" ? null : "color"))
                          }
                          className={cn(
                            "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-slate-100 cursor-pointer",
                            actionSubmenu === "color" && "bg-slate-100 text-slate-950",
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <Paintbrush className="h-3.5 w-3.5 text-slate-500" />
                            <span>Màu sắc</span>
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                        </button>

                        <AnimatePresence>
                          {actionSubmenu === "color" && (
                            <motion.div
                              data-notion-menu
                              initial={{ opacity: 0, x: -6, scale: 0.96 }}
                              animate={{ opacity: 1, x: 0, scale: 1 }}
                              exit={{ opacity: 0, x: -4, scale: 0.96 }}
                              transition={springs.popover}
                              style={{ transformOrigin: "top left" }}
                              className="absolute top-0 left-full ml-1.5 w-52 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl space-y-2.5"
                            >
                              <div className="space-y-1">
                                <span className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Màu chữ
                                </span>
                                {(Object.keys(BLOCK_TEXT_COLORS) as BlockTextColor[]).map((key) => {
                                  const cfg = BLOCK_TEXT_COLORS[key]
                                  const active = (targetBlk.textColor || "default") === key
                                  return (
                                    <button
                                      key={`tc-${key}`}
                                      type="button"
                                      onClick={() => {
                                        commitBlocks((prev) =>
                                          prev.map((b) =>
                                            b.id === targetBlk.id ? { ...b, textColor: key } : b,
                                          ),
                                        )
                                      }}
                                      className="flex w-full items-center justify-between rounded-lg px-2 py-1 hover:bg-slate-100 cursor-pointer"
                                    >
                                      <span className="flex items-center gap-2">
                                        <span
                                          style={{ color: cfg.swatchHex }}
                                          className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white font-bold text-xs"
                                        >
                                          A
                                        </span>
                                        <span>{cfg.label}</span>
                                      </span>
                                      {active && <Check className="h-3.5 w-3.5 text-blue-600" />}
                                    </button>
                                  )
                                })}
                              </div>

                              <div className="border-t border-slate-100 pt-2 space-y-1">
                                <span className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Màu nền
                                </span>
                                {(Object.keys(BLOCK_BG_COLORS) as BlockBgColor[]).map((key) => {
                                  const cfg = BLOCK_BG_COLORS[key]
                                  const active = (targetBlk.bgColor || "default") === key
                                  return (
                                    <button
                                      key={`bg-${key}`}
                                      type="button"
                                      onClick={() => {
                                        commitBlocks((prev) =>
                                          prev.map((b) =>
                                            b.id === targetBlk.id ? { ...b, bgColor: key } : b,
                                          ),
                                        )
                                      }}
                                      className="flex w-full items-center justify-between rounded-lg px-2 py-1 hover:bg-slate-100 cursor-pointer"
                                    >
                                      <span className="flex items-center gap-2">
                                        <span
                                          style={{ backgroundColor: cfg.swatchHex }}
                                          className="inline-block h-5 w-5 rounded border border-slate-200"
                                        />
                                        <span>{cfg.label}</span>
                                      </span>
                                      {active && <Check className="h-3.5 w-3.5 text-blue-600" />}
                                    </button>
                                  )
                                })}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}

                    <div className="my-1 border-t border-slate-100" />

                    {showCopy && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(targetBlk.text)
                          toast.success("Đã sao chép nội dung khối")
                          setActionMenu(null)
                          setActionSubmenu(null)
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-slate-100 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Link2 className="h-3.5 w-3.5 text-slate-500" />
                          <span>Sao chép nội dung</span>
                        </span>
                        <span className="text-[10px] text-slate-400">Alt+⇧+L</span>
                      </button>
                    )}

                    {showDup && (
                      <button
                        type="button"
                        onClick={() => {
                          const dup = createBlock(targetBlk.type, { ...targetBlk, id: undefined })
                          commitBlocks((prev) => {
                            const copy = [...prev]
                            copy.splice(targetIdx + 1, 0, dup)
                            return copy
                          })
                          setActionMenu(null)
                          setActionSubmenu(null)
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-slate-100 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Copy className="h-3.5 w-3.5 text-slate-500" />
                          <span>Nhân bản</span>
                        </span>
                        <span className="text-[10px] text-slate-400">Ctrl+D</span>
                      </button>
                    )}

                    {showUp && (
                      <button
                        type="button"
                        onClick={() => {
                          moveBlock(targetBlk.id, blocks[targetIdx - 1].id)
                          setActionMenu(null)
                          setActionSubmenu(null)
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-slate-100 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <ArrowUp className="h-3.5 w-3.5 text-slate-500" />
                          <span>Di chuyển lên</span>
                        </span>
                        <span className="text-[10px] text-slate-400">Alt+↑</span>
                      </button>
                    )}

                    {showDown && (
                      <button
                        type="button"
                        onClick={() => {
                          moveBlock(targetBlk.id, blocks[targetIdx + 1].id)
                          setActionMenu(null)
                          setActionSubmenu(null)
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-slate-100 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <ArrowDown className="h-3.5 w-3.5 text-slate-500" />
                          <span>Di chuyển xuống</span>
                        </span>
                        <span className="text-[10px] text-slate-400">Alt+↓</span>
                      </button>
                    )}

                    {showDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          commitBlocks((prev) => prev.filter((b) => b.id !== targetBlk.id))
                          setActionMenu(null)
                          setActionSubmenu(null)
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Xóa khối</span>
                        </span>
                        <span className="text-[10px] text-rose-400">Del</span>
                      </button>
                    )}

                    <div className="mt-1.5 border-t border-slate-100 px-2.5 pt-1.5 pb-1 text-[11px] text-slate-400 tabular-nums">
                      {words} từ · {chars} ký tự
                    </div>
                  </motion.div>
                )
              })()}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  )
}
