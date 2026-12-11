import React, { useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, LayoutGroup, motion } from "framer-motion"
import {
  BarChart3,
  Boxes,
  Check,
  ClipboardCheck,
  Compass,
  FolderOpen,
  Layers,
  Rocket,
  Search,
  X,
} from "lucide-react"
import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeItemMeta,
  type KnowledgeType,
} from "@/types/knowledge"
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

const CATEGORY_VISUAL_META: Record<
  string,
  {
    bandClass: string
    iconClass: string
    chipClass: string
    icon: React.ComponentType<{ className?: string }>
  }
> = {
  "Quy trình & Chuẩn": {
    bandClass: "bg-gradient-to-b from-[#60a5fa] to-[#2563eb]",
    iconClass: "text-[#2563eb]",
    chipClass: "bg-[#e7edff] text-[#2b4ec4]",
    icon: ClipboardCheck,
  },
  "Design System": {
    bandClass: "bg-gradient-to-b from-[#a78bfa] to-[#7c3aed]",
    iconClass: "text-[#7c3aed]",
    chipClass: "bg-[#f3e8ff] text-[#6d28d9]",
    icon: Layers,
  },
  "Sản phẩm / Squad": {
    bandClass: "bg-gradient-to-b from-[#38bdf8] to-[#0284c7]",
    iconClass: "text-[#0284c7]",
    chipClass: "bg-[#e0f2fe] text-[#0369a1]",
    icon: Boxes,
  },
  "UX Research": {
    bandClass: "bg-gradient-to-b from-[#fb7185] to-[#e11d48]",
    iconClass: "text-[#e11d48]",
    chipClass: "bg-[#ffe4e6] text-[#be123c]",
    icon: Compass,
  },
  "Báo cáo": {
    bandClass: "bg-gradient-to-b from-[#34d399] to-[#059669]",
    iconClass: "text-[#059669]",
    chipClass: "bg-[#dcfce7] text-[#15803d]",
    icon: BarChart3,
  },
  Onboarding: {
    bandClass: "bg-gradient-to-b from-[#ffd978] to-[#f59e0b]",
    iconClass: "text-[#b45309]",
    chipClass: "bg-[#fef3c7] text-[#b45309]",
    icon: Rocket,
  },
  "Khác": {
    bandClass: "bg-gradient-to-b from-[#cbd5e1] to-[#64748b]",
    iconClass: "text-[#475569]",
    chipClass: "bg-[#f1f5f9] text-[#475569]",
    icon: FolderOpen,
  },
}

const FAN_CENTER_PCT = [8, 22, 36, 50, 64, 78, 92]
const FAN_TILTS = [-7.5, -5, -2.5, 0, 2.5, 5, 7.5]
const FAN_RISES = [0, 5, 9, 11, 9, 5, 0]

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
        inputRef.current?.blur()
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
        chipClass: CATEGORY_VISUAL_META[cat]?.chipClass ?? "bg-[#efeff3] text-[#4a4a55]",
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
    () =>
      KNOWLEDGE_CATEGORIES.map((cat, i) => {
        const visual = CATEGORY_VISUAL_META[cat] ?? CATEGORY_VISUAL_META["Khác"]
        const isActive = selectedCategories.includes(cat)
        return {
          id: cat,
          label: cat,
          tilt: FAN_TILTS[i] ?? 0,
          rise: FAN_RISES[i] ?? 0,
          centerPct: FAN_CENTER_PCT[i] ?? 50,
          zIndex: i + 1,
          bandClass: visual.bandClass,
          iconClass: visual.iconClass,
          icon: visual.icon,
          isActive,
          onToggle: () =>
            onCategoriesChange(
              isActive
                ? selectedCategories.filter((c) => c !== cat)
                : [...selectedCategories, cat],
            ),
        }
      }),
    [selectedCategories, onCategoriesChange],
  )

  const placeholderText =
    selectedCategories.length === 1 &&
    selectedTypes.length === 0 &&
    selectedScopes.length === 0 &&
    selectedTags.length === 0
      ? `Tìm trong ${selectedCategories[0]}...`
      : activeFilterCount > 0
        ? "Tìm trong kết quả đã lọc..."
        : "Tìm tài liệu, danh mục, tag, tác giả..."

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
            className="pointer-events-auto mb-2 flex flex-wrap items-center justify-center gap-1.5 max-w-[740px]"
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
                    onClick={(e) => {
                      e.stopPropagation()
                      chip.onRemove()
                    }}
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
      <div className="pointer-events-auto relative flex w-full max-w-[740px] items-center gap-[12px]">
        {/* LEFT: PinUI Search Composer Bar + Fanned Category Cards */}
        <div className="relative flex-1 min-w-0">
          {/* Mobile Horizontal Category Strip (slides up above bar when input focused) */}
          <AnimatePresence>
            {fanOpen && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={PINUI_MORPH}
                className="sm:hidden absolute inset-x-0 bottom-[56px] z-10 flex items-center gap-2 overflow-x-auto pb-1.5"
              >
                {quickCards.map((card) => {
                  const Icon = card.icon
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        card.onToggle()
                        setFanOpen(false)
                      }}
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-2.5 py-2 text-[11.5px] font-semibold text-[#141414] shadow-[0_2px_8px_rgba(0,0,0,0.08),inset_0_0_0_1px_rgba(0,0,0,0.07)] cursor-pointer",
                        card.isActive && "ring-2 ring-[#141414]",
                      )}
                    >
                      <Icon className={cn("h-3.5 w-3.5", card.iconClass)} />
                      <span>{card.label}</span>
                      {card.isActive && <Check className="h-3 w-3 text-[#141414]" />}
                    </button>
                  )
                })}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Desktop Fanned Category Cards behind the Search Bar */}
          <div
            aria-hidden={!fanOpen}
            style={{ clipPath: "inset(-64px -40px 0px -40px)" }}
            className="hidden sm:block pointer-events-none absolute inset-x-0 bottom-[26px] z-10 h-[120px]"
          >
            <AnimatePresence>
              {fanOpen &&
                quickCards.map((card, i) => {
                  const Icon = card.icon
                  const isHovered = hoveredIdx === i
                  const neighborHovered = hoveredIdx !== null && hoveredIdx !== i
                  const dist = neighborHovered ? Math.abs(i - hoveredIdx!) : 0
                  const lean = neighborHovered ? Math.sign(i - hoveredIdx!) : 0

                  const targetX = neighborHovered
                    ? lean * (dist === 1 ? 18 : dist === 2 ? 10 : 4)
                    : 0
                  const targetY = isHovered
                    ? -card.rise - 18
                    : neighborHovered
                      ? -card.rise + (dist === 1 ? -4 : 0)
                      : -card.rise
                  const targetRotate = isHovered
                    ? card.tilt * 0.25
                    : neighborHovered
                      ? card.tilt + lean * (dist === 1 ? 1.5 : 0.5)
                      : card.tilt
                  const targetScale = isHovered ? 1.07 : 1

                  return (
                    <motion.button
                      key={card.id}
                      type="button"
                      onMouseEnter={() => setHoveredIdx(i)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        card.onToggle()
                        setFanOpen(false)
                      }}
                      initial={{ y: "115%", rotate: 0, scale: 0.92, opacity: 0.8 }}
                      animate={{
                        x: targetX,
                        y: targetY,
                        rotate: targetRotate,
                        scale: targetScale,
                        opacity: 1,
                        zIndex: isHovered ? 20 : card.zIndex,
                      }}
                      exit={{
                        y: "115%",
                        rotate: 0,
                        scale: 0.92,
                        opacity: 0,
                        transition: {
                          ...PINUI_MORPH,
                          delay: (quickCards.length - 1 - i) * 0.025,
                        },
                      }}
                      whileTap={{ scale: 0.97, y: -10 - card.rise }}
                      transition={{
                        ...PINUI_MORPH,
                        delay: isHovered || neighborHovered ? 0 : 0.03 + i * 0.035,
                      }}
                      style={{
                        left: `calc(${card.centerPct}% - 48px)`,
                      }}
                      className={cn(
                        "pointer-events-auto absolute bottom-0 flex h-[96px] w-[96px] flex-col items-center justify-between overflow-hidden rounded-[13px] bg-gradient-to-b from-white via-white to-[#f4f4f5] pb-3 pt-0 text-center cursor-pointer select-none",
                        isHovered
                          ? "shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_16px_-10px_rgba(0,0,0,0.16),inset_0_0_0_1px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.95)]"
                          : "shadow-[0_1px_2px_rgba(0,0,0,0.04),inset_0_0_0_1px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.9)]",
                      )}
                    >
                      <div className={cn("h-3 w-full shrink-0", card.bandClass)} />
                      <div className="flex flex-1 flex-col items-center justify-center gap-1 px-1.5">
                        <div className="relative flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100/80">
                          <Icon className={cn("h-4 w-4", card.iconClass)} />
                          {card.isActive && (
                            <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#141414] text-white">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <span className="text-[10.5px] font-semibold leading-[1.2] tracking-[-0.01em] text-[#141414] line-clamp-2 max-w-full">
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
            <div
              onClick={() => {
                inputRef.current?.focus()
                setFanOpen(true)
              }}
              className="relative z-20 flex h-[50px] w-full items-center gap-1.5 rounded-[16px] bg-white pl-3.5 pr-[9px] shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_-8px_rgba(0,0,0,0.14),inset_0_0_0_1px_rgba(0,0,0,0.07)] focus-within:shadow-[0_2px_4px_rgba(0,0,0,0.05),0_12px_30px_-8px_rgba(0,0,0,0.18),inset_0_0_0_1px_rgba(20,20,20,0.16)] transition-shadow duration-200 cursor-text"
            >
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
                      onClick={(e) => {
                        e.stopPropagation()
                        chip.onRemove()
                      }}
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
                  onFocus={() => setFanOpen(true)}
                  onClick={() => setFanOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setFanOpen(false)
                    } else if (e.key === "Escape") {
                      setFanOpen(false)
                      inputRef.current?.blur()
                    }
                  }}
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

              {/* Right Bar Control: Circular Clear/Focus Button */}
              <div className="flex items-center shrink-0">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  transition={PINUI_MORPH}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (searchQuery) {
                      onSearchChange("")
                      inputRef.current?.focus()
                    } else if (activeFilterCount > 0) {
                      onClearAll()
                    } else {
                      inputRef.current?.focus()
                      setFanOpen(true)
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
        <div className="shrink-0" onMouseDown={() => setFanOpen(false)}>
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
