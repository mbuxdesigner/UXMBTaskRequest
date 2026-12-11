import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import { Filter, Check, X, Search, Layers, Shield, FolderOpen, Tag, ChevronUp } from "lucide-react"
import { KNOWLEDGE_CATEGORIES, type KnowledgeItemMeta, type KnowledgeType } from "@/types/knowledge"
import { springs, originPopoverVariants, useAnchorOrigin } from "@/lib/motion"

export type KnowledgeScopeFilter = "pinned" | "mine" | "draft" | "internal" | "public" | "ai"

export const KNOWLEDGE_SCOPE_LABELS: Record<KnowledgeScopeFilter, string> = {
  pinned: "Đã ghim",
  mine: "Bài của tôi",
  draft: "Bản nháp",
  internal: "Nội bộ UX",
  public: "Công khai tất cả",
  ai: "Đồng bộ AI Chats",
}

export interface KnowledgeFilterPopoverProps {
  items: KnowledgeItemMeta[]
  userEmails: string[]
  canCreate: boolean
  selectedTypes: KnowledgeType[]
  selectedScopes: KnowledgeScopeFilter[]
  selectedCategories: string[]
  selectedTags: string[]
  onTypesChange: (types: KnowledgeType[]) => void
  onScopesChange: (scopes: KnowledgeScopeFilter[]) => void
  onCategoriesChange: (categories: string[]) => void
  onTagsChange: (tags: string[]) => void
  onClearAll: () => void
  placement?: "bottom" | "top"
  variant?: "default" | "pinui"
}

const PINUI_POPOVER_SPRING = { type: "spring" as const, visualDuration: 0.36, bounce: 0.14 }

type FilterCategoryKey = "types" | "scopes" | "categories" | "tags"

const TYPE_OPTIONS: Array<{
  id: KnowledgeType
  label: string
  pillClass: string
  dotClass: string
}> = [
  {
    id: "doc",
    label: "Tài liệu",
    pillClass: "bg-blue-50 text-blue-700 border-blue-200/80",
    dotClass: "bg-blue-500",
  },
  {
    id: "canvas",
    label: "Canvas Flow",
    pillClass: "bg-violet-50 text-violet-700 border-violet-200/80",
    dotClass: "bg-violet-500",
  },
  {
    id: "dashboard",
    label: "Dashboard",
    pillClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    dotClass: "bg-emerald-500",
  },
]

const ALL_SCOPE_OPTIONS: Array<{
  id: KnowledgeScopeFilter
  label: string
  pillClass: string
  dotClass: string
  requiresCreate?: boolean
}> = [
  {
    id: "pinned",
    label: KNOWLEDGE_SCOPE_LABELS.pinned,
    pillClass: "bg-amber-50 text-amber-700 border-amber-200/80",
    dotClass: "bg-amber-500",
  },
  {
    id: "mine",
    label: KNOWLEDGE_SCOPE_LABELS.mine,
    pillClass: "bg-sky-50 text-sky-700 border-sky-200/80",
    dotClass: "bg-sky-500",
  },
  {
    id: "draft",
    label: KNOWLEDGE_SCOPE_LABELS.draft,
    pillClass: "bg-amber-50 text-amber-700 border-amber-200/80",
    dotClass: "bg-amber-500",
    requiresCreate: true,
  },
  {
    id: "internal",
    label: KNOWLEDGE_SCOPE_LABELS.internal,
    pillClass: "bg-indigo-50 text-indigo-700 border-indigo-200/80",
    dotClass: "bg-indigo-500",
  },
  {
    id: "public",
    label: KNOWLEDGE_SCOPE_LABELS.public,
    pillClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    dotClass: "bg-emerald-500",
  },
  {
    id: "ai",
    label: KNOWLEDGE_SCOPE_LABELS.ai,
    pillClass: "bg-purple-50 text-purple-700 border-purple-200/80",
    dotClass: "bg-purple-500",
  },
]

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim()
}

function toggleInArray<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

export default function KnowledgeFilterPopover({
  items,
  userEmails,
  canCreate,
  selectedTypes,
  selectedScopes,
  selectedCategories,
  selectedTags,
  onTypesChange,
  onScopesChange,
  onCategoriesChange,
  onTagsChange,
  onClearAll,
  placement = "bottom",
  variant = "default",
}: KnowledgeFilterPopoverProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [activeCategory, setActiveCategory] = useState<FilterCategoryKey>("types")
  const [searchQuery, setSearchQuery] = useState("")
  const [popoverPos, setPopoverPos] = useState<{ top?: number; bottom?: number; right: number }>({
    top: 0,
    right: 16,
  })

  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverContentRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const { transformOrigin } = useAnchorOrigin(
    triggerRef,
    popoverContentRef,
    "bottom-right",
    isOpen
  )

  const updatePopoverPosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return
    const rect = triggerRef.current.getBoundingClientRect()
    const viewportW = window.innerWidth
    const viewportH = window.innerHeight
    const right = Math.max(12, Math.min(viewportW - 12, viewportW - rect.right))
    if (placement === "top") {
      const bottom = Math.max(12, viewportH - rect.top + 10)
      setPopoverPos({ bottom, right })
    } else {
      const top = Math.min(rect.bottom + 8, Math.max(12, viewportH - 180))
      setPopoverPos({ top, right })
    }
  }, [placement])

  useLayoutEffect(() => {
    if (!isOpen) return
    updatePopoverPosition()
  }, [isOpen, updatePopoverPosition])

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node
      const inTrigger = containerRef.current?.contains(target)
      const inPopover = popoverContentRef.current?.contains(target)
      if (!inTrigger && !inPopover) {
        setIsOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside)
      document.addEventListener("keydown", handleKeyDown)
      window.addEventListener("resize", updatePopoverPosition)
      window.addEventListener("scroll", updatePopoverPosition, true)
    } else {
      setSearchQuery("")
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      document.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("resize", updatePopoverPosition)
      window.removeEventListener("scroll", updatePopoverPosition, true)
    }
  }, [isOpen, updatePopoverPosition])

  const handleSelectCategory = (key: FilterCategoryKey) => {
    setActiveCategory(key)
    setSearchQuery("")
  }

  const scopeOptions = useMemo(
    () => ALL_SCOPE_OPTIONS.filter((opt) => !opt.requiresCreate || canCreate),
    [canCreate]
  )

  const typeCounts = useMemo(() => {
    const counts: Record<KnowledgeType, number> = { doc: 0, canvas: 0, dashboard: 0 }
    items.forEach((item) => {
      if (item.type in counts) counts[item.type] += 1
    })
    return counts
  }, [items])

  const scopeCounts = useMemo(() => {
    const counts: Record<KnowledgeScopeFilter, number> = {
      pinned: 0,
      mine: 0,
      draft: 0,
      internal: 0,
      public: 0,
      ai: 0,
    }
    const emailSet = new Set(userEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
    items.forEach((item) => {
      if (item.pinned) counts.pinned += 1
      if (emailSet.has(String(item.authorEmail || "").trim().toLowerCase())) counts.mine += 1
      if (item.status === "draft") counts.draft += 1
      if (item.visibility === "internal") counts.internal += 1
      if (item.visibility === "all") counts.public += 1
      if (item.aiEnabled && item.status === "published") counts.ai += 1
    })
    return counts
  }, [items, userEmails])

  const { availableCategories, categoryCounts } = useMemo(() => {
    const counts: Record<string, number> = {}
    const ordered: string[] = [...KNOWLEDGE_CATEGORIES]
    const seen = new Set<string>(KNOWLEDGE_CATEGORIES)

    items.forEach((item) => {
      const cat = String(item.category || "").trim()
      if (!cat) return
      counts[cat] = (counts[cat] || 0) + 1
      if (!seen.has(cat)) {
        seen.add(cat)
        ordered.push(cat)
      }
    })

    return { availableCategories: ordered, categoryCounts: counts }
  }, [items])

  const { availableTags, tagCounts } = useMemo(() => {
    const counts: Record<string, number> = {}
    items.forEach((item) => {
      ;(item.tags || []).forEach((tag) => {
        const clean = String(tag || "").trim()
        if (!clean) return
        counts[clean] = (counts[clean] || 0) + 1
      })
    })
    const sorted = Object.keys(counts).sort((a, b) => {
      const diff = (counts[b] || 0) - (counts[a] || 0)
      if (diff !== 0) return diff
      return a.localeCompare(b, "vi")
    })
    return { availableTags: sorted, tagCounts: counts }
  }, [items])

  useEffect(() => {
    if (activeCategory === "tags" && availableTags.length === 0) {
      setActiveCategory("types")
    }
  }, [activeCategory, availableTags.length])

  const categories = useMemo(() => {
    const list: Array<{
      key: FilterCategoryKey
      label: string
      icon: React.ComponentType<{ className?: string }>
      selectedCount: number
      totalCount: number
      searchPlaceholder: string
    }> = [
      {
        key: "types",
        label: "Loại nội dung",
        icon: Layers,
        selectedCount: selectedTypes.length,
        totalCount: TYPE_OPTIONS.length,
        searchPlaceholder: "Tìm loại nội dung...",
      },
      {
        key: "scopes",
        label: "Phạm vi",
        icon: Shield,
        selectedCount: selectedScopes.length,
        totalCount: scopeOptions.length,
        searchPlaceholder: "Tìm phạm vi...",
      },
      {
        key: "categories",
        label: "Danh mục",
        icon: FolderOpen,
        selectedCount: selectedCategories.length,
        totalCount: availableCategories.length,
        searchPlaceholder: "Tìm danh mục...",
      },
    ]

    if (availableTags.length > 0) {
      list.push({
        key: "tags",
        label: "Tags",
        icon: Tag,
        selectedCount: selectedTags.length,
        totalCount: availableTags.length,
        searchPlaceholder: "Tìm tag...",
      })
    }

    return list
  }, [
    selectedTypes.length,
    selectedScopes.length,
    selectedCategories.length,
    selectedTags.length,
    scopeOptions.length,
    availableCategories.length,
    availableTags.length,
  ])

  const activeCategoryMeta = categories.find((c) => c.key === activeCategory) || categories[0]

  const clearCurrentCategory = () => {
    if (activeCategory === "types") onTypesChange([])
    else if (activeCategory === "scopes") onScopesChange([])
    else if (activeCategory === "categories") onCategoriesChange([])
    else if (activeCategory === "tags") onTagsChange([])
  }

  const normalizedQuery = normalizeSearchText(searchQuery)

  const filteredTypes = useMemo(() => {
    if (!normalizedQuery) return TYPE_OPTIONS
    return TYPE_OPTIONS.filter(
      (opt) =>
        normalizeSearchText(opt.label).includes(normalizedQuery) ||
        normalizeSearchText(opt.id).includes(normalizedQuery)
    )
  }, [normalizedQuery])

  const filteredScopes = useMemo(() => {
    if (!normalizedQuery) return scopeOptions
    return scopeOptions.filter((opt) => normalizeSearchText(opt.label).includes(normalizedQuery))
  }, [scopeOptions, normalizedQuery])

  const filteredCategories = useMemo(() => {
    if (!normalizedQuery) return availableCategories
    return availableCategories.filter((cat) => normalizeSearchText(cat).includes(normalizedQuery))
  }, [availableCategories, normalizedQuery])

  const filteredTags = useMemo(() => {
    if (!normalizedQuery) return availableTags
    return availableTags.filter((tag) => normalizeSearchText(tag).includes(normalizedQuery))
  }, [availableTags, normalizedQuery])

  const activeFilterCount =
    selectedTypes.length +
    selectedScopes.length +
    selectedCategories.length +
    selectedTags.length

  return (
    <div className="relative" ref={containerRef}>
      {/* Trigger Button */}
      {variant === "pinui" ? (
        <motion.button
          ref={triggerRef}
          type="button"
          layout
          whileTap={{ scale: 0.95 }}
          transition={PINUI_POPOVER_SPRING}
          onClick={() => setIsOpen(!isOpen)}
          className={`h-[50px] px-4 rounded-[16px] text-[13.5px] font-medium tracking-[-0.005em] flex items-center gap-2 transition-colors cursor-pointer select-none ${
            activeFilterCount > 0 || isOpen
              ? "bg-[#141414] text-white shadow-[0_4px_18px_-4px_rgba(0,0,0,0.32),inset_0_0_0_1px_rgba(255,255,255,0.08)]"
              : "bg-white text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_-8px_rgba(0,0,0,0.14),inset_0_0_0_1px_rgba(0,0,0,0.07)] hover:bg-[#fafafa]"
          }`}
        >
          <motion.span
            animate={{ rotate: activeFilterCount > 0 ? 12 : 0 }}
            transition={PINUI_POPOVER_SPRING}
            className="inline-flex items-center justify-center shrink-0"
          >
            <Filter className="w-4 h-4" />
          </motion.span>
          <span>Lọc</span>
          <AnimatePresence mode="popLayout" initial={false}>
            {activeFilterCount > 0 && (
              <motion.span
                key={`count-${activeFilterCount}`}
                initial={{ opacity: 0, scale: 0.6, filter: "blur(4px)" }}
                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 0.6, filter: "blur(4px)" }}
                transition={PINUI_POPOVER_SPRING}
                className="min-w-[20px] h-5 px-1.5 rounded-full bg-white text-[#141414] text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums"
              >
                {activeFilterCount}
              </motion.span>
            )}
          </AnimatePresence>
          <motion.span
            animate={{ rotate: isOpen ? 180 : 0 }}
            transition={PINUI_POPOVER_SPRING}
            className="inline-flex items-center justify-center shrink-0 opacity-75"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </motion.span>
        </motion.button>
      ) : (
        <motion.button
          ref={triggerRef}
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={() => setIsOpen(!isOpen)}
          className={`h-8 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer select-none ${
            activeFilterCount > 0
              ? "bg-slate-900 text-white border-slate-900 shadow-xs"
              : isOpen
              ? "bg-slate-100 text-slate-900 border-slate-300"
              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300 shadow-2xs"
          }`}
        >
          <Filter className="w-3.5 h-3.5" />
          <span>Lọc</span>
          {activeFilterCount > 0 && (
            <span className="w-4 h-4 rounded-full bg-white text-slate-900 text-[10px] font-bold flex items-center justify-center shrink-0">
              {activeFilterCount}
            </span>
          )}
        </motion.button>
      )}

      {/* Master-Detail 2-Column Popover Card portaled to document.body */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <motion.div
                ref={popoverContentRef}
                variants={variant === "pinui" ? undefined : originPopoverVariants}
                initial={
                  variant === "pinui"
                    ? { opacity: 0, scale: 0.94, y: placement === "top" ? 8 : -8, filter: "blur(6px)" }
                    : "initial"
                }
                animate={
                  variant === "pinui"
                    ? { opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }
                    : "animate"
                }
                exit={
                  variant === "pinui"
                    ? { opacity: 0, scale: 0.95, y: placement === "top" ? 6 : -6, filter: "blur(6px)" }
                    : "exit"
                }
                transition={variant === "pinui" ? PINUI_POPOVER_SPRING : springs.popover}
                style={{
                  transformOrigin: placement === "top" ? "bottom right" : transformOrigin,
                  ...(popoverPos.top !== undefined ? { top: popoverPos.top } : {}),
                  ...(popoverPos.bottom !== undefined ? { bottom: popoverPos.bottom } : {}),
                  right: popoverPos.right,
                }}
                className={
                  variant === "pinui"
                    ? "fixed w-[min(524px,calc(100vw-2rem))] max-h-[min(480px,calc(100vh-120px))] flex flex-col overflow-hidden bg-white rounded-[18px] shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_18px_40px_-10px_rgba(0,0,0,0.22)] z-[9999]"
                    : "fixed w-[min(524px,calc(100vw-2rem))] max-h-[min(480px,calc(100vh-120px))] flex flex-col overflow-hidden bg-white rounded-2xl border border-slate-200/90 shadow-2xl z-[9999]"
                }
              >
                {/* Fixed Header */}
                <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-slate-100">
                  <div className="flex items-center gap-2 min-w-0">
                    <h4 className="font-bold text-sm text-slate-900">Bộ lọc</h4>
                    {activeFilterCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                        {activeFilterCount} đang chọn
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={onClearAll}
                        className="px-2 py-1 rounded-md text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        Xóa lọc
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      aria-label="Đóng bộ lọc"
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* 2-Column Body: Left Category Nav + Right Single-Scroll Options Pane */}
                <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
                  {/* Left Sidebar (Desktop) / Top Tab Strip (Mobile) */}
                  <div className="sm:w-[152px] shrink-0 bg-slate-50/80 border-b sm:border-b-0 sm:border-r border-slate-100 p-2 flex sm:flex-col gap-1 overflow-x-auto sm:overflow-x-visible">
                    {categories.map((cat) => {
                      const Icon = cat.icon
                      const isActive = activeCategory === cat.key
                      return (
                        <button
                          key={cat.key}
                          type="button"
                          onClick={() => handleSelectCategory(cat.key)}
                          className={`relative flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors cursor-pointer select-none whitespace-nowrap shrink-0 sm:w-full ${
                            isActive
                              ? "text-slate-900 font-semibold"
                              : "text-slate-600 font-medium hover:text-slate-900 hover:bg-slate-100/80"
                          }`}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="kb-filter-cat-active"
                              transition={PINUI_POPOVER_SPRING}
                              className="absolute inset-0 rounded-xl bg-white shadow-2xs ring-1 ring-slate-200/80"
                            />
                          )}
                          <span className="relative z-10 flex items-center gap-2 min-w-0">
                            <Icon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive ? "text-slate-900" : "text-slate-400"
                              }`}
                            />
                            <span className="truncate">{cat.label}</span>
                          </span>
                          {cat.selectedCount > 0 ? (
                            <span
                              className={`relative z-10 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                isActive
                                  ? "bg-slate-900 text-white"
                                  : "bg-slate-200/90 text-slate-700"
                              }`}
                            >
                              {cat.selectedCount}
                            </span>
                          ) : (
                            <span className="relative z-10 text-[11px] font-mono text-slate-400 shrink-0 hidden sm:inline">
                              {cat.totalCount}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {/* Right Options Pane */}
                  <div className="flex-1 min-w-0 flex flex-col min-h-0 h-[312px] sm:h-[340px]">
                    {/* Search Input + Active Group Clear */}
                    <div className="shrink-0 px-3 pt-2.5 pb-2 border-b border-slate-100 flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          ref={searchInputRef}
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={activeCategoryMeta.searchPlaceholder}
                          className="w-full h-8 pl-8 pr-7 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-400 transition-colors"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            aria-label="Xóa từ khóa tìm kiếm"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {activeCategoryMeta.selectedCount > 0 && (
                        <button
                          type="button"
                          onClick={clearCurrentCategory}
                          className="text-[11px] font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap cursor-pointer shrink-0 px-1.5 py-1 rounded-md hover:bg-slate-100 transition-colors"
                        >
                          Bỏ chọn ({activeCategoryMeta.selectedCount})
                        </button>
                      )}
                    </div>

                    {/* Single Scrollable Options List */}
                    <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2 space-y-0.5">
                      {activeCategory === "types" &&
                        (filteredTypes.length > 0 ? (
                          filteredTypes.map((opt) => {
                            const isChecked = selectedTypes.includes(opt.id)
                            const count = typeCounts[opt.id] || 0
                            return (
                              <label
                                key={opt.id}
                                onClick={() => onTypesChange(toggleInArray(selectedTypes, opt.id))}
                                className={`flex items-center justify-between px-2 py-1.5 rounded-lg cursor-pointer select-none transition-colors ${
                                  isChecked ? "bg-slate-50/90" : "hover:bg-slate-50"
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div
                                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0 ${
                                      isChecked
                                        ? "bg-slate-900 border-slate-900 text-white"
                                        : "border-slate-300 bg-white"
                                    }`}
                                  >
                                    {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                                  </div>
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border shadow-2xs whitespace-nowrap ${opt.pillClass}`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass} shrink-0`} />
                                    <span className="truncate">{opt.label}</span>
                                  </span>
                                </div>
                                <span className="text-xs font-mono text-slate-400 font-medium pl-2 shrink-0">
                                  {count}
                                </span>
                              </label>
                            )
                          })
                        ) : (
                          <div className="py-10 text-center text-xs text-slate-400">
                            Không tìm thấy loại nội dung phù hợp
                          </div>
                        ))}

                      {activeCategory === "scopes" &&
                        (filteredScopes.length > 0 ? (
                          filteredScopes.map((opt) => {
                            const isChecked = selectedScopes.includes(opt.id)
                            const count = scopeCounts[opt.id] || 0
                            return (
                              <label
                                key={opt.id}
                                onClick={() => onScopesChange(toggleInArray(selectedScopes, opt.id))}
                                className={`flex items-center justify-between px-2 py-1.5 rounded-lg cursor-pointer select-none transition-colors ${
                                  isChecked ? "bg-slate-50/90" : "hover:bg-slate-50"
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div
                                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0 ${
                                      isChecked
                                        ? "bg-slate-900 border-slate-900 text-white"
                                        : "border-slate-300 bg-white"
                                    }`}
                                  >
                                    {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                                  </div>
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border shadow-2xs whitespace-nowrap ${opt.pillClass}`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass} shrink-0`} />
                                    <span className="truncate">{opt.label}</span>
                                  </span>
                                </div>
                                <span className="text-xs font-mono text-slate-400 font-medium pl-2 shrink-0">
                                  {count}
                                </span>
                              </label>
                            )
                          })
                        ) : (
                          <div className="py-10 text-center text-xs text-slate-400">
                            Không tìm thấy phạm vi phù hợp
                          </div>
                        ))}

                      {activeCategory === "categories" &&
                        (filteredCategories.length > 0 ? (
                          filteredCategories.map((cat) => {
                            const isChecked = selectedCategories.includes(cat)
                            const count = categoryCounts[cat] || 0
                            return (
                              <label
                                key={cat}
                                onClick={() => onCategoriesChange(toggleInArray(selectedCategories, cat))}
                                className={`flex items-center justify-between px-2 py-1.5 rounded-lg cursor-pointer select-none transition-colors ${
                                  isChecked ? "bg-slate-50/90" : "hover:bg-slate-50"
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div
                                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0 ${
                                      isChecked
                                        ? "bg-slate-900 border-slate-900 text-white"
                                        : "border-slate-300 bg-white"
                                    }`}
                                  >
                                    {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                                  </div>
                                  <span className="text-xs font-medium text-slate-800 truncate">
                                    {cat}
                                  </span>
                                </div>
                                <span className="text-xs font-mono text-slate-400 font-medium pl-2 shrink-0">
                                  {count}
                                </span>
                              </label>
                            )
                          })
                        ) : (
                          <div className="py-10 text-center text-xs text-slate-400">
                            Không tìm thấy danh mục phù hợp
                          </div>
                        ))}

                      {activeCategory === "tags" &&
                        (filteredTags.length > 0 ? (
                          filteredTags.map((tag) => {
                            const isChecked = selectedTags.includes(tag)
                            const count = tagCounts[tag] || 0
                            return (
                              <label
                                key={tag}
                                onClick={() => onTagsChange(toggleInArray(selectedTags, tag))}
                                className={`flex items-center justify-between px-2 py-1.5 rounded-lg cursor-pointer select-none transition-colors ${
                                  isChecked ? "bg-slate-50/90" : "hover:bg-slate-50"
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div
                                    className={`w-4 h-4 rounded border flex items-center justify-center transition-colors shrink-0 ${
                                      isChecked
                                        ? "bg-slate-900 border-slate-900 text-white"
                                        : "border-slate-300 bg-white"
                                    }`}
                                  >
                                    {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                                  </div>
                                  <span className="text-xs font-medium text-slate-800 truncate">
                                    #{tag}
                                  </span>
                                </div>
                                <span className="text-xs font-mono text-slate-400 font-medium pl-2 shrink-0">
                                  {count}
                                </span>
                              </label>
                            )
                          })
                        ) : (
                          <div className="py-10 text-center text-xs text-slate-400">
                            Không tìm thấy tag phù hợp
                          </div>
                        ))}
                    </div>
                  </div>
                </div>

                {/* Fixed Sticky Footer: Reset & Apply CTAs Always Visible */}
                <div className="shrink-0 px-4 py-2.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={onClearAll}
                    disabled={activeFilterCount === 0}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 disabled:opacity-40 disabled:hover:bg-transparent cursor-pointer transition-colors"
                  >
                    Đặt lại
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <span>Áp dụng</span>
                    {activeFilterCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-mono leading-none">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  )
}
