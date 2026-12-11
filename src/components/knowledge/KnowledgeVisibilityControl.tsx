import React from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Globe, Lock, Shield, Users } from "lucide-react"
import type { UserRole } from "@/data/mockData"
import type { KnowledgeVisibility } from "@/types/knowledge"
import { ALL_ROLES } from "@/lib/knowledgePermissions"
import { easings, springs } from "@/lib/motion"
import { cn } from "@/lib/utils"

export function KnowledgeVisibilityBadge({
  visibility,
  allowedRoles,
  compact = false,
}: {
  visibility: KnowledgeVisibility
  allowedRoles?: UserRole[]
  compact?: boolean
}) {
  if (visibility === "internal") {
    return (
      <span
        title="Nội bộ UX (Admin, Design Owner, Designer)"
        className="inline-flex items-center gap-1 rounded-md border border-violet-200/80 bg-violet-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-violet-700"
      >
        <Shield className="h-3 w-3 shrink-0" />
        <span>{compact ? "Nội bộ" : "Nội bộ UX"}</span>
      </span>
    )
  }

  if (visibility === "custom") {
    const label = allowedRoles && allowedRoles.length > 0 ? allowedRoles.join(", ") : "Tùy chọn Role"
    return (
      <span
        title={`Chỉ định: ${label}`}
        className="inline-flex items-center gap-1 rounded-md border border-amber-200/80 bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-700 max-w-[140px]"
      >
        <Users className="h-3 w-3 shrink-0" />
        <span className="truncate">{compact ? `${allowedRoles?.length || 0} Role` : label}</span>
      </span>
    )
  }

  return (
    <span
      title="Tất cả mọi người (5 vai trò)"
      className="inline-flex items-center gap-1 rounded-md border border-emerald-200/80 bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-700"
    >
      <Globe className="h-3 w-3 shrink-0" />
      <span>Tất cả</span>
    </span>
  )
}

interface KnowledgeVisibilityControlProps {
  visibility: KnowledgeVisibility
  allowedRoles: UserRole[]
  onChange: (visibility: KnowledgeVisibility, allowedRoles: UserRole[]) => void
  stacked?: boolean
}

export function KnowledgeVisibilityControl({
  visibility,
  allowedRoles,
  onChange,
  stacked = false,
}: KnowledgeVisibilityControlProps) {
  const options: Array<{
    value: KnowledgeVisibility
    label: string
    desc: string
    icon: React.ReactNode
  }> = [
    {
      value: "internal",
      label: "Nội bộ UX",
      desc: "Admin, Design Owner, Designer",
      icon: <Lock className="h-3.5 w-3.5 text-violet-600" />,
    },
    {
      value: "all",
      label: "Tất cả mọi người",
      desc: "Toàn bộ 5 vai trò trong Portal",
      icon: <Globe className="h-3.5 w-3.5 text-emerald-600" />,
    },
    {
      value: "custom",
      label: "Chọn từng Role",
      desc: "Tùy chỉnh danh sách vai trò được xem",
      icon: <Users className="h-3.5 w-3.5 text-amber-600" />,
    },
  ]

  const toggleRole = (role: UserRole) => {
    const exists = allowedRoles.includes(role)
    const next = exists ? allowedRoles.filter((r) => r !== role) : [...allowedRoles, role]
    onChange("custom", next.length > 0 ? next : ["Admin"])
  }

  return (
    <div className="space-y-2.5">
      <div className={stacked ? "flex flex-col gap-2" : "grid grid-cols-1 sm:grid-cols-3 gap-2"}>
        {options.map((opt) => {
          const active = visibility === opt.value
          return (
            <motion.button
              key={opt.value}
              type="button"
              whileTap={{ scale: 0.97 }}
              transition={springs.snappy}
              onClick={() =>
                onChange(
                  opt.value,
                  opt.value === "custom" && allowedRoles.length === 0
                    ? ["Admin", "Design Owner", "Designer"]
                    : allowedRoles,
                )
              }
              className={cn(
                "flex w-full min-w-0 items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors cursor-pointer",
                active
                  ? "border-slate-900 bg-slate-50/90 shadow-2xs"
                  : "border-slate-200/80 bg-white hover:border-slate-300",
              )}
            >
              <div className="mt-0.5 shrink-0">{opt.icon}</div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 break-words">{opt.label}</p>
                <p className="text-[11px] text-slate-500 leading-snug break-words">{opt.desc}</p>
              </div>
            </motion.button>
          )
        })}
      </div>

      <AnimatePresence initial={false}>
        {visibility === "custom" && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: easings.easeOutCubic }}
            className="overflow-hidden"
          >
            <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
              {ALL_ROLES.map((role) => {
                const checked = allowedRoles.includes(role)
                return (
                  <label
                    key={role}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors",
                      checked
                        ? "border-slate-900 bg-white text-slate-900 shadow-2xs"
                        : "border-slate-200 bg-white/60 text-slate-600 hover:bg-white",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRole(role)}
                      className="accent-slate-900 rounded"
                    />
                    <span>{role}</span>
                  </label>
                )
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
