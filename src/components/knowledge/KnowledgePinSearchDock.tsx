import React, { useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, LayoutGroup, motion } from "framer-motion"
import {
  BarChart3,
  Check,
  FileText,
  GitBranch,
  Pin,
  Plus,
  Search,
  X,
} from "lucide-react"
import type { KnowledgeItemMeta, KnowledgeType } from "@/types/knowledge"
import KnowledgeFilterPopover, {
  KNOWLEDGE_SCOPE_LABELS,
  type KnowledgeScopeFilter,
} from "@/components/knowledge/KnowledgeFilterPopover"
import { cn } from "@/lib/utils"

const PINUI_MORPH = { type: "spring" as const, visualDuration: 0.42, bounce: 0.16 }
const PINUI_FADE = { duration: 0.22, ease: [0.25, 0.1, 0.25, 1] as const }

interface ActiveChip {
  key: string
  label: string
  chipClass: string
  onRemove: () => void
}

interface QuickFilterCardDef {
  id: string
  label: string
  tilt: number
  rise: number
  centerPct: number
  zIndex: number
  bandClass: string
  iconClass: string
  icon: React.ComponentType<{ className?: string }>
  isActive: boolean
  onToggle: () => void
}

export interface KnowledgePinSearchDockProps {
  searchQuery: string
  onSearchChange: (q: string) => void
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
  onClearPopoverFilters: () => void
  onClearAll: () => void
}

const TYPE_CHIP_META: Record<KnowledgeType, { label: string; chipClass: string }> = {
  doc: { label: "Tài liệu", chipClass: "bg-[#e7edff] text-[#3d5fc9]" },
  canvas: { label: "Canvas Flow", chipClass: "bg-[#f3e8ff] text-[#6d28d9]" },
  dashboard: { label: "Dashboard", chipClass: "bg-[#dcfce7] text-[#15803d]" },
}

export function KnowledgePinSearchDock({
  searchQuery,
  onSearchChange,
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
  onClearPopoverFilters,
  onClearAll,
}: KnowledgePinSearchDockProps) {
  const [fanOpen, setFanOpen] = useState(false)
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setFanOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFanOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [])

  const activeChips = useMemo<ActiveChip[]>(() => {
    const list: ActiveChip[] = []
    selectedTypes.forEach((type) => {
      list.push({
        key: `type-${type}`,
        label: TYPE_CHIP_META[type].label,
        chipClass: TYPE_CHIP_META[type].chipClass,
        onRemove: () => onTypesChange(selectedTypes.filter((t) => t !== type)),
      })
    })
    selectedScopes.forEach((scope) => {
      const warm = scope === "pinned" || scope === "draft"
      list.push({
        key: `scope-${scope}`,
        label: KNOWLEDGE_SCOPE_LABELS[scope],
        chipClass: warm ? "bg-[#fff3d1] text-[#9a6d0b]" : "bg-[#efeff3] text-[#4a4a55]",
        onRemove: () => onScopesChange(selectedScopes.filter((s) => s !== scope)),
      })
    })
    selectedCategories.forEach((cat) => {
      list.push({
        key: `cat-${cat}`,
        label: cat,
        chipClass: "bg-[#efeff3] text-[#4a4a55]",
        onRemove: () => onCategoriesChange(selectedCategories.filter((c) => c !== cat)),
      })
    })
    selectedTags.forEach((tag) => {
      list.push({
        key: `tag-${tag}`,
        label: `#${tag}`,
        chipClass: "bg-[#f3e8ff] text-[#6d28d9]",
        onRemove: () => onTagsChange(selectedTags.filter((t) => t !== tag)),
      })
    })
    return list
  }, [
    selectedTypes,
    selectedScopes,
    selectedCategories,
    selectedTags,
    onTypesChange,
    onScopesChange,
    onCategoriesChange,
    onTagsChange,
  ])

  const inlineChips = activeChips.slice(0, 2)
  const overflowChips = activeChips.slice(2)
  const activeFilterCount = activeChips.length
  const hasAnyActive = Boolean(searchQuery) || activeFilterCount > 0

  const quickCards = useMemo<QuickFilterCardDef[]>(
    () => [
      {
        id: "doc",
        label: "Tài liệu",
        tilt: -5,
        rise: 0,
        centerPct: 15,
        zIndex: 1,
        bandClass: "bg-gradient-to-b from-[#60a5fa] to-[#2563eb]",
        iconClass: "text-[#2563eb]",
        icon: FileText,
        isActive: selectedTypes.includes("doc"),
        onToggle: () =>
          onTypesChange(
            selectedTypes.includes("doc")
              ? selectedTypes.filter((t) => t !== "doc")
              : [...selectedTypes, "doc"],
          ),
      },
      {
        id: "canvas",
        label: "Canvas Flow",
        tilt: -1.8,
        rise: 5,
        centerPct: 38.3,
        zIndex: 2,
        bandClass: "bg-gradient-to-b from-[#a78bfa] to-[#7c3aed]",
        iconClass: "text-[#7c3aed]",
        icon: GitBranch,
        isActive: selectedTypes.includes("canvas"),
        onToggle: () =>
          onTypesChange(
            selectedTypes.includes("canvas")
              ? selectedTypes.filter((t) => t !== "canvas")
              : [...selectedTypes, "canvas"],
          ),
      },
      {
        id: "dashboard",
        label: "Dashboard",
        tilt: 1.8,
        rise: 5,
        centerPct: 61.7,
        zIndex: 3,
        bandClass: "bg-gradient-to-b from-[#34d399] to-[#059669]",
        iconClass: "text-[#059669]",
        icon: BarChart3,
        isActive: selectedTypes.includes("dashboard"),
        onToggle: () =>
          onTypesChange(
            selectedTypes.includes("dashboard")
              ? selectedTypes.filter((t) => t !== "dashboard")
              : [...selectedTypes, "dashboard"],
          ),
      },
      {
        id: "pinned",
        label: "Đã ghim",
        tilt: 5,
        rise: 0,
        centerPct: 85,
        zIndex: 4,
        bandClass: "bg-gradient-to-b from-[#ffd978] to-[#f6c13c]",
        iconClass: "text-[#b45309]",
        icon: Pin,
        isActive: selectedScopes.includes("pinned"),
        onToggle: () =>
          onScopesChange(
            selectedScopes.includes("pinned")
              ? selectedScopes.filter((s) => s !== "pinned")
              : [...selectedScopes, "pinned"],
          ),
      },
    ],
    [selectedTypes, selectedScopes, onTypesChange, onScopesChange],
  )

  const placeholderText =
    activeFilterCount > 0 ? "Tìm trong kết quả đã lọc..." : "Tìm tài liệu, tag, tác giả..."

  return (
    <div
      ref={dockRef}
      className="sticky bottom-5 z-30 mt-auto pt-4 w-full flex flex-col items-center pointer-events-none"
    >
      {/* Overflow Filter Chips Row (shown above bar when > 2 filters active & fan closed) */}
      <AnimatePresence>
        {overflowChips.length > 0 && !fanOpen && (
          <motion.div
            initial={{ opacity: 0, y: 6, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: 6, filter: "blur(6px)" }}
            transition={PINUI_MORPH}
            className="pointer-events-auto mb-2 flex flex-wrap items-center justify-center gap-1.5 max-w-[660px]"
          >
            <AnimatePresence mode="popLayout">
              {overflowChips.map((chip) => (
                <motion.span
                  key={chip.key}
                  layout
                  initial={{ opacity: 0, scale: 0.75, filter: "blur(6px)" }}
                  animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                  exit={{ opacity: 0, scale: 0.75, filter: "blur(6px)" }}
                  transition={PINUI_MORPH}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-[9px] pl-2.5 pr-1.5 text-[12px] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)]",
                    chip.chipClass,
                  )}
                >
                  <span className="truncate max-w-[140px]">{chip.label}</span>
                  <button
                    type="button"
                    onClick={chip.onRemove}
                    aria-label={`Bỏ lọc ${chip.label}`}
                    className="inline-flex h-4 w-4 items-center justify-center rounded-md hover:bg-black/10 transition-colors cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </motion.span>
              ))}
            </AnimatePresence>
            <button
              type="button"
              onClick={onClearAll}
              className="h-7 rounded-[9px] bg-white/95 px-2.5 text-[12px] font-medium text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.06),inset_0_0_0_1px_rgba(0,0,0,0.07)] hover:bg-white cursor-pointer transition-colors"
            >
              Xóa tất cả
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PinUI Dock Row: Search Composer + Filter Pill separated by exact 12px gap */}
      <div className="pointer-events-auto relative flex w-full max-w-[660px] items-center gap-[12px]">
        {/* LEFT: PinUI Search Composer Bar + Fanned Quick-Filter Cards */}
        <div className="relative flex-1 min-w-0">
          {/* Fanned Quick-Filter Cards behind the Search Bar */}
          <div
            aria-hidden={!fanOpen}
            style={{ clipPath: "inset(-60px -32px 0px -32px)" }}
            className="pointer-events-none absolute inset-x-0 bottom-[25px] z-10 h-[112px]"
          >
            <AnimatePresence>
              {fanOpen &&
                quickCards.map((card, i) => {
                  const Icon = card.icon
                  const isHovered = hoveredIdx === i
                  const neighborHovered = hoveredIdx !== null && hoveredIdx !== i
                  const lean = neighborHovered ? Math.sign(i - hoveredIdx!) : 0
                  const near = neighborHovered && Math.abs(i - hoveredIdx!) === 1

                  const targetX = neighborHovered ? lean * (near ? 10 : 4) : 0
                  const targetY = isHovered
                    ? -card.rise - 16
                    : neighborHovered
                      ? -card.rise + (near ? -3 : 0)
                      : -card.rise
                  const targetRotate = isHovered
                    ? card.tilt * 0.3
                    : neighborHovered
                      ? card.tilt + lean * (near ? 1.5 : 0.5)
                      : card.tilt
                  const targetScale = isHovered ? 1.05 : 1

                  return (
                    <motion.button
                      key={card.id}
                      type="button"
                      onMouseEnter={() => setHoveredIdx(i)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      onClick={() => {
                        card.onToggle()
                        setFanOpen(false)
                        inputRef.current?.focus()
                      }}
                      initial={{ y: "115%", rotate: 0, scale: 0.92, opacity: 0.8 }}
                      animate={{
                        x: targetX,
                        y: targetY,
                        rotate: targetRotate,
                        scale: targetScale,
                        opacity: 1,
                        zIndex: isHovered ? 10 : card.zIndex,
                      }}
                      exit={{
                        y: "115%",
                        rotate: 0,
                        scale: 0.92,
                        opacity: 0,
                        transition: {
                          ...PINUI_MORPH,
                          delay: (quickCards.length - 1 - i) * 0.03,
                        },
                      }}
                      whileTap={{ scale: 0.97, y: -10 - card.rise }}
                      transition={{
                        ...PINUI_MORPH,
                        delay: isHovered || neighborHovered ? 0 : 0.04 + i * 0.045,
                      }}
                      style={{
                        left: `calc(${card.centerPct}% - 56px)`,
                      }}
                      className={cn(
                        "pointer-events-auto absolute bottom-0 flex h-[96px] w-[112px] flex-col items-center justify-between overflow-hidden rounded-[13px] bg-gradient-to-b from-white via-white to-[#f4f4f5] pb-3.5 pt-0 text-center cursor-pointer select-none",
                        isHovered
                          ? "shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_16px_-10px_rgba(0,0,0,0.16),inset_0_0_0_1px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.95)]"
                          : "shadow-[0_1px_2px_rgba(0,0,0,0.04),inset_0_0_0_1px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.9)]",
                      )}
                    >
                      <div className={cn("h-3 w-full shrink-0", card.bandClass)} />
                      <div className="flex flex-1 flex-col items-center justify-center gap-1 px-2">
                        <div className="relative flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100/80">
                          <Icon className={cn("h-4 w-4", card.iconClass)} />
                          {card.isActive && (
                            <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#141414] text-white">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-medium tracking-[-0.01em] text-[#141414] truncate max-w-full">
                          {card.label}
                        </span>
                      </div>
                    </motion.button>
                  )
                })}
            </AnimatePresence>
          </div>

          {/* Main PinUI Search Bar */}
          <LayoutGroup id="kb-pinui-composer">
            <div className="relative z-20 flex h-[50px] w-full items-center gap-1.5 rounded-[16px] bg-white pl-3.5 pr-[9px] shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_-8px_rgba(0,0,0,0.14),inset_0_0_0_1px_rgba(0,0,0,0.07)] focus-within:shadow-[0_2px_4px_rgba(0,0,0,0.05),0_12px_30px_-8px_rgba(0,0,0,0.18),inset_0_0_0_1px_rgba(20,20,20,0.16)] transition-shadow duration-200">
              <Search className="h-4 w-4 shrink-0 text-[#86868c]" />

              {/* Inline PinUI Tinted Filter Chips (up to 2) */}
              <AnimatePresence mode="popLayout">
                {inlineChips.map((chip) => (
                  <motion.span
                    key={chip.key}
                    layout
                    initial={{ opacity: 0, scale: 0.6, y: -10, filter: "blur(6px)" }}
                    animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, scale: 0.7, filter: "blur(6px)" }}
                    transition={PINUI_MORPH}
                    className={cn(
                      "hidden sm:inline-flex h-[28px] shrink-0 items-center gap-1 rounded-[9px] pl-2 pr-1.5 text-[12px] font-medium tracking-[-0.005em]",
                      chip.chipClass,
                    )}
                  >
                    <span className="truncate max-w-[96px]">{chip.label}</span>
                    <button
                      type="button"
                      onClick={chip.onRemove}
                      aria-label={`Bỏ lọc ${chip.label}`}
                      className="inline-flex h-4 w-4 items-center justify-center rounded-md hover:bg-black/10 transition-colors cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </motion.span>
                ))}
              </AnimatePresence>

              {overflowChips.length > 0 && (
                <motion.span
                  layout
                  transition={PINUI_MORPH}
                  className="hidden sm:inline-flex h-[26px] shrink-0 items-center rounded-[8px] bg-[#efeff3] px-2 text-[11.5px] font-semibold text-[#4a4a55] tabular-nums"
                >
                  +{overflowChips.length}
                </motion.span>
              )}

              {/* Input + Animated PinUI Placeholder */}
              <motion.div
                layout="position"
                transition={PINUI_MORPH}
                className="relative flex flex-1 min-w-[90px] h-full items-center"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  aria-label="Tìm kiếm tài liệu Knowledge Hub"
                  className="h-full w-full border-0 bg-transparent text-[14.5px] text-[#141414] tracking-[-0.005em] focus:outline-none"
                />
                {!searchQuery && (
                  <div className="pointer-events-none absolute inset-0 flex items-center overflow-hidden">
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.span
                        key={placeholderText}
                        initial={{ opacity: 0, x: 8, filter: "blur(4px)" }}
                        animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                        exit={{ opacity: 0, x: -8, filter: "blur(4px)" }}
                        transition={PINUI_FADE}
                        className="truncate text-[14.5px] text-[#a3a3a8] tracking-[-0.005em]"
                      >
                        {placeholderText}
                      </motion.span>
                    </AnimatePresence>
                  </div>
                )}
              </motion.div>

              {/* Right Bar Controls: + Quick-Filter Fan & Circular Clear/Focus Button */}
              <div className="flex items-center gap-1 shrink-0">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.86 }}
                  transition={PINUI_MORPH}
                  onClick={() => setFanOpen((v) => !v)}
                  aria-label="Mở lọc nhanh"
                  title="Lọc nhanh theo loại"
                  className={cn(
                    "flex h-[34px] w-[34px] items-center justify-center rounded-[10px] transition-colors cursor-pointer",
                    fanOpen
                      ? "bg-[#efeff3] text-[#141414]"
                      : "text-[#86868c] hover:bg-[#f4f4f5] hover:text-[#141414]",
                  )}
                >
                  <motion.span
                    animate={{ rotate: fanOpen ? 45 : 0 }}
                    transition={PINUI_MORPH}
                    className="inline-flex items-center justify-center"
                  >
                    <Plus className="h-[18px] w-[18px]" />
                  </motion.span>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  transition={PINUI_MORPH}
                  onClick={() => {
                    if (searchQuery) {
                      onSearchChange("")
                      inputRef.current?.focus()
                    } else if (activeFilterCount > 0) {
                      onClearAll()
                    } else {
                      inputRef.current?.focus()
                    }
                  }}
                  aria-label={hasAnyActive ? "Xóa tìm kiếm và lọc" : "Tìm kiếm"}
                  title={
                    searchQuery
                      ? "Xóa từ khóa"
                      : activeFilterCount > 0
                        ? "Xóa tất cả bộ lọc"
                        : "Nhấn để tìm kiếm"
                  }
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer",
                    hasAnyActive
                      ? "bg-[#141414] text-white hover:bg-[#2a2a2d]"
                      : "bg-[#efeff1] text-[#b6b6bc] hover:text-[#86868c]",
                  )}
                >
                  <AnimatePresence mode="popLayout" initial={false}>
                    {hasAnyActive ? (
                      <motion.span
                        key="clear-icon"
                        initial={{ opacity: 0, scale: 0.7, filter: "blur(4px)" }}
                        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                        exit={{ opacity: 0, scale: 0.7, filter: "blur(4px)" }}
                        transition={PINUI_FADE}
                        className="inline-flex items-center justify-center"
                      >
                        <X className="h-[15px] w-[15px]" />
                      </motion.span>
                    ) : (
                      <motion.span
                        key="search-icon"
                        initial={{ opacity: 0, scale: 0.7, filter: "blur(4px)" }}
                        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                        exit={{ opacity: 0, scale: 0.7, filter: "blur(4px)" }}
                        transition={PINUI_FADE}
                        className="inline-flex items-center justify-center"
                      >
                        <Search className="h-[15px] w-[15px]" />
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.button>
              </div>
            </div>
          </LayoutGroup>
        </div>

        {/* RIGHT: Filter Block separated by exact 12px (gap-[12px]) */}
        <div className="shrink-0">
          <KnowledgeFilterPopover
            items={items}
            userEmails={userEmails}
            canCreate={canCreate}
            selectedTypes={selectedTypes}
            selectedScopes={selectedScopes}
            selectedCategories={selectedCategories}
            selectedTags={selectedTags}
            onTypesChange={onTypesChange}
            onScopesChange={onScopesChange}
            onCategoriesChange={onCategoriesChange}
            onTagsChange={onTagsChange}
            onClearAll={onClearPopoverFilters}
            placement="top"
            variant="pinui"
          />
        </div>
      </div>
    </div>
  )
}
