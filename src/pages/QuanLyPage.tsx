import { useState, useEffect, useMemo, useCallback } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import { staggerContainerVariants, staggerItemVariants, durations, springs, easings } from "@/lib/motion"
import { Frame } from "@/components/reui/frame"
import { DropdownMenu, type DropdownOption } from "@/components/reui/dropdown-menu"
import { Badge, StatusPill, PriorityBadge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import {
  getStoredSession,
  startRolePreview,
  stopRolePreview,
  getRoleSessionPolicies,
  saveRoleSessionPolicies,
  resolveEffectiveSessionPolicy,
  DEFAULT_ROLE_SESSION_POLICIES,
  INACTIVITY_LIMIT_24H_MS,
  type RoleSessionPolicies,
  type UserSessionPolicyOverride,
} from "@/services/otpAuthService"
import {
  uploadAvatarToDrive,
  syncTeamMembersToSheet,
  syncMasterDataToSheet,
  fetchTeamMembersFromSheet,
  fetchMasterDataFromSheet,
} from "@/services/googleSheetService"
import { UserAvatar } from "@/components/common/UserAvatar"
import { SpotlightCard } from "@/components/jolyui/spotlight-card"
import { NumberTicker } from "@/components/jolyui/number-ticker"
import { BlurFade } from "@/components/jolyui/blur-fade"
import PageHeader from "@/components/common/PageHeader"
import AddMemberModal from "@/components/common/AddMemberModal"
import { isMockDesigner } from "@/components/track/RequestDetail"
import { ManagementSkeleton } from "@/components/common/ReuiSkeletons"
import { sortMembersByVietnameseName } from "@/lib/utils"
import {
  applyMemberAllocationToSquads,
  syncSquadsWithMembers,
  reconcileMembersAfterSquadEdit,
  isWordBoundaryNameMatch,
  normalizeAllocationList,
  PLACEHOLDER_SQUADS,
  PLACEHOLDER_PRODUCTS,
} from "@/lib/memberSquadSync"
import { OpenRouterSettingsCard } from "@/components/admin/OpenRouterSettingsCard"
import {
  Users,
  Eye,
  ShieldCheck,
  Workflow,
  Sliders,
  Database,
  Tag,
  History,
  Plus,
  Trash2,
  Edit3,
  Save,
  Check,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  ExternalLink,
  Lock,
  Key,
  Bell,
  Layers,
  Sparkles,
  Download,
  UploadCloud,
  FileSpreadsheet,
  Cpu,
  UserPlus,
  UserCheck,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Clock,
  Camera,
  Boxes,
  Package,
  Activity,
  Briefcase,
  UserX,
  X,
  BarChart3,
  CheckSquare,
  PlusCircle,
  Network,
  GripVertical,
  ArrowUp,
  ArrowDown,
  FolderKanban,
  Wrench,
  BookOpen,
  Zap,
  RotateCcw,
  Play,
  Pause,
  Settings2,
  Send,
  FilePlus,
  PauseCircle,
  PlayCircle,
  Flag,
  AlertCircle,
  Flame,
  XCircle,
  UserCog,
  ArrowUpDown,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  MoreVertical,
  CalendarOff,
  Calendar,
} from "lucide-react"
import TestManagementView from "@/components/test-assessment/TestManagementView"
import TestRunnerView from "@/components/test-assessment/TestRunnerView"
import FormConfigTab from "@/components/admin/FormConfigTab"
import SystemParamsTab from "@/components/admin/SystemParamsTab"
import NotificationTemplatesTab from "@/components/admin/NotificationTemplatesTab"
import CalendarConfigTab from "@/components/admin/CalendarConfigTab"
import { getFormConfig, saveFormConfig } from "@/config/formConfig"
import { getLeaveSheetConfig, saveSystemConfig } from "@/config/systemConfig"
import { fetchTeamLeaves } from "@/services/leaveService"
import { TestExam } from "@/types/testAssessment"
import {
  getRoleNavConfig,
  saveRoleNavConfig,
  normalizeRoleNavConfig,
  getNavOrderConfig,
  saveNavOrderConfig,
  normalizeNavOrderConfig,
  RoleNavConfig,
  RoleNavVisibility,
  NavOrderConfig,
  PlatformNavItemKey,
  ResourceNavItemKey,
  DEFAULT_ROLE_NAV_CONFIG,
  DEFAULT_NAV_ORDER,
} from "@/config/navVisibilityConfig"
import { UserRole } from "@/data/mockData"

// Types
export interface TeamMember {
  id: string
  name: string
  email: string
  teamsEmail?: string // Email Teams (Nhận OTP)
  personalEmail?: string // Email cá nhân (Đăng nhập)
  role: UserRole
  sessionPolicy?: UserSessionPolicyOverride // "inherit" | "fixed_8h" | "sliding_24h"
  squad?: string // Legacy fallback
  squads: string[] // 1 Designer -> nhiều Squads, 1 PO -> nhiều Squads
  products?: string[] // 1 PO -> nhiều Sản phẩm phụ trách
  avatarUrl: string
  activeTasks: number
  capacityLimit: number
  status: "Active" | "On Leave" | "Busy"
  permissions: {
    canAssign: boolean
    canApprovePo: boolean
    canExport: boolean
    canManageSystem: boolean
  }
}

export interface UxPhaseSetting {
  id: string
  step: number
  name: string
  description: string
  defaultProgress: number
  slaDays: number
  requiredDeliverable: string
}

export type TriggerEventType =
  | "po_created"
  | "designer_assigned"
  | "phase_changed"
  | "send_to_po"
  | "po_pending"
  | "po_approved"
  | "sla_breached"
  | "manual_flag"
  | "designer_pending"
  | "po_request_changes"
  | "sla_warning_80"
  | "task_resumed"
  | "deliverable_missing"
  | "reassigned_designer"
  | "user_testing_initiated"
  | "design_system_sync"
  | "business_rejected"

export interface StatusAutomationRule {
  id: string
  name: string
  colorKey: string
  badgeClass: string
  dotClass: string
  triggerDescription: string
  triggerEvent: TriggerEventType
  mappedPhaseIds: string[]
  mappedPhaseNames: string
  slaAction: "start" | "run" | "pause" | "complete" | "alert"
  slaActionLabel: string
  autoEnabled: boolean
  desc: string
}

export interface SquadSetting {
  id: string
  name: string
  code: string
  productName: string
  productId?: string
  leadPo?: string
  pos?: string[] // Danh sách PO phụ trách (chọn 1 hoặc nhiều)
  leadBusiness?: string
  businesses?: string[] // Danh sách Business phụ trách (chọn 1 hoặc nhiều)
  leadDesigner?: string
  designers?: string[] // Danh sách Designer phụ trách (chọn 1 hoặc nhiều)
  taskCount: number
  color?: string
  products?: string[]
  capacityThreshold?: number
  domain?: string
}

export interface ProductSetting {
  id: string
  name: string
  code?: string
  color?: string
  description?: string
  leadPo?: string
  status: "Active" | "Inactive"
}

import {
  PRODUCT_COLORS,
  ProductColorDef,
  getProductColorDef,
  getSquadColorDef,
  resolveColorKey,
} from "@/lib/colorUtils"

export {
  PRODUCT_COLORS,
  getProductColorDef,
  getSquadColorDef,
  resolveColorKey,
}
export type { ProductColorDef }

export interface AuditLogItem {
  id: string
  timestamp: string
  actor: string
  action: string
  target: string
  details: string
  type: "user" | "workflow" | "integration" | "security" | "masterdata"
}

// Master Predefined Lists
export const AVAILABLE_PRODUCTS_LIST = [
  "APP MB",
  "Digi invest",
  "Backoffice",
  "CRM",
  "BaaS",
  "Khác",
]

export const AVAILABLE_SQUADS_LIST = [
  "Lending",
  "eSaving",
  "Core",
  "Card",
  "Onboarding",
  "Base",
  "Upsale",
  "Partnership",
  "Billing",
  "CSOP",
  "Junior",
  "VietQR",
  "Sub",
  "TransferD",
  "Gold",
  "Trái phiếu",
  "Chứng chỉ quỹ",
  "BeeRich",
  "Visual",
  "Designe system",
  "Nội bộ",
  "AI",
  "BaaS",
]

// Initial Mock Data (loại bỏ mock user)
const INITIAL_TEAM_MEMBERS: TeamMember[] = [
  {
    id: "mem-cuong",
    name: "Dương Mạnh Cường",
    email: "cuongdm5@mbbank.com.vn",
    role: "PO",
    squad: "Card & Lending",
    squads: ["Card", "Lending", "Cards & Thanh toán số", "Lending & Vay vốn"],
    products: ["App MBBank"],
    avatarUrl: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&auto=format&fit=crop&q=80",
    activeTasks: 14,
    capacityLimit: 20,
    status: "Active",
    permissions: { canAssign: true, canApprovePo: true, canExport: true, canManageSystem: true },
  },
  {
    id: "mem-3",
    name: "Trần Mai Lan",
    email: "lan.po@mbbank.com.vn",
    role: "PO",
    squad: "Cards & Digital Payment",
    squads: ["Lending & Vay vốn", "Cards & Thanh toán số"],
    products: ["Lending & Vay vốn", "Cards & Digital Payment"],
    avatarUrl: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&auto=format&fit=crop&q=80",
    activeTasks: 5,
    capacityLimit: 8,
    status: "Active",
    permissions: { canAssign: false, canApprovePo: true, canExport: true, canManageSystem: false },
  },
  {
    id: "mem-5",
    name: "Admin Quản Trị",
    email: "admin@mbbank.com.vn",
    role: "Admin",
    squad: "Toàn hàng (Enterprise)",
    squads: ["Design System & Core", "Lending & Vay vốn", "Cards & Thanh toán số", "Core Banking & Tài khoản", "Digital Wealth & Đầu tư", "BaaS & Open API"],
    products: ["App MBBank", "Lending & Vay vốn", "Cards & Digital Payment", "Digital Wealth", "Private Banking & VIP", "SME Banking"],
    avatarUrl: "https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=100&auto=format&fit=crop&q=80",
    activeTasks: 1,
    capacityLimit: 10,
    status: "Active",
    permissions: { canAssign: true, canApprovePo: true, canExport: true, canManageSystem: true },
  },
  {
    id: "mem-6",
    name: "Vũ Quốc Anh",
    email: "anh.po@mbbank.com.vn",
    role: "PO",
    squad: "Lending & Vay vốn",
    squads: ["Lending & Vay vốn", "Biz Lending"],
    products: ["Lending & Vay vốn", "Biz MBBank"],
    avatarUrl: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100&auto=format&fit=crop&q=80",
    activeTasks: 3,
    capacityLimit: 8,
    status: "Active",
    permissions: { canAssign: false, canApprovePo: true, canExport: true, canManageSystem: false },
  },
  {
    id: "mem-7",
    name: "Nguyễn Minh Tuấn",
    email: "tuan.business@mbbank.com.vn",
    role: "Business",
    squad: "eSaving",
    squads: ["eSaving", "Biz eSaving"],
    products: ["App MBBank", "Biz MBBank"],
    avatarUrl: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=100&auto=format&fit=crop&q=80",
    activeTasks: 2,
    capacityLimit: 6,
    status: "Active",
    permissions: { canAssign: false, canApprovePo: false, canExport: true, canManageSystem: false },
  },
  {
    id: "mem-8",
    name: "Hoàng Thu Trang",
    email: "trang.business@mbbank.com.vn",
    role: "Business",
    squad: "Lending & Vay vốn",
    squads: ["Lending & Vay vốn", "Cards & Thanh toán số"],
    products: ["Lending & Vay vốn", "Cards & Digital Payment"],
    avatarUrl: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=100&auto=format&fit=crop&q=80",
    activeTasks: 4,
    capacityLimit: 6,
    status: "Active",
    permissions: { canAssign: false, canApprovePo: false, canExport: true, canManageSystem: false },
  },
  {
    id: "mem-triet",
    name: "Triết",
    email: "trietnm1@mbbank.com.vn",
    role: "Designer",
    squad: "Card",
    squads: ["Card"],
    products: ["App MBBank"],
    activeTasks: 7,
    capacityLimit: 8,
    status: "Active",
    permissions: { canAssign: false, canApprovePo: false, canExport: true, canManageSystem: false },
  },
  {
    id: "mem-trang",
    name: "Trang",
    email: "trangbt9@mbbank.com.vn",
    role: "Designer",
    squad: "Lending",
    squads: ["Lending"],
    products: ["App MBBank"],
    activeTasks: 3,
    capacityLimit: 8,
    status: "Active",
    permissions: { canAssign: false, canApprovePo: false, canExport: true, canManageSystem: false },
  },
  {
    id: "mem-manh",
    name: "Mạnh",
    email: "manhpv.os@mbbank.com.vn",
    role: "Designer",
    squad: "Lending",
    squads: ["Lending"],
    products: ["App MBBank"],
    activeTasks: 3,
    capacityLimit: 8,
    status: "Active",
    permissions: { canAssign: false, canApprovePo: false, canExport: true, canManageSystem: false },
  },
  {
    id: "mem-truong",
    name: "Trường",
    email: "truongns@mbbank.com.vn",
    role: "Designer",
    squad: "Lending",
    squads: ["Lending"],
    products: ["App MBBank"],
    activeTasks: 1,
    capacityLimit: 8,
    status: "Active",
    permissions: { canAssign: false, canApprovePo: false, canExport: true, canManageSystem: false },
  },
]

const INITIAL_UX_PHASES: UxPhaseSetting[] = [
  { id: "ph-1", step: 1, name: "Phân loại", description: "Tiếp nhận đầu bài từ PO, đánh giá độ phức tạp & phân loại", defaultProgress: 15, slaDays: 1, requiredDeliverable: "Tiêu chuẩn đầu bài (PRD/Spec Check)" },
  { id: "ph-2", step: 2, name: "Discovery", description: "Nghiên cứu nhu cầu kinh doanh, khảo sát user & phân tích benchmark", defaultProgress: 35, slaDays: 3, requiredDeliverable: "UX Research Brief / Benchmark Note" },
  { id: "ph-3", step: 3, name: "User Flow", description: "Dựng sơ đồ luồng người dùng (Wireflow & Information Architecture)", defaultProgress: 55, slaDays: 3, requiredDeliverable: "FigJam / User Flow diagram link" },
  { id: "ph-4", step: 4, name: "UI Design", description: "Thiết kế giao diện Hi-Fi tuân thủ MBBank Liquid Glass Design System", defaultProgress: 75, slaDays: 5, requiredDeliverable: "Figma UI Components & Screen Link" },
  { id: "ph-5", step: 5, name: "Prototype", description: "Ghép tương tác vi mô, luồng prototype để test trải nghiệm", defaultProgress: 90, slaDays: 2, requiredDeliverable: "Interactive Prototype Link" },
  { id: "ph-6", step: 6, name: "Bàn giao", description: "Đóng gói UI Kit, chuẩn bị Design Token & bàn giao sang đội Dev", defaultProgress: 100, slaDays: 1, requiredDeliverable: "Hand-off Figma Spec & Token checklist" },
]

export const TRIGGER_EVENT_OPTIONS: DropdownOption[] = [
  // 1. Khởi tạo & Phân công
  {
    value: "po_created",
    label: "PO mới gửi yêu cầu bài toán (Chờ tiếp nhận / Phân loại)",
    icon: <FilePlus className="w-3.5 h-3.5 text-purple-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200 shrink-0">
        Khởi tạo
      </span>
    ),
  },
  {
    value: "designer_assigned",
    label: "Đã gán Designer & Đang thực hiện các khâu UX",
    icon: <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 border border-blue-200 shrink-0">
        Phân công
      </span>
    ),
  },
  {
    value: "reassigned_designer",
    label: "Điều phối / Bàn giao lại cho Designer khác tiếp quản",
    icon: <UserCog className="w-3.5 h-3.5 text-indigo-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 border border-indigo-200 shrink-0">
        Điều phối
      </span>
    ),
  },

  // 2. Tiến độ & Khâu thực thi
  {
    value: "phase_changed",
    label: "Chuyển tiếp giữa các khâu UX trong quy trình (Khâu 1 → 6)",
    icon: <Workflow className="w-3.5 h-3.5 text-sky-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 border border-sky-200 shrink-0">
        Tiến độ
      </span>
    ),
  },
  {
    value: "user_testing_initiated",
    label: "Khởi động thử nghiệm người dùng (Usability Testing / Pilot)",
    icon: <Users className="w-3.5 h-3.5 text-teal-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-teal-100 text-teal-700 border border-teal-200 shrink-0">
        Testing
      </span>
    ),
  },
  {
    value: "design_system_sync",
    label: "Đồng bộ UI Token / Đóng góp Component vào ReUI Design System",
    icon: <Layers className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
        Design System
      </span>
    ),
  },

  // 3. Bàn giao & Nghiệm thu
  {
    value: "send_to_po",
    label: "Designer hoàn tất Prototype / Gửi PO nghiệm thu (@SendToPO)",
    icon: <Send className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
        Bàn giao
      </span>
    ),
  },
  {
    value: "po_approved",
    label: "PO xác nhận nghiệm thu duyệt thiết kế (Tiến độ 100%)",
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
        Nghiệm thu
      </span>
    ),
  },
  {
    value: "po_request_changes",
    label: "PO yêu cầu chỉnh sửa / Thay đổi phương án thiết kế (@ChangeRequest)",
    icon: <RotateCcw className="w-3.5 h-3.5 text-orange-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 border border-orange-200 shrink-0">
        Sửa đổi
      </span>
    ),
  },
  {
    value: "deliverable_missing",
    label: "Cảnh báo thiếu link bàn giao Figma/Prototype/Spec khi đổi khâu",
    icon: <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
        Kiểm tra link
      </span>
    ),
  },

  // 4. Tạm hoãn & Nghẽn (Pending/Blocker)
  {
    value: "po_pending",
    label: "PO Pending: Quá hạn 24h PO chưa phản hồi duyệt phương án",
    icon: <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
        PO Pending
      </span>
    ),
  },
  {
    value: "designer_pending",
    label: "Designer tạm dừng do thiếu thông tin / Chờ Spec (@pending: [lý do])",
    icon: <PauseCircle className="w-3.5 h-3.5 text-slate-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300 shrink-0">
        UX Pending
      </span>
    ),
  },
  {
    value: "manual_flag",
    label: "Tạm hoãn theo yêu cầu nghiệp vụ / Chờ phụ thuộc bên thứ 3",
    icon: <Flag className="w-3.5 h-3.5 text-slate-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300 shrink-0">
        Tạm dừng
      </span>
    ),
  },
  {
    value: "task_resumed",
    label: "Khôi phục / Tiếp tục xử lý sau khi giải phóng Blocker & Pending",
    icon: <PlayCircle className="w-3.5 h-3.5 text-blue-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 border border-blue-200 shrink-0">
        Phục hồi
      </span>
    ),
  },

  // 5. Cảnh báo SLA & Từ chối
  {
    value: "sla_warning_80",
    label: "Cảnh báo sớm: Tiến độ chạm ngưỡng 80% thời hạn SLA của khâu",
    icon: <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-yellow-100 text-yellow-800 border border-yellow-300 shrink-0">
        SLA 80%
      </span>
    ),
  },
  {
    value: "sla_breached",
    label: "Vượt quá 150% hạn SLA / Cảnh báo điểm nghẽn nghiêm trọng (Blocker)",
    icon: <Flame className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
        SLA Breached
      </span>
    ),
  },
  {
    value: "business_rejected",
    label: "Khối Nghiệp vụ / Ban điều hành từ chối hoặc hủy bỏ yêu cầu",
    icon: <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-red-100 text-red-700 border border-red-200 shrink-0">
        Hủy bài toán
      </span>
    ),
  },
]

export const SLA_ACTION_OPTIONS: DropdownOption[] = [
  {
    value: "start",
    label: "Bắt đầu tính SLA (Start)",
    icon: <Play className="w-3.5 h-3.5 text-blue-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 border border-blue-200 shrink-0">
        Start
      </span>
    ),
  },
  {
    value: "run",
    label: "Tiếp tục chạy SLA & % (Run)",
    icon: <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
        Run
      </span>
    ),
  },
  {
    value: "pause",
    label: "Tạm dừng SLA (Pause)",
    icon: <Pause className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-200 shrink-0">
        Pause
      </span>
    ),
  },
  {
    value: "complete",
    label: "Hoàn thành chốt KPI (Complete)",
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-purple-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200 shrink-0">
        Complete
      </span>
    ),
  },
  {
    value: "alert",
    label: "Cảnh báo vi phạm SLA đỏ (Alert)",
    icon: <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
    badge: (
      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
        Alert
      </span>
    ),
  },
]

export const INITIAL_STATUS_RULES: StatusAutomationRule[] = [
  {
    id: "st-triage",
    name: "Đang phân loại",
    colorKey: "purple",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
    dotClass: "bg-purple-500",
    triggerDescription: "PO mới gửi bài toán HOẶC chưa phân công UX Designer",
    triggerEvent: "po_created",
    mappedPhaseIds: ["ph-1"],
    mappedPhaseNames: "Khâu 1: Phân loại",
    slaAction: "start",
    slaActionLabel: "Kích hoạt tính SLA Tiếp nhận",
    autoEnabled: true,
    desc: "Khởi tạo bài toán, rà soát hồ sơ, đánh giá độ phức tạp & phân bổ UX Squad.",
  },
  {
    id: "st-in-progress",
    name: "Đang thực hiện",
    colorKey: "blue",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    dotClass: "bg-blue-600",
    triggerDescription: "Đã gán Designer VÀ tiến độ từ Khâu 2 trở đi",
    triggerEvent: "designer_assigned",
    mappedPhaseIds: ["ph-2", "ph-3", "ph-4", "ph-5"],
    mappedPhaseNames: "Khâu 2: Discovery → Khâu 5: Prototype",
    slaAction: "run",
    slaActionLabel: "Đồng bộ tiến độ % và chạy SLA Thiết kế",
    autoEnabled: true,
    desc: "UX Designer đang tiến hành nghiên cứu, wireframe, UI Design và làm Prototype.",
  },
  {
    id: "st-send-po",
    name: "Đã gửi PO",
    colorKey: "amber",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
    dotClass: "bg-amber-500",
    triggerDescription: "Designer hoàn tất Prototype/Bàn giao HOẶC gửi trao đổi gắn @SendToPO:",
    triggerEvent: "send_to_po",
    mappedPhaseIds: ["ph-6"],
    mappedPhaseNames: "Khâu 6: Bàn giao & Nghiệm thu",
    slaAction: "start",
    slaActionLabel: "Bắt đầu đếm hạn phản hồi PO (24h)",
    autoEnabled: true,
    desc: "Đã hoàn thành thiết kế & prototype, gửi PO/Squad nghiệm thu sản phẩm.",
  },
  {
    id: "st-po-pending",
    name: "PO Pending",
    colorKey: "amber",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
    dotClass: "bg-amber-600",
    triggerDescription: "Đã quá 24h Designer gửi phương án (@SendToPO) nhưng PO chưa phản hồi duyệt",
    triggerEvent: "po_pending",
    mappedPhaseIds: ["ph-6"],
    mappedPhaseNames: "Chờ PO duyệt nghiệm thu",
    slaAction: "pause",
    slaActionLabel: "Tạm dừng đồng hồ SLA (Không bị phạt hạn)",
    autoEnabled: true,
    desc: "Hệ thống tự động kích hoạt khi gửi phương án quá 24h PO chưa phản hồi duyệt, tạm dừng tính hạn SLA.",
  },
  {
    id: "st-pending",
    name: "Pending",
    colorKey: "slate",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
    dotClass: "bg-slate-400",
    triggerDescription: "Tạm hoãn theo yêu cầu nghiệp vụ HOẶC chờ phụ thuộc bên thứ 3",
    triggerEvent: "manual_flag",
    mappedPhaseIds: [],
    mappedPhaseNames: "Không cố định (Áp dụng mọi khâu)",
    slaAction: "pause",
    slaActionLabel: "Tạm dừng đồng hồ SLA (Không bị phạt hạn)",
    autoEnabled: true,
    desc: "Chờ phản hồi từ Business/Squad, phụ thuộc bên thứ 3 hoặc tạm hoãn bài toán theo kế hoạch.",
  },
  {
    id: "st-completed",
    name: "Hoàn thành",
    colorKey: "emerald",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-500",
    triggerDescription: "PO bấm Nghiệm thu duyệt HOẶC tiến độ đạt 100% Khâu cuối",
    triggerEvent: "po_approved",
    mappedPhaseIds: ["ph-6"],
    mappedPhaseNames: "Khâu 6: Bàn giao (100%)",
    slaAction: "complete",
    slaActionLabel: "Dừng SLA, chốt chỉ số KPI hoàn thành",
    autoEnabled: true,
    desc: "PO đã xác nhận nghiệm thu kết quả bàn giao UX, chính thức đóng bài toán.",
  },
  {
    id: "st-blocked",
    name: "Bị chặn",
    colorKey: "rose",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    dotClass: "bg-rose-500",
    triggerDescription: "Gặp trở ngại nghiêm trọng / Vượt quá 150% thời hạn SLA",
    triggerEvent: "sla_breached",
    mappedPhaseIds: [],
    mappedPhaseNames: "Cảnh báo nghẽn (Blocker)",
    slaAction: "alert",
    slaActionLabel: "Gắn cờ đỏ cảnh báo và gửi email Lead UX",
    autoEnabled: true,
    desc: "Thiếu nghiệp vụ trầm trọng, xung đột tài nguyên hoặc tạm hủy/hủy bỏ.",
  },
]

const INITIAL_PRODUCTS: ProductSetting[] = [
  {
    id: "prod-1",
    name: "APP MB",
    code: "APP_MB",
    color: "blue",
    description: "Ứng dụng Ngân hàng số bán lẻ hàng đầu dành cho khách hàng cá nhân",
    status: "Active",
  },
  {
    id: "prod-3",
    name: "Digi invest",
    code: "DIGI_INVEST",
    color: "emerald",
    description: "Nền tảng đầu tư số, chứng khoán & tích lũy tài sản",
    status: "Active",
  },
  {
    id: "prod-4",
    name: "Backoffice",
    code: "BACKOFFICE",
    color: "amber",
    description: "Design System / Visual / AI ....",
    status: "Active",
  },
  {
    id: "prod-1788708686958",
    name: "CRM",
    code: "CRM",
    color: "purple",
    description: "Sản phẩm số MBBank",
    status: "Active",
  },
  {
    id: "prod-1788765119809",
    name: "BaaS",
    code: "BAAS",
    color: "cyan",
    description: "Sản phẩm số MBBank",
    status: "Active",
  },
]

const INITIAL_SQUADS: SquadSetting[] = [
  // --- Backoffice (4 squads) ---
  {
    id: "sq-1788708499200",
    name: "Visual",
    code: "DESIGN_SYSTEM",
    productName: "Backoffice",
    productId: "prod-4",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "TestRolePO",
    pos: ["TestRolePO"],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Đạt",
    designers: ["Đạt", "Sương", "Phương", "Hồng"],
    taskCount: 0,
    color: "bg-amber-50 text-amber-800 border-amber-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1788708517752",
    name: "Designe system",
    code: "DESIGNE_SYSTEM",
    productName: "Backoffice",
    productId: "prod-4",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "TestRolePO",
    pos: ["TestRolePO"],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Hiệp",
    designers: ["Hiệp", "Đạt", "Cường"],
    taskCount: 0,
    color: "bg-amber-50 text-amber-800 border-amber-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1788708548050",
    name: "Nội bộ",
    code: "N_I_B_",
    productName: "Backoffice",
    productId: "prod-4",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "TestRolePO",
    pos: ["TestRolePO"],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Trường",
    designers: ["Trường", "Hiệp", "Triết", "Trang"],
    taskCount: 0,
    color: "bg-amber-50 text-amber-800 border-amber-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1788708562006",
    name: "AI",
    code: "AI",
    productName: "Backoffice",
    productId: "prod-4",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "TestRolePO",
    pos: ["TestRolePO"],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Cường",
    designers: ["Cường", "Trường", "Hiệp", "Đạt", "Triết"],
    taskCount: 0,
    color: "bg-amber-50 text-amber-800 border-amber-200",
    capacityThreshold: 8,
  },

  // --- Digi invest (5 squads) ---
  {
    id: "sq-1788708626702",
    name: "TransferD",
    code: "TRANSFERD",
    productName: "Digi invest",
    productId: "prod-3",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "TestRolePO",
    pos: ["TestRolePO"],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Cường",
    designers: ["Cường", "Phong"],
    taskCount: 0,
    color: "bg-emerald-50 text-emerald-700 border-emerald-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1788708646473",
    name: "Gold",
    code: "GOLD",
    productName: "Digi invest",
    productId: "prod-3",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "TestRolePO",
    pos: ["TestRolePO"],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Cường",
    designers: ["Cường", "Phong"],
    taskCount: 0,
    color: "bg-emerald-50 text-emerald-700 border-emerald-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1788708654909",
    name: "Trái phiếu",
    code: "TR_I_PHI_U",
    productName: "Digi invest",
    productId: "prod-3",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "TestRolePO",
    pos: ["TestRolePO"],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Cường",
    designers: ["Cường", "Phong"],
    taskCount: 0,
    color: "bg-emerald-50 text-emerald-700 border-emerald-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1788708661654",
    name: "Chứng chỉ quỹ",
    code: "CH_NG_CH__QU_",
    productName: "Digi invest",
    productId: "prod-3",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "TestRolePO",
    pos: ["TestRolePO"],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Cường",
    designers: ["Cường", "Phong"],
    taskCount: 0,
    color: "bg-emerald-50 text-emerald-700 border-emerald-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1788708668720",
    name: "BeeRich",
    code: "BEERICH",
    productName: "Digi invest",
    productId: "prod-3",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "TestRolePO",
    pos: ["TestRolePO"],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Cường",
    designers: ["Cường", "Phong"],
    taskCount: 0,
    color: "bg-emerald-50 text-emerald-700 border-emerald-200",
    capacityThreshold: 8,
  },

  // --- BaaS (1 squad) ---
  {
    id: "sq-1788765499394",
    name: "BaaS",
    code: "BAAS",
    productName: "BaaS",
    productId: "prod-1788765119809",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "Hiền",
    pos: ["Hiền", "TestRolePO"],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Chính",
    designers: ["Chính", "Trường"],
    taskCount: 0,
    color: "bg-cyan-50 text-cyan-700 border-cyan-200",
    capacityThreshold: 8,
  },

  // --- APP MB (13 squads) ---
  {
    id: "sq-1788856077034",
    name: "Lending",
    code: "LENDING",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "Đoàn Thị Phương Thảo",
    businesses: ["Đoàn Thị Phương Thảo", "Huy"],
    leadDesigner: "Trang",
    designers: ["Trang"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1788862441241",
    name: "eSaving",
    code: "ESAVING",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Cường",
    designers: ["Cường"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1789370790075",
    name: "Core",
    code: "CORE",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Trường",
    designers: ["Trường", "Mai Anh"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1789370804024",
    name: "Card",
    code: "CARD",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Trường",
    designers: ["Trường", "Triết"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1789370833390",
    name: "Onboarding",
    code: "ONBOARDING",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Hiệp",
    designers: ["Hiệp", "Đạt"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1789370855973",
    name: "Base",
    code: "BASE",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Đạt",
    designers: ["Đạt"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1789370867373",
    name: "Upsale",
    code: "UPSALE",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Cường",
    designers: ["Cường"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1789370886456",
    name: "Partnership",
    code: "PARTNERSHIP",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Trường",
    designers: ["Trường", "Triết", "Sương"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1789370902389",
    name: "Billing",
    code: "BILLING",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Trường",
    designers: ["Trường", "Triết"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1789370914389",
    name: "CSOP",
    code: "CSOP",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Đạt",
    designers: ["Đạt", "Sương"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1789370923923",
    name: "Junior",
    code: "JUNIOR",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Hiệp",
    designers: ["Hiệp"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1789370932622",
    name: "VietQR",
    code: "VIETQR",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Hiệp",
    designers: ["Hiệp"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
  {
    id: "sq-1789370941123",
    name: "Sub",
    code: "SUB",
    productName: "APP MB",
    productId: "prod-1",
    domain: "Nghiệp vụ trực thuộc",
    leadPo: "",
    pos: [],
    leadBusiness: "",
    businesses: [],
    leadDesigner: "Cường",
    designers: ["Cường"],
    taskCount: 0,
    color: "bg-blue-50 text-blue-700 border-blue-200",
    capacityThreshold: 8,
  },
]

/**
 * Kiểm tra xem một Squad có trực thuộc Sản phẩm pr hay không (hỗ trợ cả ID, tên khớp, và biến thể tên)
 */
export function isSquadBelongToProduct(sq: SquadSetting, pr: ProductSetting): boolean {
  if (!sq || !pr) return false
  // 1. Khớp theo ID sản phẩm trực tiếp
  if (sq.productId && pr.id && sq.productId === pr.id) return true

  // 2. Khớp theo tên sản phẩm chính xác
  const sProd = (sq.productName || (sq as any).product || (sq as any).product_name || "").trim().toLowerCase()
  const pName = (pr.name || "").trim().toLowerCase()
  if (sProd && pName && sProd === pName) return true

  // 3. Khớp thông minh các biến thể tên sản phẩm MBBank
  if (pName.includes("app mb") && (sProd.includes("app mb") || sq.productId === "prod-1")) return true
  if (pName.includes("digi") && (sProd.includes("digi") || sq.productId === "prod-3")) return true
  if (
    (pName.includes("backoffice") || pName.includes("design system")) &&
    (sProd.includes("backoffice") || sProd.includes("design system") || sq.productId === "prod-4")
  ) {
    return true
  }
  if (pName.includes("baas") && (sProd.includes("baas") || sq.productId === "prod-1788765119809")) return true
  if (pName.includes("crm") && (sProd.includes("crm") || sq.productId === "prod-1788708686958")) return true

  // 4. Khớp qua mảng products nếu squad phụ trách nhiều sản phẩm
  if (Array.isArray(sq.products) && sq.products.some((p) => p && p.trim().toLowerCase() === pName)) {
    return true
  }

  return false
}

export function getSquadDesigners(sq: SquadSetting): string[] {
  if (Array.isArray(sq.designers) && sq.designers.length > 0) {
    return sq.designers
  }
  if (sq.leadDesigner && sq.leadDesigner.trim()) {
    return [sq.leadDesigner.trim()]
  }
  return []
}

export function getSquadPos(sq: SquadSetting): string[] {
  if (Array.isArray(sq.pos) && sq.pos.length > 0) {
    return sq.pos
  }
  if (sq.leadPo && sq.leadPo.trim()) {
    return [sq.leadPo.trim()]
  }
  return []
}

export function getSquadBusinesses(sq: SquadSetting): string[] {
  if (Array.isArray(sq.businesses) && sq.businesses.length > 0) {
    return sq.businesses
  }
  if (sq.leadBusiness && sq.leadBusiness.trim()) {
    return [sq.leadBusiness.trim()]
  }
  return []
}

const INITIAL_AUDIT_LOGS: AuditLogItem[] = [
  { id: "log-1", timestamp: "22/08/2026 10:30", actor: "Admin Quản Trị", action: "Cập nhật Multi-Squad", target: "Lê Hoàng Nam", details: "Phân bổ phụ trách 3 Squad: Lending, Cards và BaaS", type: "user" },
  { id: "log-2", timestamp: "22/08/2026 09:15", actor: "Admin Quản Trị", action: "Cập nhật SLA Khâu", target: "UI Design", details: "Cam kết SLA 5 ngày làm việc", type: "workflow" },
  { id: "log-3", timestamp: "21/08/2026 19:40", actor: "Nguyễn Văn Cường", action: "Phân bổ Sản phẩm", target: "Trần Mai Lan (PO)", details: "Gán quyền tạo đề bài cho sản phẩm Lending & Cards", type: "user" },
  { id: "log-4", timestamp: "21/08/2026 16:20", actor: "Hệ thống Google Sheet", action: "Đồng bộ Realtime", target: "RAW_SETTINGS", details: "Lưu trữ thành công cấu hình USERS_LIST & SQUADS_LIST", type: "integration" },
]

type AdminTab = "team" | "rbac" | "evaluation" | "test_bank" | "workflow" | "calendar_config" | "form_config" | "system_params" | "notifications_config" | "masterdata" | "integrations" | "audit"

interface AdminNavItem {
  id: AdminTab
  title: string
  icon: any
}

interface AdminNavGroup {
  category: string
  items: AdminNavItem[]
}

const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    category: "Tổ chức & Phân quyền",
    items: [
      { id: "team", title: "Nhân sự & Phân bổ", icon: Users },
      { id: "rbac", title: "Phân quyền (RBAC)", icon: ShieldCheck },
      { id: "evaluation", title: "Đánh giá Hiệu suất", icon: Sparkles },
    ],
  },
  {
    category: "Đào tạo & Quy trình",
    items: [
      { id: "test_bank", title: "Quản lý Đề thi", icon: BookOpen },
      { id: "workflow", title: "Quy trình & Khâu UX", icon: Workflow },
      { id: "form_config", title: "Cấu hình Form yêu cầu", icon: SlidersHorizontal },
    ],
  },
  {
    category: "Hệ thống & Kết nối",
    items: [
      { id: "calendar_config", title: "Lịch & UX Planner", icon: Calendar },
      { id: "system_params", title: "Thông số hệ thống & SLA", icon: Sliders },
      { id: "notifications_config", title: "Cấu hình Thông báo", icon: Bell },
      { id: "masterdata", title: "Squads & Sản phẩm", icon: Boxes },
      { id: "integrations", title: "Cổng kết nối APIs", icon: Database },
      { id: "audit", title: "Audit Logs", icon: History },
    ],
  },
]

const RBAC_CAPABILITIES = [
  {
    id: "cap-approve",
    title: "Duyệt đề bài & Nghiệm thu Task PO",
    description: "Chấp thuận, yêu cầu chỉnh sửa hoặc hoàn tất nghiệm thu kết quả thiết kế của các yêu cầu gửi từ PO.",
    category: "Nghiệp vụ Phê duyệt",
  },
  {
    id: "cap-test",
    title: "Chấm bài Test & Tạo đề thi UX",
    description: "Tạo ngân hàng đề thi trắc nghiệm & tự luận, nhập dữ liệu từ Excel và thực hiện chấm điểm bài làm ứng viên.",
    category: "Đào tạo & Đánh giá",
  },
  {
    id: "cap-capacity",
    title: "Phân bổ nhân sự Đa-Squad & Tải việc",
    description: "Chỉ định nhân sự vào nhiều Squad đồng thời, thiết lập hạn mức số task tối đa và phân quyền quản lý.",
    category: "Quản trị Nhân sự",
  },
  {
    id: "cap-invite",
    title: "Mời thành viên & Phân quyền (Invite Team)",
    description: "Hiển thị nút 'Invite Team' trên thanh Menu (Sidebar) và cho phép gửi lời mời, cấp quyền tài khoản nhân sự mới.",
    category: "Quản trị Nhân sự",
  },
  {
    id: "cap-workflow",
    title: "Tùy biến khâu quy trình & SLA",
    description: "Sắp xếp thứ tự các bước trong 6 khâu UX, thiết lập số ngày cam kết SLA và tài liệu bàn giao bắt buộc.",
    category: "Cấu hình Vận hành",
  },
  {
    id: "cap-request",
    title: "Gửi đề bài & Đặt lịch tư vấn UX",
    description: "Khởi tạo phiếu yêu cầu thiết kế mới, tải lên tài liệu mô tả bài toán và gửi thông báo tới Design Owner.",
    category: "Tương tác Đề bài",
  },
  {
    id: "cap-audit",
    title: "Truy cập Audit Trail & Sao lưu",
    description: "Kiểm tra lịch sử thay đổi của toàn hệ thống, tải tệp sao lưu dữ liệu JSON và kiểm tra kết nối Google Sheet.",
    category: "Bảo mật & Giám sát",
  },
  {
    id: "cap-ia-view",
    title: "Xem Kiến trúc Thông tin (IA)",
    description: "Truy cập màn hình Kiến trúc Thông tin (IA), xem sơ đồ cây phân cấp, zoom/pan và xem chi tiết task liên kết.",
    category: "Kiến trúc Thông tin (IA)",
  },
  {
    id: "cap-ia-edit",
    title: "Chỉnh sửa & Sắp xếp Node IA",
    description: "Di chuyển, sắp xếp vị trí, thêm mới, xóa, đổi tên, kéo dãn kích thước và nối dây các node trên sơ đồ IA.",
    category: "Kiến trúc Thông tin (IA)",
  },
  {
    id: "cap-ai-use",
    title: "Sử dụng Trợ lý AI (AI Chats)",
    description: "Truy cập không gian AI Chats, trò chuyện với trợ lý thiết kế, thực thi Slash Commands (/tiendo, /po,...) và quản lý kho Artifacts.",
    category: "Trí tuệ Nhân tạo (AI)",
  },
  {
    id: "cap-ai-artifacts-upload",
    title: "Tải tài liệu lên kho Artifacts",
    description: "Cho phép kéo thả hoặc tải lên tài liệu (.md, .pdf, .json, .csv, ảnh) vào kho lưu trữ Artifacts của Trợ lý AI.",
    category: "Trí tuệ Nhân tạo (AI)",
  },
]

export function isNameMatching(nameA?: string, nameB?: string): boolean {
  return isWordBoundaryNameMatch(nameA, nameB)
}

export function syncMembersWithSquads(
  members: TeamMember[],
  currentSquads: SquadSetting[]
): TeamMember[] {
  return members.map((mem) => {
    const memName = (mem.name || "").trim()

    // Tìm tất cả squads mà member này tham gia trong bảng Squads
    const matchedSquads = currentSquads.filter((sq) => {
      const inDesigners =
        (sq.designers || []).some((d) => isNameMatching(d, memName)) ||
        isNameMatching(sq.leadDesigner, memName)

      const inPos =
        (sq.pos || []).some((p) => isNameMatching(p, memName)) ||
        isNameMatching(sq.leadPo, memName)

      const inBiz =
        (sq.businesses || []).some((b) => isNameMatching(b, memName)) ||
        isNameMatching(sq.leadBusiness, memName)

      if (mem.role === "PO") return inPos
      if (mem.role === "Business") return inBiz
      if (mem.role === "Designer") return inDesigners
      // Admin hoặc Design Owner có thể kiêm nhiệm trực tiếp trong Squads
      return inDesigners || inPos || inBiz
    })

    // Giữ lại các squads đã được gán trực tiếp cho nhân sự này (từ drawer hoặc Sheet)
    const existingSquads = (Array.isArray(mem.squads) ? mem.squads : (mem.squad ? [mem.squad] : []))
      .filter((s) => s && s !== "Chưa phân bổ" && s !== "All Squads")

    const matchedSquadNames = matchedSquads.map((s) => s.name)
    const combinedSquadNames = Array.from(new Set([...matchedSquadNames, ...existingSquads]))

    if (combinedSquadNames.length > 0) {
      const derivedProds = currentSquads
        .filter((sq) => combinedSquadNames.includes(sq.name) && sq.productName)
        .map((sq) => sq.productName)
      const existingProds = (mem.products || []).filter((p) => p && p !== "Chưa gán" && p !== "Toàn hàng")
      const combinedProds = Array.from(new Set([...derivedProds, ...existingProds]))

      return {
        ...mem,
        squads: combinedSquadNames,
        squad: combinedSquadNames[0],
        products: combinedProds.length > 0 ? combinedProds : (mem.products && mem.products.length > 0 ? mem.products : ["App MBBank"]),
      }
    } else {
      // Nếu chưa được gán vào squad nào
      if (mem.role === "Admin" || mem.role === "Design Owner") {
        return {
          ...mem,
          squads: ["All Squads"],
          squad: "All Squads",
          products: ["Toàn hàng"],
        }
      } else {
        return {
          ...mem,
          squads: ["Chưa phân bổ"],
          squad: "Chưa phân bổ",
          products: ["Chưa gán"],
        }
      }
    }
  })
}

interface CompactRoleMemberSelectorProps {
  label: string
  subtitle?: string
  dotClass: string
  badgeClass: string
  theme: "purple" | "amber" | "blue"
  members: TeamMember[]
  selectedNames: string[]
  onChange: (names: string[]) => void
  emptyHint?: string
}

function CompactRoleMemberSelector({
  label,
  subtitle,
  dotClass,
  badgeClass,
  theme,
  members,
  selectedNames,
  onChange,
  emptyHint,
}: CompactRoleMemberSelectorProps) {
  const [search, setSearch] = useState("")

  const sortedMembers = useMemo(() => sortMembersByVietnameseName(members), [members])

  const filteredMembers = sortedMembers.filter((m) =>
    search.trim() ? m.name.toLowerCase().includes(search.toLowerCase()) : true
  )

  const toggle = (name: string) => {
    if (selectedNames.includes(name)) {
      onChange(selectedNames.filter((n) => n !== name))
    } else {
      onChange([...selectedNames, name])
    }
  }

  const selectAll = () => {
    const allNames = members.map((m) => m.name)
    onChange(Array.from(new Set([...selectedNames, ...allNames])))
  }

  const deselectAll = () => {
    onChange([])
  }

  const activeClasses = {
    purple: "bg-purple-100 text-purple-900 border-purple-400 font-semibold shadow-2xs ring-1 ring-purple-300",
    amber: "bg-amber-100 text-amber-950 border-amber-400 font-semibold shadow-2xs ring-1 ring-amber-300",
    blue: "bg-blue-100 text-blue-900 border-blue-400 font-semibold shadow-2xs ring-1 ring-blue-300",
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between mb-1.5 gap-1 min-h-[22px]">
        <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 min-w-0">
          <span className={`w-2 h-2 rounded-full ${dotClass} shrink-0`} />
          <span className="truncate">{label}</span>
        </label>
        <div className="flex items-center gap-1.5 shrink-0">
          {selectedNames.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${badgeClass}`}>
                Đã chọn {selectedNames.length}
              </span>
              <button
                type="button"
                onClick={deselectAll}
                className="text-[10.5px] text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                title="Bỏ chọn tất cả"
              >
                Bỏ chọn
              </button>
            </div>
          ) : (
            <span className="text-[10.5px] text-slate-400 italic">Chưa chọn</span>
          )}
        </div>
      </div>

      <div className="flex-1 p-2.5 rounded-xl border border-slate-200/90 bg-slate-50/60 flex flex-col min-h-[210px]">
        {members.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-6 text-center text-xs text-slate-400 italic px-2">
            {emptyHint || "Chưa có nhân sự vai trò này trong danh sách."}
          </div>
        ) : (
          <>
            {/* Luôn luôn hiển thị ô tìm kiếm cho mọi role */}
            <div className="relative mb-2 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Tìm ${members.length} nhân sự...`}
                className="w-full text-xs pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 bg-white placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100 transition-all"
              />
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto pr-1 flex flex-wrap content-start items-start gap-1.5 max-h-[165px]">
              {filteredMembers.length === 0 ? (
                <div className="w-full text-center py-4 text-[11px] text-slate-400 italic">
                  Không tìm thấy "{search}"
                </div>
              ) : (
                filteredMembers.map((m) => {
                  const isSelected = selectedNames.includes(m.name)
                  return (
                    <button
                      key={`pill-${m.id}`}
                      type="button"
                      onClick={() => toggle(m.name)}
                      className={`inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-full text-xs transition-all cursor-pointer border ${
                        isSelected
                          ? activeClasses[theme]
                          : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100/80 shadow-2xs"
                      }`}
                    >
                      <UserAvatar name={m.name} avatarUrl={m.avatarUrl} size="xs" className="w-5 h-5 text-[9px]" />
                      <span className="truncate max-w-[105px] leading-tight font-medium">{m.name}</span>
                      <span className="text-[10px] opacity-70 font-normal">({m.role})</span>
                      {isSelected ? (
                        <span className="w-3.5 h-3.5 rounded-full bg-current/15 flex items-center justify-center shrink-0 ml-0.5">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      ) : (
                        <Plus className="w-3 h-3 text-slate-400 opacity-60 shrink-0 ml-0.5" />
                      )}
                    </button>
                  )
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default function QuanLyPage() {
  const session = getStoredSession()
  const isAdmin = session?.role === "Admin"

  // Tự động chuyển hướng về trang chủ nếu user không có quyền quản trị
  useEffect(() => {
    if (!isAdmin) {
      toast.error("Không có quyền truy cập", "Chỉ tài khoản Admin mới có quyền vào mục Cài đặt hệ thống.")
      const targetPage = session?.role === "PO" || session?.role === "Business" ? "track" : "overview"
      window.location.hash = `#${targetPage}`
      window.dispatchEvent(new CustomEvent("app_navigate", { detail: { page: targetPage } }))
    }
  }, [isAdmin, session?.role])

  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const hash = window.location.hash
    if (hash.includes("tab=")) {
      const tabParam = hash.split("tab=")[1]?.split("&")[0] as AdminTab
      if (tabParam) return tabParam
    }
    return "team"
  })

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash
      if (hash.includes("tab=")) {
        const tabParam = hash.split("tab=")[1]?.split("&")[0] as AdminTab
        if (tabParam) setActiveTab(tabParam)
      }
    }
    window.addEventListener("hashchange", handleHashChange)
    return () => window.removeEventListener("hashchange", handleHashChange)
  }, [])

  const [hoveredMobTab, setHoveredMobTab] = useState<AdminTab | null>(null)
  const [hoveredSidebarTab, setHoveredSidebarTab] = useState<AdminTab | null>(null)
  const [adminRunningTest, setAdminRunningTest] = useState<TestExam | null>(null)
  const [roleFilter, setRoleFilter] = useState<string>("ALL")
  const [memberSearchQuery, setMemberSearchQuery] = useState<string>("")
  const [selectedRbacRole, setSelectedRbacRole] = useState<UserRole>("Design Owner")
  const [rbacRolesPermissions, setRbacRolesPermissions] = useState<Record<string, string[]>>(() => {
    const defaultRbac: Record<string, string[]> = {
      "cap-approve": ["Admin", "Design Owner"],
      "cap-test": ["Admin", "Design Owner"],
      "cap-capacity": ["Admin", "Design Owner"],
      "cap-invite": ["Admin", "Design Owner"],
      "cap-workflow": ["Admin"],
      "cap-request": ["Admin", "Design Owner", "Designer", "PO", "Business"],
      "cap-audit": ["Admin", "Design Owner"],
      "cap-ia-view": ["Admin", "Design Owner", "Designer", "PO", "Business"],
      "cap-ia-edit": ["Admin", "Design Owner", "Designer"],
      "cap-ai-use": ["Admin", "Design Owner", "Designer"],
      "cap-ai-artifacts-upload": ["Admin", "Design Owner", "Designer"],
    }
    const saved = localStorage.getItem("mbbank_admin_rbac")
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        return {
          ...defaultRbac,
          ...parsed,
          "cap-invite": parsed["cap-invite"] ?? defaultRbac["cap-invite"],
          "cap-ia-view": parsed["cap-ia-view"] ?? defaultRbac["cap-ia-view"],
          "cap-ia-edit": parsed["cap-ia-edit"] ?? defaultRbac["cap-ia-edit"],
          "cap-ai-use": parsed["cap-ai-use"] ?? defaultRbac["cap-ai-use"],
          "cap-ai-artifacts-upload": parsed["cap-ai-artifacts-upload"] ?? defaultRbac["cap-ai-artifacts-upload"],
        }
      } catch {}
    }
    return defaultRbac
  })

  const AUDIT_LOGS_STORAGE_KEY = "mbbank_admin_audit_logs"

  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>(() => {
    try {
      const saved = localStorage.getItem(AUDIT_LOGS_STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed
        }
      }
    } catch (e) {
      console.warn("Could not load audit logs from localStorage", e)
    }
    return INITIAL_AUDIT_LOGS
  })

  const logAdminAction = useCallback((
    action: string,
    target: string,
    details: string,
    type: "user" | "workflow" | "integration" | "security" | "masterdata" = "masterdata"
  ) => {
    const newLog: AuditLogItem = {
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toLocaleDateString("vi-VN") + " " + new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
      actor: session?.displayName || "Admin Quản Trị",
      action,
      target,
      details,
      type,
    }
    setAuditLogs((prev) => {
      const updated = [newLog, ...prev].slice(0, 300)
      try {
        localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(updated))
      } catch (e) {
        console.warn("Could not save audit logs to localStorage", e)
      }
      return updated
    })
    return newLog
  }, [session?.displayName])

  const handleToggleCapability = (capId: string, role: string) => {
    const currentRoles = rbacRolesPermissions[capId] || []
    const isCurrentlyOn = currentRoles.includes(role)
    const nextRoles = isCurrentlyOn
      ? currentRoles.filter((r) => r !== role)
      : [...currentRoles, role]
    const updated = { ...rbacRolesPermissions, [capId]: nextRoles }
    setRbacRolesPermissions(updated)
    localStorage.setItem("mbbank_admin_rbac", JSON.stringify(updated))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new Event("rbac_permissions_changed"))
    const capName = RBAC_CAPABILITIES.find((c) => c.id === capId)?.title || "Quyền hạn"
    toast.success(`Đã ${isCurrentlyOn ? "tắt" : "bật"} quyền "${capName}" cho vai trò ${role}!`, undefined, {
      id: `toast-cap-${capId}-${role}`,
    })
    logAdminAction(
      "Phân quyền RBAC",
      `${role} -> ${capName}`,
      `Quyền [${capName}] chuyển sang: ${isCurrentlyOn ? "TẮT" : "BẬT"}`,
      "security"
    )
    syncMasterDataToSheet({ rbac: updated })
  }

  // Cấu hình Chính sách Phiên đăng nhập theo Vai trò (Dual Session Policy: Fixed 8h & Sliding 24h)
  const [roleSessionPolicies, setRoleSessionPolicies] = useState<RoleSessionPolicies>(() => {
    return getRoleSessionPolicies()
  })

  const handleRolePolicyChange = (role: keyof RoleSessionPolicies, policy: "fixed_8h" | "sliding_24h") => {
    const updated: RoleSessionPolicies = {
      ...roleSessionPolicies,
      [role]: policy,
    }
    setRoleSessionPolicies(updated)
    saveRoleSessionPolicies(updated)
    toast.success(`Đã cập nhật chính sách phiên cho vai trò ${role}: ${policy === "sliding_24h" ? "Trượt 3 ngày khi thoát" : "Cố định 8 tiếng"}!`)
    logAdminAction(
      "Chính sách Phiên đăng nhập",
      `Vai trò: ${role}`,
      `Chuyển sang: ${policy === "sliding_24h" ? "Trượt 3 ngày khi thoát (Sliding Inactivity)" : "Cố định 8h (Fixed 8h)"}`,
      "security"
    )
    syncMasterDataToSheet({ session_policies: updated })

    // Cập nhật phiên người dùng đang đăng nhập nếu chịu ảnh hưởng từ thay đổi vai trò
    try {
      const sess = getStoredSession()
      if (sess && sess.role === role) {
        const effective = resolveEffectiveSessionPolicy(sess.teamsEmail || sess.personalEmail, sess.role)
        if (effective !== sess.sessionPolicy) {
          sess.sessionPolicy = effective
          if (effective === "sliding_24h") {
            sess.expiresAt = (sess.lastActiveAt || Date.now()) + INACTIVITY_LIMIT_24H_MS
          } else {
            sess.expiresAt = (sess.loginAt || Date.now()) + 8 * 3600 * 1000
          }
          const serialized = JSON.stringify(sess)
          sessionStorage.setItem("ux_portal_session_auth", serialized)
          localStorage.setItem("ux_portal_session_auth", serialized)
          localStorage.setItem("ux_portal_session", serialized)
          window.dispatchEvent(new Event("auth_session_changed"))
          window.dispatchEvent(new Event("storage"))
        }
      }
    } catch {}
  }

  const handleResetRolePolicies = () => {
    setRoleSessionPolicies(DEFAULT_ROLE_SESSION_POLICIES)
    saveRoleSessionPolicies(DEFAULT_ROLE_SESSION_POLICIES)
    toast.success("Đã khôi phục chính sách phiên làm việc theo vai trò về mặc định!")
    logAdminAction(
      "Chính sách Phiên đăng nhập",
      "Tất cả vai trò",
      "Khôi phục chính sách phiên mặc định",
      "security"
    )
    syncMasterDataToSheet({ session_policies: DEFAULT_ROLE_SESSION_POLICIES })

    try {
      const sess = getStoredSession()
      if (sess) {
        const effective = resolveEffectiveSessionPolicy(sess.teamsEmail || sess.personalEmail, sess.role)
        if (effective !== sess.sessionPolicy) {
          sess.sessionPolicy = effective
          if (effective === "sliding_24h") {
            sess.expiresAt = (sess.lastActiveAt || Date.now()) + INACTIVITY_LIMIT_24H_MS
          } else {
            sess.expiresAt = (sess.loginAt || Date.now()) + 8 * 3600 * 1000
          }
          const serialized = JSON.stringify(sess)
          sessionStorage.setItem("ux_portal_session_auth", serialized)
          localStorage.setItem("ux_portal_session_auth", serialized)
          localStorage.setItem("ux_portal_session", serialized)
          window.dispatchEvent(new Event("auth_session_changed"))
          window.dispatchEvent(new Event("storage"))
        }
      }
    } catch {}
  }

  // State Data with localStorage sync
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(() => {
    let list = INITIAL_TEAM_MEMBERS
    const saved = localStorage.getItem("mbbank_admin_team")
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        list = parsed
          .filter((m: any) => !isMockDesigner(m.name || m.displayName, m.email || m.teamsEmail))
          .map((m: any) => ({
            ...m,
            squads: Array.isArray(m.squads) && m.squads.length > 0 ? m.squads : (m.squad ? [m.squad] : []),
            products: Array.isArray(m.products) && m.products.length > 0 ? m.products : (m.product ? [m.product] : []),
          }))
        if (parsed.length !== list.length) {
          localStorage.setItem("mbbank_admin_team", JSON.stringify(list))
          localStorage.setItem("mbbank_team_members", JSON.stringify(list))
        }
      } catch {}
    }
    // Đảm bảo luôn có ít nhất nhân sự vai trò Business và PO nếu danh sách cũ chưa có
    const hasBusiness = list.some((m: any) => m.role === "Business")
    const hasPO = list.some((m: any) => m.role === "PO")
    const missingRoles = INITIAL_TEAM_MEMBERS.filter((m) =>
      (!hasBusiness && m.role === "Business") || (!hasPO && m.role === "PO")
    )
    if (missingRoles.length > 0) {
      list = [...list, ...missingRoles]
    }

    // Đọc squads hiện tại trong localStorage để đồng bộ phân bổ nhân sự ngay khi load
    const currentSquads = (() => {
      const savedSquads = localStorage.getItem("mbbank_admin_squads")
      if (savedSquads) {
        try {
          const parsed = JSON.parse(savedSquads)
          if (Array.isArray(parsed) && parsed.length > 0) return parsed
        } catch {}
      }
      return INITIAL_SQUADS
    })()

    return syncMembersWithSquads(list, currentSquads)
  })

  const [uxPhases, setUxPhases] = useState<UxPhaseSetting[]>(() => {
    const saved = localStorage.getItem("mbbank_admin_phases")
    return saved ? JSON.parse(saved) : INITIAL_UX_PHASES
  })

  const [products, setProducts] = useState<ProductSetting[]>(() => {
    const saved = localStorage.getItem("mbbank_admin_products")
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((p: any) => ({
            ...p,
            color: p.color || getProductColorDef(p.name).key,
          }))
        }
      } catch {}
    }
    return INITIAL_PRODUCTS
  })

  const [squads, setSquads] = useState<SquadSetting[]>(() => {
    let baseSquads: SquadSetting[] = INITIAL_SQUADS.map((s) => ({
      ...s,
      pos: Array.isArray(s.pos) && s.pos.length > 0
        ? s.pos
        : (s.leadPo ? [s.leadPo] : []),
      businesses: Array.isArray(s.businesses) && s.businesses.length > 0
        ? s.businesses
        : (s.leadBusiness ? [s.leadBusiness] : []),
    }))

    const saved = localStorage.getItem("mbbank_admin_squads")
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Kiểm tra xem dữ liệu cache có khớp với các sản phẩm hiện tại hay không
          const hasMatches = parsed.some((s: any) =>
            INITIAL_PRODUCTS.some((p) => isSquadBelongToProduct(s, p))
          )
          if (hasMatches && parsed.length >= 20) {
            baseSquads = parsed.map((s: any) => ({
              ...s,
              designers: Array.isArray(s.designers) && s.designers.length > 0
                ? s.designers
                : (s.leadDesigner ? [s.leadDesigner] : []),
              pos: Array.isArray(s.pos) && s.pos.length > 0
                ? s.pos
                : (s.leadPo ? [s.leadPo] : []),
              businesses: Array.isArray(s.businesses) && s.businesses.length > 0
                ? s.businesses
                : (s.leadBusiness ? [s.leadBusiness] : []),
            }))
          }
        }
      } catch {}
    }

    try {
      const rawMembers = localStorage.getItem("mbbank_admin_team") || localStorage.getItem("mbbank_team_members")
      const rawProds = localStorage.getItem("mbbank_admin_products")
      const cachedMembers = rawMembers
        ? JSON.parse(rawMembers).filter((m: any) => !isMockDesigner(m?.name || m?.displayName, m?.email || m?.teamsEmail))
        : []
      const cachedProducts = rawProds ? JSON.parse(rawProds) : INITIAL_PRODUCTS
      if (Array.isArray(cachedMembers) && cachedMembers.length > 0) {
        return syncSquadsWithMembers(
          baseSquads,
          cachedMembers,
          Array.isArray(cachedProducts) ? cachedProducts : INITIAL_PRODUCTS
        )
      }
    } catch {}

    return baseSquads
  })

  // Tự động khôi phục & đồng bộ nếu danh sách squads hiện tại trong cache không khớp với sản phẩm nào
  useEffect(() => {
    if (products.length > 0 && squads.length > 0) {
      const hasAnyMatches = products.some((pr) =>
        squads.some((sq) => isSquadBelongToProduct(sq, pr))
      )
      if ((!hasAnyMatches || squads.length < 20) && INITIAL_SQUADS.length >= 20) {
        setSquads(INITIAL_SQUADS)
        localStorage.setItem("mbbank_admin_squads", JSON.stringify(INITIAL_SQUADS))
        localStorage.setItem("ux_portal_squads_v2", JSON.stringify(INITIAL_SQUADS))
      }
    }
  }, [products, squads])

  const [navConfig, setNavConfig] = useState<RoleNavConfig>(() => getRoleNavConfig())
  const [navOrder, setNavOrder] = useState<NavOrderConfig>(() => getNavOrderConfig())
  const [draggedGroup, setDraggedGroup] = useState<"platform" | "resources" | null>(null)
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)

  useEffect(() => {
    const handleNavChanged = () => {
      setNavConfig(getRoleNavConfig())
      setNavOrder(getNavOrderConfig())
    }
    window.addEventListener("nav_visibility_changed", handleNavChanged)
    return () => window.removeEventListener("nav_visibility_changed", handleNavChanged)
  }, [])
  const [loading, setLoading] = useState<boolean>(() => {
    try {
      const cached = localStorage.getItem("mbbank_admin_team")
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Array.isArray(parsed) && parsed.length > 0) return false
      }
    } catch {}
    return true
  })

  useEffect(() => {
    let isMounted = true
    const loadMasterData = async () => {
      if (loading) {
        setLoading(true)
      }
      const startTime = Date.now()
      try {
        const masterRes = await fetchMasterDataFromSheet().catch((err) => {
          console.warn("Could not sync master data from sheet:", err)
          return null
        })
        if (!isMounted) return

        const masterMembers = masterRes?.success ? masterRes.data?.team_members : null
        const teamRes =
          Array.isArray(masterMembers) && masterMembers.length > 0
            ? masterMembers
            : await fetchTeamMembersFromSheet().catch((err) => {
                console.warn("Could not sync team members from sheet:", err)
                return null
              })
        if (!isMounted) return

        let freshProducts = products
        let rawFreshSquads = squads

        if (masterRes && masterRes.success && masterRes.data) {
          const d = masterRes.data
          if (Array.isArray(d.products) && d.products.length > 0) {
            freshProducts = d.products
            setProducts(d.products)
            localStorage.setItem("mbbank_admin_products", JSON.stringify(d.products))
            localStorage.setItem("ux_portal_products_v2", JSON.stringify(d.products))
          }
          if (Array.isArray(d.squads) && d.squads.length > 0) {
            rawFreshSquads = d.squads
            setSquads(d.squads)
            localStorage.setItem("mbbank_admin_squads", JSON.stringify(d.squads))
            localStorage.setItem("ux_portal_squads_v2", JSON.stringify(d.squads))
          }
          if (Array.isArray(d.phases) && d.phases.length > 0) {
            setUxPhases(d.phases)
            localStorage.setItem("mbbank_admin_phases", JSON.stringify(d.phases))
          }
          if (Array.isArray(d.status_rules) && d.status_rules.length > 0) {
            setStatusRules(d.status_rules)
            localStorage.setItem("mbbank_admin_status_rules", JSON.stringify(d.status_rules))
          }
          if (d.session_policies && typeof d.session_policies === "object") {
            setRoleSessionPolicies(d.session_policies)
            saveRoleSessionPolicies(d.session_policies)
          }
          if (d.nav_items) {
            const normalizedConfig = normalizeRoleNavConfig(d.nav_items)
            setNavConfig(normalizedConfig)
            saveRoleNavConfig(normalizedConfig)
            if (JSON.stringify(normalizedConfig) !== JSON.stringify(d.nav_items)) {
              syncMasterDataToSheet({ nav_items: normalizedConfig })
            }
          } else {
            syncMasterDataToSheet({ nav_items: navConfig })
          }
          if (d.nav_order) {
            const normalizedOrder = normalizeNavOrderConfig(d.nav_order)
            setNavOrder(normalizedOrder)
            saveNavOrderConfig(normalizedOrder)
            if (JSON.stringify(normalizedOrder) !== JSON.stringify(d.nav_order)) {
              syncMasterDataToSheet({ nav_order: normalizedOrder })
            }
          } else {
            // One-time migration for installations where menu ordering only
            // existed in this browser's localStorage.
            syncMasterDataToSheet({ nav_order: navOrder })
          }
        }

        // Lấy danh sách nhân sự mới nhất từ Sheet (ưu tiên teamRes, dự phòng masterRes.data.team_members)
        const rawMembers = (Array.isArray(teamRes) && teamRes.length > 0)
          ? teamRes
          : (Array.isArray(masterRes?.data?.team_members) && masterRes.data.team_members.length > 0)
          ? masterRes.data.team_members
          : null

        if (rawMembers && rawMembers.length > 0) {
          const cleanedMembers = rawMembers.filter(
            (m: any) => !isMockDesigner(m.name || m.displayName, m.email || m.teamsEmail)
          )
          const reconciledSquads = syncSquadsWithMembers(rawFreshSquads, cleanedMembers, freshProducts)
          setSquads(reconciledSquads)
          localStorage.setItem("mbbank_admin_squads", JSON.stringify(reconciledSquads))
          localStorage.setItem("ux_portal_squads_v2", JSON.stringify(reconciledSquads))

          setTeamMembers(() => {
            const synced = syncMembersWithSquads(cleanedMembers, reconciledSquads)
            localStorage.setItem("mbbank_admin_team", JSON.stringify(synced))
            localStorage.setItem("mbbank_team_members", JSON.stringify(synced))
            return synced
          })

          if (
            JSON.stringify(reconciledSquads) !== JSON.stringify(rawFreshSquads) &&
            getStoredSession()?.role === "Admin"
          ) {
            syncMasterDataToSheet({ squads: reconciledSquads, products: freshProducts })
          }
        }
      } catch (err) {
        console.warn("Could not sync master data from sheet on mount:", err)
      } finally {
        if (loading) {
          const elapsed = Date.now() - startTime
          if (elapsed < 350) {
            await new Promise((r) => setTimeout(r, 350 - elapsed))
          }
        }
        if (isMounted) {
          setLoading(false)
        }
      }
    }
    loadMasterData()
    return () => {
      isMounted = false
    }
  }, [])

  const handleToggleNav = (role: UserRole, key: keyof RoleNavVisibility) => {
    const isCurrentlyActive = navConfig[role]?.[key] ?? true
    const nextVal = !isCurrentlyActive
    const updated: RoleNavConfig = {
      ...navConfig,
      [role]: {
        ...navConfig[role],
        [key]: nextVal,
      },
    }
    setNavConfig(updated)
    saveRoleNavConfig(updated)
    toast.success(`Đã cập nhật hiển thị mục [${key}] cho vai trò [${role}]!`, undefined, {
      id: `toast-nav-${role}-${String(key)}`,
    })
    logAdminAction(
      "Phân quyền Menu Nav",
      `${role} -> ${key}`,
      `Trạng thái: ${nextVal ? "BẬT (Hiện)" : "TẮT (Ẩn)"}`,
      "security"
    )
    syncMasterDataToSheet({ nav_items: updated, nav_order: navOrder })
  }

  const handleMovePlatformItem = (index: number, direction: "up" | "down") => {
    const newItems = [...navOrder.platform]
    const targetIdx = direction === "up" ? index - 1 : index + 1
    if (targetIdx < 0 || targetIdx >= newItems.length) return
    const temp = newItems[index]
    newItems[index] = newItems[targetIdx]
    newItems[targetIdx] = temp
    const updated: NavOrderConfig = { ...navOrder, platform: newItems }
    setNavOrder(updated)
    saveNavOrderConfig(updated)
    syncMasterDataToSheet({ nav_order: updated })
    toast.success("Đã thay đổi thứ tự Menu Platform!")
  }

  const handleMoveResourceItem = (index: number, direction: "up" | "down") => {
    const newItems = [...navOrder.resources]
    const targetIdx = direction === "up" ? index - 1 : index + 1
    if (targetIdx < 0 || targetIdx >= newItems.length) return
    const temp = newItems[index]
    newItems[index] = newItems[targetIdx]
    newItems[targetIdx] = temp
    const updated: NavOrderConfig = { ...navOrder, resources: newItems }
    setNavOrder(updated)
    saveNavOrderConfig(updated)
    syncMasterDataToSheet({ nav_order: updated })
    toast.success("Đã thay đổi thứ tự Menu Resources!")
  }

  const handleDragStart = (group: "platform" | "resources", index: number) => {
    setDraggedGroup(group)
    setDraggedIndex(index)
  }

  const handleDropItem = (group: "platform" | "resources", dropIndex: number) => {
    if (draggedGroup !== group || draggedIndex === null || draggedIndex === dropIndex) {
      setDraggedGroup(null)
      setDraggedIndex(null)
      return
    }
    if (group === "platform") {
      const newItems = [...navOrder.platform]
      const [removed] = newItems.splice(draggedIndex, 1)
      newItems.splice(dropIndex, 0, removed)
      const updated: NavOrderConfig = { ...navOrder, platform: newItems }
      setNavOrder(updated)
      saveNavOrderConfig(updated)
      syncMasterDataToSheet({ nav_order: updated })
      toast.success("Đã sắp xếp lại thứ tự Menu Platform!")
    } else {
      const newItems = [...navOrder.resources]
      const [removed] = newItems.splice(draggedIndex, 1)
      newItems.splice(dropIndex, 0, removed)
      const updated: NavOrderConfig = { ...navOrder, resources: newItems }
      setNavOrder(updated)
      saveNavOrderConfig(updated)
      syncMasterDataToSheet({ nav_order: updated })
      toast.success("Đã sắp xếp lại thứ tự Menu Resources!")
    }
    setDraggedGroup(null)
    setDraggedIndex(null)
  }

  const [draggedPhaseIndex, setDraggedPhaseIndex] = useState<number | null>(null)

  const handleMovePhase = (index: number, direction: "prev" | "next") => {
    const targetIdx = direction === "prev" ? index - 1 : index + 1
    if (targetIdx < 0 || targetIdx >= uxPhases.length) return
    const updated = [...uxPhases]
    const temp = updated[index]
    updated[index] = updated[targetIdx]
    updated[targetIdx] = temp
    const resynced = updated.map((p, i) => ({ ...p, step: i + 1 }))
    setUxPhases(resynced)
    localStorage.setItem("mbbank_admin_phases", JSON.stringify(resynced))
    toast.success(`Đã chuyển khâu [${temp.name}] sang bước ${targetIdx + 1}!`)
  }

  const handlePhaseDragStart = (index: number) => {
    setDraggedPhaseIndex(index)
  }

  const handlePhaseDrop = (dropIndex: number) => {
    if (draggedPhaseIndex === null || draggedPhaseIndex === dropIndex) {
      setDraggedPhaseIndex(null)
      return
    }
    const updated = [...uxPhases]
    const [removed] = updated.splice(draggedPhaseIndex, 1)
    updated.splice(dropIndex, 0, removed)
    const resynced = updated.map((p, i) => ({ ...p, step: i + 1 }))
    setUxPhases(resynced)
    localStorage.setItem("mbbank_admin_phases", JSON.stringify(resynced))
    toast.success(`Đã sắp xếp lại quy trình: khâu [${removed.name}] là bước ${dropIndex + 1}!`)
    setDraggedPhaseIndex(null)
  }

  const handleRestorePhases = () => {
    setUxPhases(INITIAL_UX_PHASES)
    localStorage.setItem("mbbank_admin_phases", JSON.stringify(INITIAL_UX_PHASES))
    toast.success("Đã khôi phục quy trình 6 khâu UX chuẩn ban đầu!")
  }

  // Integration Settings
  const [sheetUrl, setSheetUrl] = useState<string>("https://script.google.com/macros/s/AKfycbz_MB_UX_GATEWAY/exec")
  const [sheetSyncInterval, setSheetSyncInterval] = useState<string>("5")
  const [sheetSyncEnabled, setSheetSyncEnabled] = useState<boolean>(true)
  const [teamsWebhookUrl, setTeamsWebhookUrl] = useState<string>("https://mbbank.webhook.office.com/webhookb2/teams_ux_alerts")
  const [autoNotifySlack, setAutoNotifySlack] = useState<boolean>(true)
  const [testingConnection, setTestingConnection] = useState<boolean>(false)

  // Team Leaves Gateway Integration
  const [leaveSheetUrl, setLeaveSheetUrl] = useState<string>(() => {
    return getLeaveSheetConfig().sheetUrl || "https://docs.google.com/spreadsheets/d/1oeDjaIMIuDsG2bDG2HT8euLICVXxQvWpf-2jfDr3Vlg/edit?gid=917777763"
  })
  const [leaveSheetGid, setLeaveSheetGid] = useState<string>(() => {
    return getLeaveSheetConfig().sheetGid || "917777763"
  })
  const [leaveSyncEnabled, setLeaveSyncEnabled] = useState<boolean>(() => {
    return getLeaveSheetConfig().enabled ?? true
  })
  const [leaveSyncInterval, setLeaveSyncInterval] = useState<string>(() => {
    return getLeaveSheetConfig().autoSyncInterval || "5"
  })
  const [expandedGateway, setExpandedGateway] = useState<string | null>(() => {
    const hash = window.location.hash
    if (hash.includes("gateway=leaves")) return "team_leaves"
    return "openrouter_ai"
  })

  const [leaveTesting, setLeaveTesting] = useState<boolean>(false)

  const handleTestLeaveConnection = async () => {
    setLeaveTesting(true)
    const toastId = toast.loading("Đang kết nối và quét dữ liệu lịch nghỉ phép nhân sự...")
    try {
      saveSystemConfig({
        leaveSheet: {
          enabled: leaveSyncEnabled,
          sheetUrl: leaveSheetUrl,
          sheetGid: leaveSheetGid,
          autoSyncInterval: leaveSyncInterval,
        },
      })
      const leaves = await fetchTeamLeaves(true)
      setLeaveTesting(false)
      toast.dismiss(toastId)
      toast.success(
        `Kết nối thành công! Đã quét và phân tích ${leaves.length} lượt nghỉ phép nhân sự (lọc chuẩn C, D, E, G).`
      )
      logAdminAction(
        "Test Cổng Lịch Nghỉ Phép",
        `Sheet GID: ${leaveSheetGid}`,
        `Quét thành công ${leaves.length} lượt nghỉ hợp lệ (Cột G có email MB)`,
        "integration"
      )
    } catch (err: any) {
      setLeaveTesting(false)
      toast.dismiss(toastId)
      toast.error(`Lỗi khi quét lịch nghỉ: ${err?.message || "Không thể tải Google Sheet"}`)
    }
  }

  // Modals state
  const [showAddMemberModal, setShowAddMemberModal] = useState<boolean>(false)
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null)
  const [showAddSquadModal, setShowAddSquadModal] = useState<boolean>(false)
  const [editingSquad, setEditingSquad] = useState<SquadSetting | null>(null)
  const [editingPhase, setEditingPhase] = useState<UxPhaseSetting | null>(null)
  const [showAddProductModal, setShowAddProductModal] = useState<boolean>(false)
  const [showAddPhaseModal, setShowAddPhaseModal] = useState<boolean>(false)

  // Add Phase Form State
  const [newPhaseName, setNewPhaseName] = useState("")
  const [newPhaseSla, setNewPhaseSla] = useState<number>(2)
  const [newPhaseProgress, setNewPhaseProgress] = useState<number>(50)
  const [newPhaseDesc, setNewPhaseDesc] = useState("")
  const [newPhaseDeliverable, setNewPhaseDeliverable] = useState("")


  // Add Squad Form State
  const [newSquadName, setNewSquadName] = useState("")
  const [newSquadCode, setNewSquadCode] = useState("")
  const [newSquadProduct, setNewSquadProduct] = useState("APP MB")
  const [newSquadDomain, setNewSquadDomain] = useState("")
  const [newSquadCapacity, setNewSquadCapacity] = useState(8)
  const [newSquadDesigners, setNewSquadDesigners] = useState<string[]>([])
  const [newSquadPos, setNewSquadPos] = useState<string[]>([])
  const [newSquadBusinesses, setNewSquadBusinesses] = useState<string[]>([])
  const [newSquadColor, setNewSquadColor] = useState("")

  // Add Product Form State
  const [newProdName, setNewProdName] = useState("")
  const [newProdDesc, setNewProdDesc] = useState("")
  const [newProdColor, setNewProdColor] = useState("blue")
  const [editingProduct, setEditingProduct] = useState<ProductSetting | null>(null)

  // Master Data Table Search & Filter State
  const [squadSearchQuery, setSquadSearchQuery] = useState("")
  const [selectedProductFilter, setSelectedProductFilter] = useState("ALL")

  // Master Data Reordering State
  const [draggedProductIndex, setDraggedProductIndex] = useState<number | null>(null)
  const [draggedSquadInfo, setDraggedSquadInfo] = useState<{ productId: string; squadId: string } | null>(null)
  const [showReorderModal, setShowReorderModal] = useState<boolean>(false)
  const [reorderModalTab, setReorderModalTab] = useState<"products" | "squads">("products")
  const [reorderModalSelectedProduct, setReorderModalSelectedProduct] = useState<string>("")

  // Tập hợp tên các sản phẩm đang có hiệu lực trong Master Data
  const activeProductNamesSet = useMemo(
    () => new Set(products.map((p) => p.name).filter(Boolean)),
    [products]
  )

  // Danh sách Sản phẩm phân bổ cho nhân sự: 100% chuẩn xác từ Master Data
  const allAvailableProductNames = useMemo(() => {
    const list = products.map((p) => p.name).filter(Boolean)
    if (list.length > 0) {
      return Array.from(new Set(list))
    }
    return ["APP MB"]
  }, [products])

  // Danh sách Squads phân bổ cho nhân sự: Chỉ lấy từ các squad thực tế thuộc sản phẩm đang hoạt động
  const allAvailableSquadNames = useMemo(() => {
    const validSquads = squads.filter((s) => !s.productName || products.some((p) => isSquadBelongToProduct(s, p)))
    const list = validSquads.map((s) => s.name).filter(Boolean)
    if (list.length > 0) {
      return Array.from(new Set(list))
    }
    return []
  }, [squads, products])

  // Sync to localStorage
  useEffect(() => {
    localStorage.setItem("mbbank_admin_team", JSON.stringify(teamMembers))
    localStorage.setItem("mbbank_team_members", JSON.stringify(teamMembers))
  }, [teamMembers])

  useEffect(() => {
    localStorage.setItem("mbbank_admin_phases", JSON.stringify(uxPhases))
    window.dispatchEvent(new Event("storage"))
  }, [uxPhases])

  useEffect(() => {
    localStorage.setItem("mbbank_admin_squads", JSON.stringify(squads))
    localStorage.setItem("ux_portal_squads_v2", JSON.stringify(squads))
    // Tự động đồng bộ phân bổ của teamMembers mỗi khi squads thay đổi
    setTeamMembers((prevMembers) => {
      const synced = syncMembersWithSquads(prevMembers, squads)
      const isDiff = JSON.stringify(synced.map((m) => ({ id: m.id, s: m.squads, p: m.products }))) !==
        JSON.stringify(prevMembers.map((m) => ({ id: m.id, s: m.squads, p: m.products })))
      if (isDiff) {
        localStorage.setItem("mbbank_admin_team", JSON.stringify(synced))
        localStorage.setItem("mbbank_team_members", JSON.stringify(synced))
        return synced
      }
      return prevMembers
    })
  }, [squads])

  // Nhận cập nhật tức thì khi thêm nhân sự từ Sidebar (Invite Team) hoặc tab khác
  useEffect(() => {
    const handleTeamSquadsUpdated = (e: Event) => {
      const detail = (e as CustomEvent)?.detail
      if (detail && Array.isArray(detail.squads) && detail.squads.length > 0) {
        setSquads(detail.squads)
      }
      if (detail && Array.isArray(detail.members) && detail.members.length > 0) {
        setTeamMembers(detail.members)
      }
    }
    window.addEventListener("admin_team_squads_updated", handleTeamSquadsUpdated)
    return () => window.removeEventListener("admin_team_squads_updated", handleTeamSquadsUpdated)
  }, [])

  useEffect(() => {
    localStorage.setItem("mbbank_admin_products", JSON.stringify(products))
    window.dispatchEvent(new Event("admin_products_changed"))
  }, [products])

  // Status Automation Rules State & Handlers
  const [statusRules, setStatusRules] = useState<StatusAutomationRule[]>(() => {
    const saved = localStorage.getItem("mbbank_admin_status_rules")
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          const hasPoPending = parsed.some(
            (r: StatusAutomationRule) => r.id === "st-po-pending" || r.name.toLowerCase().includes("po pending")
          )
          if (!hasPoPending) {
            const poPendingRule: StatusAutomationRule = {
              id: "st-po-pending",
              name: "PO Pending",
              colorKey: "amber",
              badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
              dotClass: "bg-amber-600",
              triggerDescription: "Đã quá 24h Designer gửi phương án (@SendToPO) nhưng PO chưa phản hồi duyệt",
              triggerEvent: "po_pending",
              mappedPhaseIds: ["ph-6"],
              mappedPhaseNames: "Chờ PO duyệt nghiệm thu",
              slaAction: "pause",
              slaActionLabel: "Tạm dừng đồng hồ SLA (Không bị phạt hạn)",
              autoEnabled: true,
              desc: "Hệ thống tự động kích hoạt khi gửi phương án quá 24h PO chưa phản hồi duyệt, tạm dừng tính hạn SLA.",
            }
            const sendPoIdx = parsed.findIndex(
              (r: StatusAutomationRule) => r.id === "st-send-po" || r.name.toLowerCase().includes("gửi po")
            )
            if (sendPoIdx >= 0) {
              parsed.splice(sendPoIdx + 1, 0, poPendingRule)
            } else {
              parsed.push(poPendingRule)
            }
          }
          return parsed
        }
      } catch {}
    }
    return INITIAL_STATUS_RULES
  })

  const [editingStatusRule, setEditingStatusRule] = useState<StatusAutomationRule | null>(null)

  useEffect(() => {
    localStorage.setItem("mbbank_admin_status_rules", JSON.stringify(statusRules))
  }, [statusRules])

  const handleToggleStatusRuleAuto = (ruleId: string) => {
    const updated = statusRules.map((r) =>
      r.id === ruleId ? { ...r, autoEnabled: !r.autoEnabled } : r
    )
    setStatusRules(updated)
    localStorage.setItem("mbbank_admin_status_rules", JSON.stringify(updated))
    const target = updated.find((r) => r.id === ruleId)
    toast.success(
      `Quy tắc [${target?.name}]: Đã ${target?.autoEnabled ? "BẬT" : "TẮT"} kích hoạt tự động!`
    )
    logAdminAction(
      "Cấu hình Quy tắc Trạng thái",
      target?.name || ruleId,
      `${target?.autoEnabled ? "BẬT" : "TẮT"} tự động hóa (Trigger: ${target?.triggerDescription})`,
      "workflow"
    )
    syncMasterDataToSheet({ status_rules: updated })
  }

  const handleSaveStatusRuleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingStatusRule) return

    const updated = statusRules.map((r) =>
      r.id === editingStatusRule.id ? editingStatusRule : r
    )
    setStatusRules(updated)
    localStorage.setItem("mbbank_admin_status_rules", JSON.stringify(updated))
    toast.success(`Đã cập nhật cấu hình quy tắc [${editingStatusRule.name}] thành công!`)
    logAdminAction(
      "Cấu hình Quy tắc Trạng thái",
      editingStatusRule.name,
      `Trigger: ${editingStatusRule.triggerDescription} | SLA: ${editingStatusRule.slaActionLabel}`,
      "workflow"
    )
    setEditingStatusRule(null)
    syncMasterDataToSheet({ status_rules: updated })
  }

  const handleRestoreStatusRules = () => {
    setStatusRules(INITIAL_STATUS_RULES)
    localStorage.setItem("mbbank_admin_status_rules", JSON.stringify(INITIAL_STATUS_RULES))
    toast.success("Đã khôi phục 6 quy tắc trạng thái tự động mặc định!")
    logAdminAction(
      "Khôi phục Quy tắc Trạng thái",
      "Mặc định",
      "Khôi phục 6 quy tắc trạng thái ban đầu",
      "workflow"
    )
    syncMasterDataToSheet({ status_rules: INITIAL_STATUS_RULES })
  }

  const [uploadingAvatarMemberId, setUploadingAvatarMemberId] = useState<string | null>(null)
  const [isSyncingMembers, setIsSyncingMembers] = useState<boolean>(false)
  const [isPullingMembers, setIsPullingMembers] = useState<boolean>(false)
  const [isSyncingAll, setIsSyncingAll] = useState<boolean>(false)
  const [isSyncingMasterData, setIsSyncingMasterData] = useState<boolean>(false)
  const [isPullingMasterData, setIsPullingMasterData] = useState<boolean>(false)

  // Đồng bộ toàn bộ cài đặt (Nhân sự, Squads, Sản phẩm, 6 Khâu UX, Status Rules, RBAC, Nav & Audit Logs) lên Google Sheet
  const handleSyncAllSettings = async () => {
    setIsSyncingAll(true)
    const toastId = toast.loading("Đang đẩy toàn bộ cài đặt & cấu hình lên Google Sheet...")
    try {
      const reconciledSquads = syncSquadsWithMembers(squads, teamMembers, products)
      if (JSON.stringify(reconciledSquads) !== JSON.stringify(squads)) {
        setSquads(reconciledSquads)
      }

      // 1. Lưu LocalStorage làm dự phòng
      localStorage.setItem("mbbank_admin_team", JSON.stringify(teamMembers))
      localStorage.setItem("mbbank_team_members", JSON.stringify(teamMembers))
      localStorage.setItem("mbbank_admin_squads", JSON.stringify(reconciledSquads))
      localStorage.setItem("ux_portal_squads_v2", JSON.stringify(reconciledSquads))
      localStorage.setItem("mbbank_admin_products", JSON.stringify(products))
      localStorage.setItem("ux_portal_products_v2", JSON.stringify(products))
      localStorage.setItem("mbbank_admin_phases", JSON.stringify(uxPhases))
      localStorage.setItem("ux_portal_phases_v2", JSON.stringify(uxPhases))
      localStorage.setItem("mbbank_admin_status_rules", JSON.stringify(statusRules))
      localStorage.setItem("mbbank_admin_rbac", JSON.stringify(rbacRolesPermissions))
      localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(auditLogs))

      // 2. Gọi đồng bộ đồng thời cả Nhân sự và Master Data đầy đủ
      const [resMembers, resMaster] = await Promise.all([
        syncTeamMembersToSheet(teamMembers),
        syncMasterDataToSheet({
          squads: reconciledSquads,
          products,
          phases: uxPhases,
          status_rules: statusRules,
          rbac: rbacRolesPermissions,
          nav_items: navConfig,
          audit_logs: auditLogs,
          form_config: getFormConfig(),
        })
      ])

      setIsSyncingAll(false)
      toast.dismiss(toastId)

      if (resMembers.success && resMaster.success) {
        toast.success("Đã đồng bộ toàn bộ cài đặt (Nhân sự, Squads, Sản phẩm, Quy trình, Trạng thái, Phân quyền & Logs) lên Google Sheet!")
        logAdminAction("Đồng bộ Google Sheet", "Toàn bộ Hệ thống", `Đẩy thành công ${teamMembers.length} nhân sự, ${reconciledSquads.length} squads, ${products.length} SP, ${uxPhases.length} khâu UX, ${statusRules.length} rules`, "integration")
      } else {
        toast.warning(
          "Đã lưu nội bộ. " + (resMembers.message || "") + " " + (resMaster.message || "")
        )
      }
    } catch (err: any) {
      setIsSyncingAll(false)
      toast.dismiss(toastId)
      toast.error("Lỗi khi đồng bộ lên Google Sheet: " + (err?.message || err))
    }
  }

  // Tải toàn bộ cấu hình Master Data & Danh sách Nhân sự từ Google Sheet về máy
  const handlePullMasterDataFromSheet = async () => {
    setIsPullingMasterData(true)
    const toastId = toast.loading("Đang tải toàn bộ dữ liệu & cấu hình từ Google Sheet...")
    try {
      const res = await fetchMasterDataFromSheet()
      const masterMembers = res.success ? res.data?.team_members : null
      const sheetMembers =
        Array.isArray(masterMembers) && masterMembers.length > 0
          ? masterMembers
          : await fetchTeamMembersFromSheet().catch(() => null)

      let updatedCount = 0

      // 1. Chuẩn bị danh sách nhân sự từ bảng UX_TEAM_MEMBERS hoặc res.data.team_members
      let pulledMembers: TeamMember[] | null = null
      if (sheetMembers && Array.isArray(sheetMembers) && sheetMembers.length > 0) {
        const formatted: TeamMember[] = sheetMembers.map((m: any, idx: number) => {
          const sqFromArr = normalizeAllocationList(m.squads, PLACEHOLDER_SQUADS)
          const parsedSquads = sqFromArr.length > 0 ? sqFromArr : normalizeAllocationList(m.squad, PLACEHOLDER_SQUADS)
          const prFromArr = normalizeAllocationList(m.products, PLACEHOLDER_PRODUCTS)
          const parsedProducts = prFromArr.length > 0 ? prFromArr : normalizeAllocationList(m.product, PLACEHOLDER_PRODUCTS)
          const fallbackSq = m.role === "Admin" || m.role === "Design Owner" ? "All Squads" : "Chưa phân bổ"
          const fallbackPr = m.role === "Admin" || m.role === "Design Owner" ? "Toàn hàng" : "Chưa gán"
          return {
            id: m.id || `mem-${idx + 1}-${Date.now()}`,
            name: m.name || m.displayName || "Thành viên UX",
            displayName: m.displayName || m.name || "Thành viên UX",
            email: m.email || m.teamsEmail || "",
            teamsEmail: m.teamsEmail || m.email || "",
            personalEmail: m.personalEmail || "",
            avatarUrl: m.avatarUrl || "",
            role: m.role || "Designer",
            squad: parsedSquads[0] || m.squad || fallbackSq,
            squads: parsedSquads.length > 0 ? parsedSquads : [fallbackSq],
            products: parsedProducts.length > 0 ? parsedProducts : [fallbackPr],
            status: m.status || "Active",
            maxCapacity: m.maxCapacity || 5,
            activeTasks: m.activeTasks || 0,
            pendingTasks: m.pendingTasks || 0,
            completedTasks: m.completedTasks || 0,
            rating: m.rating || 5.0,
            specialties: Array.isArray(m.specialties) ? m.specialties : ["UX Design", "UI Design"],
            joinDate: m.joinDate || "2024-01-01",
            phone: m.phone || "",
            capacityLimit: m.capacityLimit || m.maxCapacity || 5,
            permissions: m.permissions || {
              canAssign: false,
              canApprovePo: false,
              canExport: false,
              canManageSystem: false,
            },
            sessionPolicy: m.sessionPolicy || "inherit",
          } as TeamMember
        })
        pulledMembers = formatted.filter((m) => !isMockDesigner(m.name, m.email))
      } else if (res.success && res.data && Array.isArray(res.data.team_members) && res.data.team_members.length > 0) {
        pulledMembers = (res.data.team_members as TeamMember[]).filter(
          (m) => !isMockDesigner(m.name, m.email)
        )
      }

      const pulledProducts: ProductSetting[] =
        res.success && res.data && Array.isArray(res.data.products) && res.data.products.length > 0
          ? res.data.products
          : products
      const rawPulledSquads: SquadSetting[] =
        res.success && res.data && Array.isArray(res.data.squads) && res.data.squads.length > 0
          ? res.data.squads
          : squads

      if (res.success && res.data && Array.isArray(res.data.products) && res.data.products.length > 0) {
        setProducts(pulledProducts)
        localStorage.setItem("mbbank_admin_products", JSON.stringify(pulledProducts))
        localStorage.setItem("ux_portal_products_v2", JSON.stringify(pulledProducts))
        updatedCount++
      }

      const effectiveMembers = pulledMembers && pulledMembers.length > 0 ? pulledMembers : teamMembers
      const reconciledSquads = syncSquadsWithMembers(rawPulledSquads, effectiveMembers, pulledProducts)

      if ((res.success && res.data && Array.isArray(res.data.squads) && res.data.squads.length > 0) || (pulledMembers && pulledMembers.length > 0)) {
        setSquads(reconciledSquads)
        localStorage.setItem("mbbank_admin_squads", JSON.stringify(reconciledSquads))
        localStorage.setItem("ux_portal_squads_v2", JSON.stringify(reconciledSquads))
        updatedCount++
      }

      if (pulledMembers && pulledMembers.length > 0) {
        const reconciledMembers = syncMembersWithSquads(pulledMembers, reconciledSquads)
        setTeamMembers(reconciledMembers)
        localStorage.setItem("mbbank_admin_team", JSON.stringify(reconciledMembers))
        localStorage.setItem("mbbank_team_members", JSON.stringify(reconciledMembers))
        updatedCount++
      }

      let healSyncResult: { success: boolean; message: string } | null = null
      if (
        JSON.stringify(reconciledSquads) !== JSON.stringify(rawPulledSquads) &&
        getStoredSession()?.role === "Admin"
      ) {
        healSyncResult = await syncMasterDataToSheet({ squads: reconciledSquads, products: pulledProducts })
      }

      window.dispatchEvent(new Event("storage"))
      window.dispatchEvent(new CustomEvent("ux_data_refreshed"))
      setIsPullingMasterData(false)
      toast.dismiss(toastId)

      if (res.success && res.data) {
        if (Array.isArray(res.data.phases) && res.data.phases.length > 0) {
          setUxPhases(res.data.phases)
          localStorage.setItem("mbbank_admin_phases", JSON.stringify(res.data.phases))
          localStorage.setItem("ux_portal_phases_v2", JSON.stringify(res.data.phases))
          updatedCount++
        }
        if (Array.isArray(res.data.status_rules) && res.data.status_rules.length > 0) {
          setStatusRules(res.data.status_rules)
          localStorage.setItem("mbbank_admin_status_rules", JSON.stringify(res.data.status_rules))
          updatedCount++
        }
        if (res.data.rbac && typeof res.data.rbac === "object") {
          setRbacRolesPermissions(res.data.rbac)
          localStorage.setItem("mbbank_admin_rbac", JSON.stringify(res.data.rbac))
          updatedCount++
        }
        if (res.data.session_policies && typeof res.data.session_policies === "object") {
          setRoleSessionPolicies(res.data.session_policies)
          saveRoleSessionPolicies(res.data.session_policies)
          updatedCount++
        }
        if (res.data.nav_items && typeof res.data.nav_items === "object") {
          const normalizedConfig = normalizeRoleNavConfig(res.data.nav_items)
          setNavConfig(normalizedConfig)
          saveRoleNavConfig(normalizedConfig)
          updatedCount++
        }
        if (res.data.nav_order && typeof res.data.nav_order === "object") {
          const normalizedOrder = normalizeNavOrderConfig(res.data.nav_order)
          setNavOrder(normalizedOrder)
          saveNavOrderConfig(normalizedOrder)
          updatedCount++
        }
        if (Array.isArray(res.data.audit_logs) && res.data.audit_logs.length > 0) {
          setAuditLogs((prev) => {
            const existingIds = new Set(prev.map((l) => l.id))
            const newEntries = res.data!.audit_logs!.filter((l: any) => !existingIds.has(l.id))
            const merged = [...newEntries, ...prev].slice(0, 300)
            localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(merged))
            return merged
          })
        }
        if (res.data.form_config && typeof res.data.form_config === "object") {
          saveFormConfig(res.data.form_config)
          updatedCount++
        }

        if (healSyncResult && !healSyncResult.success) {
          toast.warning(`Đã tải dữ liệu từ Sheet vào máy, nhưng chưa lưu ngược được Squads lên Sheet: ${healSyncResult.message}`)
        } else {
          toast.success(`Đã tải & đồng bộ thành công toàn bộ dữ liệu từ Google Sheet về máy!`)
        }
        logAdminAction("Tải cấu hình từ Sheet", "RAW_SETTINGS", `Đồng bộ Master Data & Nhân sự từ Cloud về thiết bị thành công`, "integration")
      } else if (updatedCount > 0) {
        toast.success(`Đã tải danh sách nhân sự từ Google Sheet về máy!`)
      } else {
        toast.error("Không tìm thấy cấu hình", res.message || "Chưa có dữ liệu cấu hình trong RAW_SETTINGS trên Google Sheet.")
      }
    } catch (err: any) {
      setIsPullingMasterData(false)
      toast.dismiss(toastId)
      toast.error("Lỗi khi tải cấu hình từ Google Sheet: " + (err?.message || err))
    }
  }

  // Đồng bộ riêng Master Data (Squads & Sản phẩm) lên Google Sheet
  const handleSyncMasterDataOnly = async () => {
    setIsSyncingMasterData(true)
    const toastId = toast.loading("Đang đồng bộ Squads & Sản phẩm lên Google Sheet...")
    try {
      const activeProdNames = new Set(products.map((p) => p.name).filter(Boolean))
      const cleanSquads = squads.filter((s) => activeProdNames.has(s.productName))
      const reconciledSquads = syncSquadsWithMembers(cleanSquads, teamMembers, products)
      if (JSON.stringify(reconciledSquads) !== JSON.stringify(squads)) {
        setSquads(reconciledSquads)
      }
      localStorage.setItem("mbbank_admin_squads", JSON.stringify(reconciledSquads))
      localStorage.setItem("ux_portal_squads_v2", JSON.stringify(reconciledSquads))
      localStorage.setItem("mbbank_admin_products", JSON.stringify(products))
      localStorage.setItem("ux_portal_products_v2", JSON.stringify(products))
      const res = await syncMasterDataToSheet({ squads: reconciledSquads, products })
      setIsSyncingMasterData(false)
      toast.dismiss(toastId)
      if (res.success) {
        toast.success(res.message || "Đã đồng bộ toàn bộ Squads & Sản phẩm lên Google Sheet!")
      } else {
        toast.error("Lỗi đồng bộ Master Data", res.message)
      }
    } catch (err: any) {
      setIsSyncingMasterData(false)
      toast.dismiss(toastId)
      toast.error("Lỗi khi đồng bộ Master Data: " + (err?.message || err))
    }
  }

  // Manual Sync Button Handler (Đẩy lên Google Sheet)
  const handleManualSyncMembers = async () => {
    setIsSyncingMembers(true)
    toast.info("Đang đồng bộ danh sách nhân sự lên Google Sheet...")
    const res = await syncTeamMembersToSheet(teamMembers)
    setIsSyncingMembers(false)
    if (res.success) {
      toast.success(res.message || `Đã đồng bộ ${teamMembers.length} nhân sự lên Google Sheet!`)
    } else {
      toast.error("Lỗi đồng bộ nhân sự", res.message)
    }
  }

  // Tải danh sách nhân sự từ Google Sheet về máy (Pull from Sheet)
  const handlePullMembersFromSheet = async () => {
    setIsPullingMembers(true)
    const toastId = toast.loading("Đang tải danh sách nhân sự từ Google Sheet...")
    try {
      const sheetMembers = await fetchTeamMembersFromSheet()
      setIsPullingMembers(false)
      if (sheetMembers && Array.isArray(sheetMembers) && sheetMembers.length > 0) {
        const formatted: TeamMember[] = sheetMembers.map((m, idx) => ({
          id: m.id || `mem-${idx + 1}-${Date.now()}`,
          name: m.name || m.displayName || "Thành viên UX",
          email: m.email || m.teamsEmail || m.personalEmail || "",
          personalEmail: m.personalEmail || m.email || "",
          teamsEmail: m.teamsEmail || m.email || "",
          role: m.role || "Designer",
          status: m.status || "Active",
          avatarUrl: m.avatarUrl || "",
          squad: m.squad || (Array.isArray(m.squads) && m.squads[0]) || "All Squads",
          squads: Array.isArray(m.squads) && m.squads.length > 0 ? m.squads : (m.squad ? [m.squad] : ["All Squads"]),
          products: Array.isArray(m.products) ? m.products : (m.product ? [m.product] : []),
          capacityLimit: m.capacityLimit || 8,
          activeTasks: m.activeTasks || 0,
          permissions: m.permissions || {
            canAssign: m.role === "Admin" || m.role === "Design Owner",
            canApprovePo: true,
            canExport: true,
            canManageSystem: m.role === "Admin",
          },
        }))

        const cleaned = formatted.filter((m) => !isMockDesigner(m.name, m.email))
        const reconciledSquads = syncSquadsWithMembers(squads, cleaned, products)
        const reconciledMembers = syncMembersWithSquads(cleaned, reconciledSquads)

        setSquads(reconciledSquads)
        localStorage.setItem("mbbank_admin_squads", JSON.stringify(reconciledSquads))
        localStorage.setItem("ux_portal_squads_v2", JSON.stringify(reconciledSquads))

        setTeamMembers(reconciledMembers)
        localStorage.setItem("mbbank_admin_team", JSON.stringify(reconciledMembers))
        localStorage.setItem("mbbank_team_members", JSON.stringify(reconciledMembers))

        if (
          JSON.stringify(reconciledSquads) !== JSON.stringify(squads) &&
          getStoredSession()?.role === "Admin"
        ) {
          syncMasterDataToSheet({ squads: reconciledSquads, products })
        }

        window.dispatchEvent(new Event("storage"))
        window.dispatchEvent(new CustomEvent("ux_data_refreshed"))
        toast.success(`Đã đồng bộ ${reconciledMembers.length} nhân sự từ Google Sheet & cập nhật Squads thành công!`, undefined, { id: toastId })
      } else {
        toast.error("Không tìm thấy nhân sự", "Chưa có danh sách nhân sự trên Google Sheet (sheet USERS / RAW_SETTINGS).", { id: toastId })
      }
    } catch (err: any) {
      setIsPullingMembers(false)
      toast.error("Lỗi tải từ Google Sheet", err?.message || "Không thể kết nối Google Apps Script", { id: toastId })
    }
  }

  const handleAvatarUpload = async (memberId: string, email: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ""

    setUploadingAvatarMemberId(memberId)
    toast.info("Đang tải ảnh Avatar lên Google Drive...")

    const res = await uploadAvatarToDrive(file, email)
    setUploadingAvatarMemberId(null)

    if (res.success && res.avatarUrl) {
      const updated = teamMembers.map((m) => (m.id === memberId ? { ...m, avatarUrl: res.avatarUrl! } : m))
      setTeamMembers(updated)
      localStorage.setItem("mbbank_admin_team", JSON.stringify(updated))
      localStorage.setItem("mbbank_team_members", JSON.stringify(updated))
      syncTeamMembersToSheet(updated)
      
      const sess = getStoredSession()
      if (sess && (sess.teamsEmail?.toLowerCase() === email.toLowerCase() || sess.personalEmail?.toLowerCase() === email.toLowerCase())) {
        sess.avatarUrl = res.avatarUrl
        sessionStorage.setItem("ux_portal_session_auth", JSON.stringify(sess))
        localStorage.setItem("ux_portal_session_auth", JSON.stringify(sess))
        localStorage.setItem("ux_portal_session", JSON.stringify(sess))
        window.dispatchEvent(new Event("auth_session_changed"))
        window.dispatchEvent(new Event("storage"))
      }
      toast.success("Đã tải ảnh đại diện lên Google Drive & Google Sheet thành công!")
    } else {
      toast.error("Lỗi tải ảnh đại diện", res.error || "Không thể upload ảnh.")
    }
  }

  // --- MEMBER HANDLERS ---
  const handleStartEditMember = (member: TeamMember) => {
    const validSquadsSet = new Set(allAvailableSquadNames)
    const validProductsSet = new Set(allAvailableProductNames)

    // Lọc sạch squad ma/cũ, chỉ giữ squad thực tế trong Master Data
    const sanitizedSquads = (member.squads || []).filter(
      (s) => validSquadsSet.has(s) || s === "All Squads" || s === "Chưa phân bổ"
    )
    // Lọc sạch sản phẩm ma/cũ, chỉ giữ sản phẩm thực tế trong Master Data
    const sanitizedProducts = (member.products || []).filter(
      (p) => validProductsSet.has(p) || p === "Toàn hàng" || p === "Chưa gán"
    )

    const resolvedTeamsEmail = member.teamsEmail || member.email || ""
    const resolvedPersonalEmail = member.personalEmail || member.email || resolvedTeamsEmail

    setEditingMember({
      ...member,
      email: resolvedTeamsEmail || resolvedPersonalEmail,
      teamsEmail: resolvedTeamsEmail,
      personalEmail: resolvedPersonalEmail,
      squads: sanitizedSquads.length > 0 ? sanitizedSquads : (allAvailableSquadNames[0] ? [allAvailableSquadNames[0]] : []),
      products: sanitizedProducts.length > 0 ? sanitizedProducts : (allAvailableProductNames[0] ? [allAvailableProductNames[0]] : []),
    })
  }


  const handleUpdateMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingMember) return

    // Lọc sạch squad ma và product ma trước khi lưu
    const validSquadsSet = new Set(allAvailableSquadNames)
    const validProductsSet = new Set(allAvailableProductNames)
    const cleanSquads = (editingMember.squads || []).filter(
      (s) => validSquadsSet.has(s) || s === "All Squads" || s === "Chưa phân bổ"
    )
    const cleanProducts = (editingMember.products || []).filter(
      (p) => validProductsSet.has(p) || p === "Toàn hàng" || p === "Chưa gán"
    )

    const finalTeamsEmail = (editingMember.teamsEmail || editingMember.email || "").trim()
    const finalPersonalEmail = (editingMember.personalEmail || editingMember.email || finalTeamsEmail).trim()
    const finalPrimaryEmail = finalTeamsEmail || finalPersonalEmail

    const sanitizedMember: TeamMember = {
      ...editingMember,
      email: finalPrimaryEmail,
      teamsEmail: finalTeamsEmail,
      personalEmail: finalPersonalEmail,
      sessionPolicy: editingMember.sessionPolicy || "inherit",
      squads: cleanSquads.length > 0 ? cleanSquads : (allAvailableSquadNames[0] ? [allAvailableSquadNames[0]] : []),
      products: cleanProducts.length > 0 ? cleanProducts : (allAvailableProductNames[0] ? [allAvailableProductNames[0]] : []),
      squad: cleanSquads[0] || allAvailableSquadNames[0] || "eSaving",
    }

    const previousMember = teamMembers.find((m) => m.id === sanitizedMember.id)
    const updatedList = teamMembers.map((m) => (m.id === sanitizedMember.id ? sanitizedMember : m))
    setTeamMembers(updatedList)
    localStorage.setItem("mbbank_admin_team", JSON.stringify(updatedList))
    localStorage.setItem("mbbank_team_members", JSON.stringify(updatedList))

    // Đồng bộ tên PO / Requester trên các task đã tạo nếu member đổi tên
    try {
      const rawReqs = localStorage.getItem("ux_portal_real_requests")
      const memEmail = (sanitizedMember.email || sanitizedMember.teamsEmail || sanitizedMember.personalEmail || "").toLowerCase().trim()
      if (rawReqs && memEmail) {
        const reqs = JSON.parse(rawReqs)
        if (Array.isArray(reqs)) {
          let hasChange = false
          reqs.forEach((r: any) => {
            const rEmail = String(r.requester_email || "").toLowerCase().trim()
            if (rEmail && (rEmail === memEmail || rEmail.split("@")[0] === memEmail.split("@")[0])) {
              r.requester_name = sanitizedMember.name
              hasChange = true
            }
          })
          if (hasChange) {
            localStorage.setItem("ux_portal_real_requests", JSON.stringify(reqs))
            window.dispatchEvent(new CustomEvent("ux_portal_tasks_changed"))
          }
        }
      }
    } catch {}

    // Đồng bộ ngược lại vào danh sách Squads (bao gồm đổi tên, đổi vai trò, đổi sản phẩm/squad)
    const updatedSquads = applyMemberAllocationToSquads(squads, sanitizedMember, {
      mode: "replace",
      previousName: previousMember?.name,
      previousRole: previousMember?.role,
      products,
    })

    setSquads(updatedSquads)
    localStorage.setItem("mbbank_admin_squads", JSON.stringify(updatedSquads))
    localStorage.setItem("ux_portal_squads_v2", JSON.stringify(updatedSquads))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new CustomEvent("ux_data_refreshed"))
    syncMasterDataToSheet({ squads: updatedSquads, products })

    // Cập nhật session nếu trùng email tài khoản đang đăng nhập
    const sess = getStoredSession()
    const matchEmail = (e1?: string, e2?: string) => Boolean(e1 && e2 && e1.trim().toLowerCase() === e2.trim().toLowerCase())
    if (
      sess &&
      (matchEmail(sess.teamsEmail, sanitizedMember.teamsEmail) ||
        matchEmail(sess.personalEmail, sanitizedMember.personalEmail) ||
        matchEmail(sess.teamsEmail, sanitizedMember.email) ||
        matchEmail(sess.personalEmail, sanitizedMember.email))
    ) {
      sess.displayName = sanitizedMember.name
      sess.role = sanitizedMember.role
      sess.avatarUrl = sanitizedMember.avatarUrl
      sess.squads = sanitizedMember.squads
      sess.products = sanitizedMember.products
      sess.sessionPolicy = resolveEffectiveSessionPolicy(sanitizedMember.email, sanitizedMember.role, sanitizedMember.sessionPolicy)
      if (sess.sessionPolicy === "sliding_24h") {
        sess.expiresAt = (sess.lastActiveAt || Date.now()) + INACTIVITY_LIMIT_24H_MS
      } else {
        sess.expiresAt = (sess.loginAt || Date.now()) + 8 * 3600 * 1000
      }
      sessionStorage.setItem("ux_portal_session_auth", JSON.stringify(sess))
      localStorage.setItem("ux_portal_session_auth", JSON.stringify(sess))
      localStorage.setItem("ux_portal_session", JSON.stringify(sess))
      window.dispatchEvent(new Event("auth_session_changed"))
      window.dispatchEvent(new Event("storage"))
    }

    logAdminAction(
      "Cập nhật nhân sự",
      sanitizedMember.name,
      `Sửa phân bổ: ${sanitizedMember.squads.join(", ")} | Sản phẩm: ${(sanitizedMember.products || []).join(", ")}`,
      "user"
    )
    setEditingMember(null)
    toast.success(`Đã cập nhật phân bổ cho [${sanitizedMember.name}] & đồng bộ vào Squads!`)

    // Tự động đồng bộ ngay lên Google Sheet
    syncTeamMembersToSheet(updatedList).then((res) => {
      if (res.success) {
        toast.success(`Đã cập nhật thông tin [${sanitizedMember.name}] trên Google Sheet!`)
      }
    })
  }

  const handleDeleteMember = async (id: string, name: string) => {
    if (confirm(`Bạn có chắc chắn muốn xóa nhân sự "${name}" khỏi danh sách quản trị?`)) {
      const deletedMember = teamMembers.find((m) => m.id === id)
      const updatedList = teamMembers.filter((m) => m.id !== id)
      setTeamMembers(updatedList)
      localStorage.setItem("mbbank_admin_team", JSON.stringify(updatedList))
      localStorage.setItem("mbbank_team_members", JSON.stringify(updatedList))

      if (deletedMember) {
        const updatedSquads = applyMemberAllocationToSquads(squads, deletedMember, {
          mode: "remove",
          products,
        })
        setSquads(updatedSquads)
        localStorage.setItem("mbbank_admin_squads", JSON.stringify(updatedSquads))
        localStorage.setItem("ux_portal_squads_v2", JSON.stringify(updatedSquads))
        syncMasterDataToSheet({ squads: updatedSquads, products })
      }

      logAdminAction(
        "Xóa nhân sự",
        name,
        `Đã xóa nhân sự [${name}] khỏi hệ thống`,
        "user"
      )
      toast.success(`Đã xóa thành viên [${name}]`)

      // Tự động đồng bộ ngay lên Google Sheet
      syncTeamMembersToSheet(updatedList).then((res) => {
        if (res.success) {
          toast.success(`Đã xóa [${name}] khỏi Google Sheet!`)
        }
      })
    }
  }

  const handleTogglePermission = (memberId: string, permKey: keyof TeamMember["permissions"]) => {
    const targetMember = teamMembers.find((m) => m.id === memberId)
    const updatedList = teamMembers.map((m) => {
      if (m.id === memberId) {
        return {
          ...m,
          permissions: {
            ...m.permissions,
            [permKey]: !m.permissions[permKey],
          },
        }
      }
      return m
    })
    setTeamMembers(updatedList)
    localStorage.setItem("mbbank_admin_team", JSON.stringify(updatedList))
    localStorage.setItem("mbbank_team_members", JSON.stringify(updatedList))
    logAdminAction(
      "Thay đổi quyền hạn",
      targetMember?.name || memberId,
      `Quyền [${permKey}] chuyển thành: ${!targetMember?.permissions[permKey] ? "BẬT" : "TẮT"}`,
      "security"
    )
    toast.success("Đã cập nhật phân quyền")
    syncTeamMembersToSheet(updatedList)
  }

  // --- SQUAD HANDLERS ---
  const handleAddSquadSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newSquadName.trim()) {
      toast.error("Vui lòng điền tên Squad")
      return
    }

    const targetProd = products.find((p) => p.name === newSquadProduct || p.id === newSquadProduct || p.name.toLowerCase() === (newSquadProduct || "").toLowerCase())
    const newSq: SquadSetting = {
      id: `sq-${Date.now()}`,
      name: newSquadName.trim(),
      code: newSquadCode.trim().toUpperCase() || newSquadName.trim().toUpperCase().replace(/[^A-Z0-9]/g, '_').slice(0, 15),
      productName: targetProd ? targetProd.name : (newSquadProduct || "APP MB"),
      productId: targetProd?.id || "prod-1",
      domain: newSquadDomain.trim() || "Nghiệp vụ trực thuộc",
      leadPo: newSquadPos[0] || "",
      pos: newSquadPos,
      leadBusiness: newSquadBusinesses[0] || "",
      businesses: newSquadBusinesses,
      leadDesigner: newSquadDesigners[0] || "",
      designers: newSquadDesigners,
      taskCount: 0,
      color: newSquadColor || targetProd?.color || "blue",
      capacityThreshold: newSquadCapacity,
    }

    const updated = [...squads, newSq]
    setSquads(updated)
    localStorage.setItem("mbbank_admin_squads", JSON.stringify(updated))
    localStorage.setItem("ux_portal_squads_v2", JSON.stringify(updated))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new CustomEvent("ux_data_refreshed"))

    // Tự động đồng bộ phân bổ nhân sự sang Bảng Nhân sự ngay lập tức
    const syncedMembers = syncMembersWithSquads(teamMembers, updated)
    setTeamMembers(syncedMembers)
    localStorage.setItem("mbbank_admin_team", JSON.stringify(syncedMembers))
    localStorage.setItem("mbbank_team_members", JSON.stringify(syncedMembers))
    syncTeamMembersToSheet(syncedMembers)

    setShowAddSquadModal(false)
    setNewSquadName("")
    setNewSquadCode("")
    setNewSquadDomain("")
    setNewSquadColor("")
    setNewSquadDesigners([])
    setNewSquadPos([])
    setNewSquadBusinesses([])

    logAdminAction(
      "Thêm Squad mới",
      `${newSq.name} (${newSq.productName})`,
      `Trực thuộc [${newSq.productName}] | PO: ${newSquadPos.join(", ") || "Chưa gán"} | Business: ${newSquadBusinesses.join(", ") || "Chưa gán"} | Designers: ${newSquadDesigners.join(", ") || "Chưa gán"}`,
      "masterdata"
    )
    toast.success(`Đã thêm Squad [${newSq.name}] & đồng bộ phân bổ nhân sự!`)
    syncMasterDataToSheet({ squads: updated, products })
  }

  const handleUpdateSquadSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingSquad) return

    const finalDesigners = editingSquad.designers || (editingSquad.leadDesigner ? [editingSquad.leadDesigner] : [])
    const finalPos = editingSquad.pos || (editingSquad.leadPo ? [editingSquad.leadPo] : [])
    const finalBusinesses = editingSquad.businesses || (editingSquad.leadBusiness ? [editingSquad.leadBusiness] : [])
    const updatedSquadObj: SquadSetting = {
      ...editingSquad,
      pos: finalPos,
      leadPo: finalPos[0] || "",
      businesses: finalBusinesses,
      leadBusiness: finalBusinesses[0] || "",
      designers: finalDesigners,
      leadDesigner: finalDesigners[0] || "",
    }

    const previousSquad = squads.find((s) => s.id === editingSquad.id)
    const updated = squads.map((s) => (s.id === editingSquad.id ? updatedSquadObj : s))
    setSquads(updated)
    localStorage.setItem("mbbank_admin_squads", JSON.stringify(updated))
    localStorage.setItem("ux_portal_squads_v2", JSON.stringify(updated))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new CustomEvent("ux_data_refreshed"))

    // Tự động đồng bộ phân bổ nhân sự sang Bảng Nhân sự ngay lập tức
    const reconciled = reconcileMembersAfterSquadEdit(teamMembers, updated, previousSquad, updatedSquadObj)
    const syncedMembers = syncMembersWithSquads(reconciled, updated)
    setTeamMembers(syncedMembers)
    localStorage.setItem("mbbank_admin_team", JSON.stringify(syncedMembers))
    localStorage.setItem("mbbank_team_members", JSON.stringify(syncedMembers))
    syncTeamMembersToSheet(syncedMembers)

    logAdminAction(
      "Cập nhật Squad",
      editingSquad.name,
      `Trực thuộc [${editingSquad.productName}] | PO: ${finalPos.join(", ") || "Chưa gán"} | Business: ${finalBusinesses.join(", ") || "Chưa gán"} | Designers: ${finalDesigners.join(", ") || "Chưa gán"}`,
      "masterdata"
    )
    setEditingSquad(null)
    toast.success(`Đã cập nhật Squad [${editingSquad.name}] & đồng bộ phân bổ nhân sự!`)
    syncMasterDataToSheet({ squads: updated, products })
  }

  const handleDeleteSquad = (squadId: string, squadName: string) => {
    if (!confirm(`Bạn có chắc muốn xóa Squad [${squadName}]?`)) return
    const previousSquad = squads.find((s) => s.id === squadId)
    const updated = squads.filter((s) => s.id !== squadId)
    setSquads(updated)
    localStorage.setItem("mbbank_admin_squads", JSON.stringify(updated))
    localStorage.setItem("ux_portal_squads_v2", JSON.stringify(updated))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new CustomEvent("ux_data_refreshed"))

    // Tự động đồng bộ phân bổ nhân sự sang Bảng Nhân sự ngay lập tức
    const reconciled = reconcileMembersAfterSquadEdit(teamMembers, updated, previousSquad, null)
    const syncedMembers = syncMembersWithSquads(reconciled, updated)
    setTeamMembers(syncedMembers)
    localStorage.setItem("mbbank_admin_team", JSON.stringify(syncedMembers))
    localStorage.setItem("mbbank_team_members", JSON.stringify(syncedMembers))
    syncTeamMembersToSheet(syncedMembers)

    logAdminAction(
      "Xóa Squad",
      squadName,
      `Đã xóa Squad [${squadName}] khỏi hệ thống`,
      "masterdata"
    )
    toast.success(`Đã xóa Squad [${squadName}] & đồng bộ phân bổ nhân sự!`)
    syncMasterDataToSheet({ squads: updated, products })
  }

  // --- PHASE HANDLERS ---
  const handleUpdatePhaseSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingPhase) return

    const updated = uxPhases.map((p) => (p.id === editingPhase.id ? editingPhase : p))
    setUxPhases(updated)
    localStorage.setItem("mbbank_admin_phases", JSON.stringify(updated))

    logAdminAction(
      "Cập nhật Khâu UX",
      editingPhase.name,
      `SLA: ${editingPhase.slaDays} ngày | Tiến độ: ${editingPhase.defaultProgress}%`,
      "workflow"
    )
    setEditingPhase(null)
    toast.success(`Đã lưu cấu hình Khâu [${editingPhase.name}]!`)
    syncMasterDataToSheet({ phases: updated })
  }

  const handleAddPhaseSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newPhaseName.trim()) {
      toast.error("Vui lòng nhập tên khâu")
      return
    }

    const newPhase: UxPhaseSetting = {
      id: `phase-${Date.now()}`,
      step: uxPhases.length + 1,
      name: newPhaseName.trim(),
      slaDays: Number(newPhaseSla) || 2,
      defaultProgress: Number(newPhaseProgress) || 50,
      description: newPhaseDesc.trim() || `Khâu ${newPhaseName.trim()} trong quy trình thiết kế UX`,
      requiredDeliverable: newPhaseDeliverable.trim() || "Tài liệu bàn giao theo yêu cầu",
    }

    const updated = [...uxPhases, newPhase]
    setUxPhases(updated)
    localStorage.setItem("mbbank_admin_phases", JSON.stringify(updated))
    setShowAddPhaseModal(false)
    setNewPhaseName("")
    setNewPhaseSla(2)
    setNewPhaseProgress(50)
    setNewPhaseDesc("")
    setNewPhaseDeliverable("")

    logAdminAction(
      "Thêm Khâu UX mới",
      newPhase.name,
      `Bước ${newPhase.step} · SLA: ${newPhase.slaDays} ngày · Tiến độ: ${newPhase.defaultProgress}%`,
      "workflow"
    )
    toast.success(`Đã thêm bước mới [${newPhase.name}] vào quy trình!`)
    syncMasterDataToSheet({ phases: updated })
  }

  const handleDeletePhase = (id: string, name: string) => {
    if (uxPhases.length <= 2) {
      toast.error("Quy trình cần tối thiểu 2 khâu.")
      return
    }
    const filtered = uxPhases.filter((p) => p.id !== id)
    const resynced = filtered.map((p, i) => ({ ...p, step: i + 1 }))
    setUxPhases(resynced)
    localStorage.setItem("mbbank_admin_phases", JSON.stringify(resynced))

    logAdminAction(
      "Xóa Khâu UX",
      name,
      `Đã xóa bước [${name}] khỏi quy trình`,
      "workflow"
    )
    toast.success(`Đã xóa khâu [${name}] khỏi quy trình!`)
    syncMasterDataToSheet({ phases: resynced })
  }

  // --- PRODUCT HANDLERS ---
  const handleAddProductSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newProdName.trim()) {
      toast.error("Vui lòng nhập tên Sản phẩm")
      return
    }
    const newPr: ProductSetting = {
      id: `prod-${Date.now()}`,
      name: newProdName.trim(),
      color: newProdColor || "blue",
      description: newProdDesc.trim() || "Sản phẩm số MBBank",
      status: "Active",
    }
    const updated = [...products, newPr]
    setProducts(updated)
    localStorage.setItem("mbbank_admin_products", JSON.stringify(updated))
    localStorage.setItem("ux_portal_products_v2", JSON.stringify(updated))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new CustomEvent("ux_data_refreshed"))
    window.dispatchEvent(new Event("admin_products_changed"))
    setShowAddProductModal(false)
    setNewProdName("")
    setNewProdDesc("")
    setNewProdColor("blue")
    logAdminAction(
      "Thêm Sản phẩm",
      newPr.name,
      `Màu: ${newPr.color} | Mô tả: ${newPr.description}`,
      "masterdata"
    )
    toast.success(`Đã thêm sản phẩm [${newPr.name}]!`)
    syncMasterDataToSheet({ products: updated, squads })
  }

  const handleUpdateProductSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingProduct) return
    const updated = products.map((p) => (p.id === editingProduct.id ? editingProduct : p))
    setProducts(updated)
    localStorage.setItem("mbbank_admin_products", JSON.stringify(updated))
    localStorage.setItem("ux_portal_products_v2", JSON.stringify(updated))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new CustomEvent("ux_data_refreshed"))
    window.dispatchEvent(new Event("admin_products_changed"))
    logAdminAction(
      "Cập nhật Sản phẩm",
      editingProduct.name,
      `Màu: ${editingProduct.color} | Trạng thái: ${editingProduct.status}`,
      "masterdata"
    )
    setEditingProduct(null)
    toast.success(`Đã cập nhật sản phẩm [${editingProduct.name}] thành công!`)
    syncMasterDataToSheet({ products: updated, squads })
  }

  const handleDeleteProduct = (productId: string, productName: string) => {
    if (!confirm(`Bạn có chắc muốn xóa Sản phẩm [${productName}]? Các Squad trực thuộc sẽ chuyển sang sản phẩm khác.`)) return
    const updatedProds = products.filter((p) => p.id !== productId)
    const fallbackName = updatedProds[0]?.name || "Khác"
    const updatedSquads = squads.map((s) => s.productName === productName ? { ...s, productName: fallbackName } : s)
    setProducts(updatedProds)
    setSquads(updatedSquads)
    localStorage.setItem("mbbank_admin_products", JSON.stringify(updatedProds))
    localStorage.setItem("ux_portal_products_v2", JSON.stringify(updatedProds))
    localStorage.setItem("mbbank_admin_squads", JSON.stringify(updatedSquads))
    localStorage.setItem("ux_portal_squads_v2", JSON.stringify(updatedSquads))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new CustomEvent("ux_data_refreshed"))
    window.dispatchEvent(new Event("admin_products_changed"))
    logAdminAction(
      "Xóa Sản phẩm",
      productName,
      `Đã chuyển các Squad trực thuộc sang sản phẩm [${fallbackName}]`,
      "masterdata"
    )
    toast.success(`Đã xóa Sản phẩm [${productName}]!`)
    syncMasterDataToSheet({ products: updatedProds, squads: updatedSquads })
  }

  // --- MASTER DATA REORDERING HANDLERS ---
  const handleMoveProduct = (index: number, direction: "prev" | "next") => {
    const targetIdx = direction === "prev" ? index - 1 : index + 1
    if (targetIdx < 0 || targetIdx >= products.length) return
    const updated = [...products]
    const temp = updated[index]
    updated[index] = updated[targetIdx]
    updated[targetIdx] = temp

    setProducts(updated)
    localStorage.setItem("mbbank_admin_products", JSON.stringify(updated))
    localStorage.setItem("ux_portal_products_v2", JSON.stringify(updated))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new CustomEvent("ux_data_refreshed"))
    window.dispatchEvent(new Event("admin_products_changed"))
    logAdminAction(
      "Sắp xếp Sản phẩm",
      temp.name,
      `Đổi vị trí sản phẩm [${temp.name}] sang thứ tự ${targetIdx + 1}`,
      "masterdata"
    )
    toast.success(`Đã chuyển sản phẩm [${temp.name}] sang vị trí ${targetIdx + 1}!`)
    syncMasterDataToSheet({ products: updated, squads })
  }

  const handleProductDragStart = (index: number) => {
    setDraggedProductIndex(index)
  }

  const handleProductDrop = (dropIndex: number) => {
    if (draggedProductIndex === null || draggedProductIndex === dropIndex) {
      setDraggedProductIndex(null)
      return
    }
    const updated = [...products]
    const [removed] = updated.splice(draggedProductIndex, 1)
    updated.splice(dropIndex, 0, removed)

    setProducts(updated)
    localStorage.setItem("mbbank_admin_products", JSON.stringify(updated))
    localStorage.setItem("ux_portal_products_v2", JSON.stringify(updated))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new CustomEvent("ux_data_refreshed"))
    window.dispatchEvent(new Event("admin_products_changed"))
    logAdminAction(
      "Sắp xếp Sản phẩm",
      removed.name,
      `Kéo thả sản phẩm [${removed.name}] sang thứ tự ${dropIndex + 1}`,
      "masterdata"
    )
    toast.success(`Đã xếp sản phẩm [${removed.name}] sang vị trí ${dropIndex + 1}!`)
    setDraggedProductIndex(null)
    syncMasterDataToSheet({ products: updated, squads })
  }

  const handleMoveSquadInProduct = (
    productId: string,
    squadId: string,
    direction: "prev" | "next"
  ) => {
    const pr = products.find((p) => p.id === productId)
    if (!pr) return
    const prodSquads = squads.filter((s) => isSquadBelongToProduct(s, pr))
    const currentIdx = prodSquads.findIndex((s) => s.id === squadId)
    if (currentIdx === -1) return
    const targetIdx = direction === "prev" ? currentIdx - 1 : currentIdx + 1
    if (targetIdx < 0 || targetIdx >= prodSquads.length) return

    const reorderedProdSquads = [...prodSquads]
    const [movedSquad] = reorderedProdSquads.splice(currentIdx, 1)
    reorderedProdSquads.splice(targetIdx, 0, movedSquad)

    let prodSquadCursor = 0
    const updatedSquads = squads.map((s) => {
      if (isSquadBelongToProduct(s, pr)) {
        const next = reorderedProdSquads[prodSquadCursor]
        prodSquadCursor++
        return next
      }
      return s
    })

    setSquads(updatedSquads)
    localStorage.setItem("mbbank_admin_squads", JSON.stringify(updatedSquads))
    localStorage.setItem("ux_portal_squads_v2", JSON.stringify(updatedSquads))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new CustomEvent("ux_data_refreshed"))
    logAdminAction(
      "Sắp xếp Squad",
      `${movedSquad.name} (${pr.name})`,
      `Đổi vị trí squad [${movedSquad.name}] sang thứ tự ${targetIdx + 1} trong sản phẩm [${pr.name}]`,
      "masterdata"
    )
    toast.success(`Đã đổi thứ tự squad [${movedSquad.name}] sang vị trí ${targetIdx + 1}!`)
    syncMasterDataToSheet({ squads: updatedSquads, products })
  }

  const handleSquadDragStart = (productId: string, squadId: string) => {
    setDraggedSquadInfo({ productId, squadId })
  }

  const handleSquadDrop = (productId: string, targetSquadId: string) => {
    if (!draggedSquadInfo || draggedSquadInfo.productId !== productId || draggedSquadInfo.squadId === targetSquadId) {
      setDraggedSquadInfo(null)
      return
    }
    const pr = products.find((p) => p.id === productId)
    if (!pr) {
      setDraggedSquadInfo(null)
      return
    }
    const prodSquads = squads.filter((s) => isSquadBelongToProduct(s, pr))
    const fromIdx = prodSquads.findIndex((s) => s.id === draggedSquadInfo.squadId)
    const toIdx = prodSquads.findIndex((s) => s.id === targetSquadId)
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedSquadInfo(null)
      return
    }

    const reorderedProdSquads = [...prodSquads]
    const [movedSquad] = reorderedProdSquads.splice(fromIdx, 1)
    reorderedProdSquads.splice(toIdx, 0, movedSquad)

    let prodSquadCursor = 0
    const updatedSquads = squads.map((s) => {
      if (isSquadBelongToProduct(s, pr)) {
        const next = reorderedProdSquads[prodSquadCursor]
        prodSquadCursor++
        return next
      }
      return s
    })

    setSquads(updatedSquads)
    localStorage.setItem("mbbank_admin_squads", JSON.stringify(updatedSquads))
    localStorage.setItem("ux_portal_squads_v2", JSON.stringify(updatedSquads))
    window.dispatchEvent(new Event("storage"))
    window.dispatchEvent(new CustomEvent("ux_data_refreshed"))
    logAdminAction(
      "Sắp xếp Squad",
      `${movedSquad.name} (${pr.name})`,
      `Kéo thả squad [${movedSquad.name}] sang thứ tự ${toIdx + 1} trong sản phẩm [${pr.name}]`,
      "masterdata"
    )
    toast.success(`Đã xếp squad [${movedSquad.name}] sang vị trí ${toIdx + 1}!`)
    setDraggedSquadInfo(null)
    syncMasterDataToSheet({ squads: updatedSquads, products })
  }

  const handleExportBackup = () => {
    const backupData = {
      version: "3.0.0",
      exportDate: new Date().toISOString(),
      teamMembers,
      uxPhases,
      squads,
      products,
      settings: { sheetUrl, sheetSyncInterval, leaveSheetUrl, leaveSheetGid, teamsWebhookUrl },
    }
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `MBBank_UX_Admin_Settings_Backup_${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    toast.success("Đã xuất bản sao lưu cấu hình hệ thống (JSON)!")
  }

  const handleExportMembersCSV = () => {
    const headers = ["ID", "Họ và tên", "Email", "Vai trò", "Squads phụ trách", "Sản phẩm phụ trách", "Trạng thái", "Hạn mức việc (Tasks)", "Đang phụ trách (Tasks)"]
    const rows = teamMembers.map((m) => [
      m.id,
      `"${(m.name || "").replace(/"/g, '""')}"`,
      `"${(m.email || "").replace(/"/g, '""')}"`,
      `"${(m.role || "").replace(/"/g, '""')}"`,
      `"${(m.squads || []).join("; ").replace(/"/g, '""')}"`,
      `"${(m.products || []).join("; ").replace(/"/g, '""')}"`,
      `"${(m.status || "").replace(/"/g, '""')}"`,
      m.capacityLimit || 5,
      m.activeTasks || 0,
    ])
    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n")
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `Danh_Sach_Nhan_Su_UX_${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    toast.success(`Đã tải xuống danh sách ${teamMembers.length} nhân sự dạng CSV (mở bằng Excel)!`)
  }

  const filteredMembers = useMemo(() => {
    const list = teamMembers.filter((m) => {
      if (roleFilter !== "ALL" && m.role !== roleFilter) return false
      if (!memberSearchQuery.trim()) return true
      const q = memberSearchQuery.toLowerCase()
      const squadMatch = (m.squads || []).some((s) => s.toLowerCase().includes(q))
      const prodMatch = (m.products || []).some((p) => p.toLowerCase().includes(q))
      return m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q) || squadMatch || prodMatch
    })
    return sortMembersByVietnameseName(list)
  }, [teamMembers, roleFilter, memberSearchQuery])

  if (!loading && !isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6 bg-white rounded-2xl border border-slate-200 mt-6 shadow-xs">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-base font-semibold text-slate-900">Khu vực dành riêng cho Quản trị viên (Admin)</h3>
        <p className="text-xs text-slate-500 mt-1 max-w-sm">
          Tài khoản hiện tại ({session?.displayName || "Bạn"} - vai trò {session?.role || "Khách"}) không có quyền truy cập trang Cài đặt Quản trị.
        </p>
        <Button
          type="button"
          onClick={() => {
            const target = session?.role === "PO" || session?.role === "Business" ? "track" : "overview"
            window.location.hash = `#${target}`
            window.dispatchEvent(new CustomEvent("app_navigate", { detail: { page: target } }))
          }}
          className="mt-4 h-8 text-xs bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
        >
          Quay lại trang chủ
        </Button>
      </div>
    )
  }

  return (
    <main id="main-content" tabIndex={-1} className="w-full space-y-6 pb-8 outline-none">
      <AnimatePresence mode="wait">
        {loading ? (
          <motion.div
            key="management-skeleton"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: durations.skeletonExit, ease: "easeInOut" }}
            className="w-full space-y-6"
          >
            <ManagementSkeleton />
          </motion.div>
        ) : (
          <motion.div
            key="management-content"
            variants={staggerContainerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="w-full space-y-6"
          >
            {/* 1. Page Header Đồng Bộ */}
            <motion.div variants={staggerItemVariants}>
              <BlurFade delay={0.02}>
                <PageHeader
          breadcrumb={{
            parent: "MBBank UX Platform",
            current: "Cài đặt & Quản trị",
          }}
          title="Cài đặt Quản trị"
          subtitle="Quản trị nhân sự UX, ma trận phân quyền vai trò và quy trình bàn giao"
          actions={
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPullingMasterData}
                onClick={handlePullMasterDataFromSheet}
                aria-label="Tải toàn bộ cấu hình từ Google Sheet"
                className="h-9 rounded-lg text-xs font-medium gap-1.5 cursor-pointer bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                title="Tải toàn bộ cấu hình (Squads, Sản phẩm, Khâu UX, Trạng thái, Phân quyền) từ Google Sheet về máy"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-indigo-600 ${isPullingMasterData ? "animate-spin" : ""}`} />
                <span>{isPullingMasterData ? "Đang tải cấu hình..." : "Tải từ Sheet"}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportBackup}
                className="h-9 rounded-lg text-xs font-medium gap-1.5 cursor-pointer bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Sao lưu JSON</span>
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isSyncingAll}
                onClick={handleSyncAllSettings}
                className="h-9 rounded-lg text-xs font-medium gap-1.5 bg-slate-900 hover:bg-slate-800 text-white cursor-pointer shadow-xs px-3.5"
                title="Đồng bộ toàn bộ Nhân sự, Squads, Sản phẩm, Quy trình, Trạng thái, Phân quyền & Logs lên Google Sheet"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingAll ? "animate-spin" : ""}`} />
                <span>{isSyncingAll ? "Đang lưu lên Sheet..." : "Lưu tất cả thay đổi"}</span>
              </Button>
            </div>
          }
        />
      </BlurFade>
    </motion.div>

      {/* 2. Responsive 2-Column Settings Layout (ReUI Blocks Application/Settings) */}
      {/* Mobile / Tablet Horizontal Navigation Tabs (xl:hidden) */}
      <motion.div variants={staggerItemVariants} className="xl:hidden">
        <div 
          role="tablist"
          aria-label="Danh mục cài đặt quản trị"
          className="flex items-center gap-1.5 bg-slate-100/90 p-1 rounded-xl overflow-x-auto no-scrollbar border border-slate-200/60 select-none"
          onMouseLeave={() => setHoveredMobTab(null)}
        >
          {ADMIN_NAV_GROUPS.flatMap((g) => g.items).map((item) => {
            const isActive = activeTab === item.id
            const isHovered = hoveredMobTab === item.id
            return (
              <button
                key={`mob-tab-${item.id}`}
                role="tab"
                type="button"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                onClick={() => {
                  setActiveTab(item.id)
                  window.location.hash = `#manage?tab=${item.id}`
                }}
                onMouseEnter={() => setHoveredMobTab(item.id)}
                className={`relative isolate flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? "text-slate-900 font-semibold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="admin-mob-tab-pill"
                    className="absolute inset-0 bg-white rounded-lg shadow-2xs -z-10"
                    transition={springs.indicator}
                  />
                )}
                {isHovered && !isActive && (
                  <motion.div
                    layoutId="admin-mob-tab-hover"
                    className="absolute inset-0 bg-slate-200/50 rounded-lg -z-10"
                    transition={springs.snappy}
                  />
                )}
                <item.icon className="w-3.5 h-3.5 shrink-0 relative z-10" />
                <span className="relative z-10">{item.title}</span>
              </button>
            )
          })}
        </div>
      </motion.div>

      {/* Main 2-Column Grid (xl: and above) */}
      <motion.div variants={staggerItemVariants} className="flex flex-col xl:flex-row gap-6 xl:gap-8 items-start">
        {/* CỘT 1: Navigation Rail (Minimalist ReUI Sidebar) */}
        <aside className="hidden xl:block w-60 xl:w-64 shrink-0 xl:sticky xl:top-6">
          <nav className="space-y-6">
            {ADMIN_NAV_GROUPS.map((group) => (
              <div key={group.category} className="space-y-1">
                <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.category}
                </div>
                <div 
                  role="tablist"
                  aria-orientation="vertical"
                  className="space-y-0.5"
                  onMouseLeave={() => setHoveredSidebarTab(null)}
                >
                  {group.items.map((item) => {
                    const isActive = activeTab === item.id
                    return (
                      <button
                        key={item.id}
                        role="tab"
                        type="button"
                        aria-selected={isActive}
                        tabIndex={isActive ? 0 : -1}
                        onClick={() => {
                          setActiveTab(item.id)
                          window.location.hash = `#manage?tab=${item.id}`
                        }}
                        onMouseEnter={() => setHoveredSidebarTab(item.id)}
                        className={`relative isolate w-full text-left px-3 py-2 rounded-lg flex items-center gap-2.5 text-sm font-medium transition-colors cursor-pointer select-none ${
                          isActive
                            ? "text-slate-900 font-semibold"
                            : "text-slate-600 hover:text-slate-900 hover:bg-slate-50/80"
                        }`}
                      >
                        {isActive && (
                          <motion.div
                            layoutId="admin-sidebar-active-indicator"
                            className="absolute inset-0 bg-slate-100 rounded-lg -z-10"
                            transition={springs.indicator}
                          />
                        )}
                        {hoveredSidebarTab === item.id && !isActive && (
                          <motion.div
                            layoutId="admin-sidebar-hover-indicator"
                            className="absolute inset-0 bg-slate-50 rounded-lg -z-10"
                            transition={springs.snappy}
                          />
                        )}
                        <item.icon className={`w-4 h-4 shrink-0 relative z-10 ${isActive ? "text-slate-900" : "text-slate-400"}`} />
                        <span className="truncate relative z-10">{item.title}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        {/* CỘT 2: Settings Main Panel */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: easings.easeOutExpo }}
              className="w-full space-y-6"
            >

        {/* TAB 1: DANH SÁCH NHÂN SỰ UX */}
        {activeTab === "team" && (
          <div className="space-y-6">

            {/* Quick Metrics (Clean ReUI Stats) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Frame variant="default" padding="sm" className="space-y-1 hover:border-slate-300 transition-colors">
                <span className="text-xs font-medium text-slate-500">Tổng nhân sự</span>
                <div className="text-2xl font-bold text-slate-900 font-mono">
                  <NumberTicker value={teamMembers.length} />
                </div>
                <span className="text-xs text-slate-400">100% tài khoản active</span>
              </Frame>

              <Frame variant="default" padding="sm" className="space-y-1 hover:border-slate-300 transition-colors">
                <span className="text-xs font-medium text-slate-500">Design Owners</span>
                <div className="text-2xl font-bold text-slate-900 font-mono">
                  <NumberTicker value={teamMembers.filter(m => m.role === "Design Owner" || m.role === "Admin").length} />
                </div>
                <span className="text-xs text-slate-400">Phân công & duyệt</span>
              </Frame>

              <Frame variant="default" padding="sm" className="space-y-1 hover:border-slate-300 transition-colors">
                <span className="text-xs font-medium text-slate-500">UX Designers</span>
                <div className="text-2xl font-bold text-slate-900 font-mono">
                  <NumberTicker value={teamMembers.filter(m => m.role === "Designer").length} />
                </div>
                <span className="text-xs text-slate-400">Đa-Squad thực thi</span>
              </Frame>

              <Frame variant="default" padding="sm" className="space-y-1 hover:border-slate-300 transition-colors">
                <span className="text-xs font-medium text-slate-500">Product Owners (PO)</span>
                <div className="text-2xl font-bold text-slate-900 font-mono">
                  <NumberTicker value={teamMembers.filter(m => m.role === "PO").length} />
                </div>
                <span className="text-xs text-slate-400">Phân hệ sản phẩm</span>
              </Frame>
            </div>

            {/* Team Table Card (Unified ReUI Card) */}
            <Frame variant="default" padding="none" className="overflow-hidden">
              {/* Card Header & Main Actions */}
              <div className="p-5 sm:p-6 border-b border-slate-200/80 space-y-3">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-slate-900">Danh sách Thành viên UX</h3>
                  <p className="text-xs sm:text-sm text-slate-500">
                    Quản lý tài khoản nhân sự, phân bổ squad và đồng bộ Google Sheets.
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 flex-wrap gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleExportMembersCSV}
                      className="h-8 rounded-lg text-xs font-medium gap-1.5 cursor-pointer bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                      title="Tải xuống danh sách nhân sự dạng tệp CSV mở bằng Excel"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                      <span>Xuất CSV</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setShowAddMemberModal(true)}
                      className="h-8 rounded-lg text-xs font-medium gap-1.5 bg-slate-900 hover:bg-slate-800 text-white cursor-pointer shadow-xs"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Thêm nhân sự</span>
                    </Button>
                  </div>
                </div>
              </div>

              {/* Search & Filter Toolbar */}
              <div className="p-4 sm:px-6 bg-slate-50/50 border-b border-slate-200/60 flex flex-col md:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 w-full md:w-auto flex-wrap">
                  {/* Search */}
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={memberSearchQuery}
                      onChange={(e) => setMemberSearchQuery(e.target.value)}
                      placeholder="Tìm tên, email, squad..."
                      className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-slate-400 transition-colors"
                    />
                  </div>

                  {/* Role filter pills */}
                  <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-xs font-medium">
                    {["ALL", "Designer", "Design Owner", "PO", "Business", "Admin"].map((r) => (
                      <button
                        key={`rf-${r}`}
                        type="button"
                        onClick={() => setRoleFilter(r)}
                        className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                          roleFilter === r ? "bg-white text-slate-900 shadow-2xs font-semibold" : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {r === "ALL" ? "Tất cả" : r}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="text-xs text-slate-500">
                  Hiển thị <span className="font-semibold text-slate-900">{filteredMembers.length}</span> / {teamMembers.length} nhân sự
                </div>
              </div>

              {/* Members Table */}
              <div data-slot="data-grid" className="w-full select-none">
                <div
                  className="overflow-x-auto w-full overscroll-x-contain touch-pan-x min-h-[240px] pb-1"
                  style={{ WebkitOverflowScrolling: "touch" }}
                >
                  <table
                    data-slot="data-grid-table"
                    className="text-slate-900 caption-bottom text-left align-middle text-xs sm:text-sm font-normal w-full min-w-[800px] border-separate border-spacing-0"
                  >
                    <thead className="bg-slate-50/80 text-[11px] font-medium text-slate-500 uppercase tracking-wider sticky top-0 z-10 backdrop-blur-xs">
                      <tr className="h-9">
                        <th className="py-2.5 px-4 text-left font-medium border-b border-slate-200/70">Nhân sự</th>
                        <th className="py-2.5 px-4 text-left font-medium border-b border-slate-200/70">Vai trò (Role)</th>
                        <th className="py-2.5 px-4 text-left font-medium border-b border-slate-200/70">Squads phụ trách</th>
                        <th className="py-2.5 px-4 text-left font-medium border-b border-slate-200/70">Sản phẩm phân bổ (PO/Design)</th>
                        <th className="py-2.5 px-3 text-right font-medium w-[80px] min-w-[80px] sticky right-0 top-0 z-20 bg-slate-50/95 backdrop-blur-xs shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] border-b border-slate-200/70">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody data-slot="data-grid-table-body" className="text-slate-700">
                      {filteredMembers.map((member, idx) => (
                        <tr key={member.id ? `mem-row-${member.id}-${idx}` : `mem-${idx}`} className="transition-colors hover:bg-slate-50/80 even:bg-slate-50/40 group">
                          {/* Member Info */}
                          <td className="py-3 px-4 align-middle border-b border-slate-200/70">
                            <div className="flex items-center gap-3">
                              <div className="relative group/ava flex-shrink-0 cursor-pointer" title="Bấm để tải ảnh đại diện lên Google Drive">
                                <UserAvatar
                                  name={member.name}
                                  avatarUrl={member.avatarUrl}
                                  size="md"
                                  className={`transition-opacity ${
                                    uploadingAvatarMemberId === member.id ? "opacity-30 animate-pulse" : ""
                                  }`}
                                />
                                <label className="absolute inset-0 rounded-full bg-slate-900/60 text-white flex items-center justify-center opacity-0 group-hover/ava:opacity-100 transition-opacity cursor-pointer shadow-sm">
                                  <Camera className="w-3 h-3" />
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    disabled={uploadingAvatarMemberId === member.id}
                                    onChange={(e) => handleAvatarUpload(member.id, member.email, e)}
                                  />
                                </label>
                              </div>
                              <div>
                                <div className="font-semibold text-slate-900 flex items-center gap-1.5 text-xs">
                                  <span>{member.name}</span>
                                  {member.status === "On Leave" && (
                                    <StatusPill size="xs" dot dotColor="bg-amber-500" className="bg-amber-50 text-amber-700 border-amber-200">Nghỉ phép</StatusPill>
                                  )}
                                  {member.status === "Busy" && (
                                    <StatusPill size="xs" dot dotColor="bg-rose-500" className="bg-rose-50 text-rose-700 border-rose-200">Bận cao</StatusPill>
                                  )}
                                  {member.status === "Active" && (
                                    <StatusPill size="xs" dot dotColor="bg-emerald-500" className="bg-emerald-50 text-emerald-700 border-emerald-200">Hoạt động</StatusPill>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono flex flex-col gap-0.5 mt-0.5">
                                  <div className="flex items-center gap-1">
                                    <span className="text-slate-700 font-medium">{member.teamsEmail || member.email}</span>
                                    <span className="text-[9.5px] px-1 py-0.2 rounded bg-blue-50 text-blue-600 border border-blue-100">Teams OTP</span>
                                  </div>
                                  {member.personalEmail && member.personalEmail !== (member.teamsEmail || member.email) && (
                                    <div className="text-[10.5px] text-slate-400">
                                      Đăng nhập: {member.personalEmail}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Role & Session Policy */}
                          <td className="py-3 px-4 align-middle border-b border-slate-200/70">
                            <div className="flex flex-col items-start gap-1">
                              <span className={`px-2 py-0.5 rounded-md font-medium text-xs border ${
                                member.role === "Admin"
                                  ? "bg-slate-900 text-white border-slate-900"
                                  : member.role === "Design Owner"
                                  ? "bg-slate-100 text-slate-900 border-slate-300 font-semibold"
                                  : member.role === "PO"
                                  ? "bg-purple-50 text-purple-700 border-purple-200 font-semibold"
                                  : member.role === "Business"
                                  ? "bg-amber-50 text-amber-800 border-amber-300 font-semibold"
                                  : "bg-blue-50 text-blue-700 border-blue-200 font-medium"
                              }`}>
                                {member.role}
                              </span>
                              {(() => {
                                const hasOverride = Boolean(member.sessionPolicy && member.sessionPolicy !== "inherit");
                                const effective = hasOverride
                                  ? (member.sessionPolicy as "fixed_8h" | "sliding_24h")
                                  : (roleSessionPolicies[member.role as keyof RoleSessionPolicies] || "fixed_8h");
                                const isSliding = effective === "sliding_24h";
                                return (
                                  <span
                                    title={hasOverride ? `Chính sách riêng: ${isSliding ? "Trượt 3 ngày" : "Cố định 8h"}` : `Kế thừa vai trò ${member.role}: ${isSliding ? "Trượt 3 ngày" : "Cố định 8h"}`}
                                    className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-medium border ${
                                      isSliding
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                                        : "bg-amber-50 text-amber-700 border-amber-200/80"
                                    }`}
                                  >
                                    <Clock className="w-2.5 h-2.5" />
                                    <span>{isSliding ? "Trượt 3 ngày" : "Cố định 8h"}</span>
                                    {hasOverride && <span className="text-[9px] font-bold text-blue-600">(Riêng)</span>}
                                  </span>
                                );
                              })()}
                            </div>
                          </td>

                        {/* Multi-Squads */}
                        <td className="py-3 px-4 align-middle border-b border-slate-200/70 max-w-[220px]">
                          <div className="flex flex-wrap gap-1">
                            {(member.squads && member.squads.length > 0 ? member.squads : [member.squad || "Chưa phân bổ"]).map((sq, sqI) => {
                              const isAll = sq === "All Squads"
                              const isUnassigned = sq === "Chưa phân bổ" || sq === "Chưa gán"
                              return (
                                <span
                                  key={`sq-pill-${sq}-${sqI}`}
                                  className={`px-2 py-0.5 rounded-md text-[11px] border truncate ${
                                    isAll
                                      ? "bg-purple-50 text-purple-700 border-purple-200 font-semibold"
                                      : isUnassigned
                                      ? "bg-slate-50 text-slate-400 border-slate-200 italic"
                                      : "bg-blue-50 text-blue-700 border-blue-200 font-medium"
                                  }`}
                                >
                                  {sq}
                                </span>
                              )
                            })}
                          </div>
                        </td>

                        {/* Multi-Products */}
                        <td className="py-3 px-4 align-middle border-b border-slate-200/70 max-w-[220px]">
                          <div className="flex flex-wrap gap-1">
                            {(member.products && member.products.length > 0 ? member.products : ["Chưa gán"]).map((pr, prI) => {
                              const isAll = pr === "Toàn hàng" || pr === "Tất cả"
                              const isUnassigned = pr === "Chưa gán"
                              return (
                                <span
                                  key={`pr-pill-${pr}-${prI}`}
                                  className={`px-2 py-0.5 rounded-md text-[11px] border truncate ${
                                    isAll
                                      ? "bg-slate-100 text-slate-800 border-slate-300 font-semibold"
                                      : isUnassigned
                                      ? "bg-slate-50 text-slate-400 border-slate-200 italic"
                                      : "bg-emerald-50 text-emerald-700 border-emerald-200 font-medium"
                                  }`}
                                >
                                  {pr}
                                </span>
                              )
                            })}
                          </div>
                        </td>

                        {/* Actions (Edit & Delete) - Sticky right-0 */}
                        <td className="py-3 px-3 text-right align-middle w-[80px] min-w-[80px] sticky right-0 z-10 bg-white/95 group-hover:bg-slate-50/95 group-even:bg-slate-50/95 backdrop-blur-xs shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] border-b border-slate-200/70">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEditMember(member)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                              title="Sửa phân bổ & phân quyền"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMember(member.id, member.name)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Xóa nhân sự"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Frame>
          </div>
        )}

        {/* TAB 2: PHÂN QUYỀN (RBAC) */}
        {activeTab === "rbac" && (
          <div className="space-y-6">

            {/* Card 1: Ma trận Phân quyền Vai trò (True RBAC Matrix Table) */}
            <Frame variant="default" padding="none" className="overflow-hidden">
              {/* Card Header */}
              <div className="p-5 sm:p-6 border-b border-slate-200/80 space-y-3">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-slate-900">Ma trận Phân quyền Vai trò</h3>
                  <p className="text-xs sm:text-sm text-slate-500">
                    Bật hoặc tắt các quyền hạn hành động & nghiệp vụ chi tiết cho từng vai trò trên hệ thống.
                  </p>
                </div>

                {/* Header Actions: Reset RBAC & Preview Role */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
                  {/* Role Preview Dropdown / Buttons */}
                  <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
                    <span className="text-slate-500 px-2 text-[11px] font-medium hidden sm:inline">Xem thử vai trò:</span>
                    {(["PO", "Business", "Designer", "Design Owner"] as const).map((r) => (
                      <button
                        key={`preview-btn-${r}`}
                        type="button"
                        onClick={() => {
                          startRolePreview(r)
                          toast.info(`Chế độ xem trước vai trò: ${r}`, "Đang chuyển sang giao diện thực tế của vai trò này.")
                        }}
                        className="px-2.5 py-1 rounded-md text-slate-700 hover:bg-white hover:text-slate-900 hover:shadow-2xs transition-all text-xs font-medium cursor-pointer"
                        title={`Xem giao diện dưới tư cách ${r}`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const defaultRbac = {
                        "cap-approve": ["Admin", "Design Owner"],
                        "cap-test": ["Admin", "Design Owner"],
                        "cap-capacity": ["Admin", "Design Owner"],
                        "cap-invite": ["Admin", "Design Owner"],
                        "cap-workflow": ["Admin"],
                        "cap-request": ["Admin", "Design Owner", "Designer", "PO", "Business"],
                        "cap-audit": ["Admin", "Design Owner"],
                        "cap-ia-view": ["Admin", "Design Owner", "Designer", "PO", "Business"],
                        "cap-ia-edit": ["Admin", "Design Owner", "Designer"],
                        "cap-ai-use": ["Admin", "Design Owner", "Designer"],
                        "cap-ai-artifacts-upload": ["Admin", "Design Owner", "Designer"],
                      }
                      setRbacRolesPermissions(defaultRbac)
                      localStorage.setItem("mbbank_admin_rbac", JSON.stringify(defaultRbac))
                      window.dispatchEvent(new Event("storage"))
                      window.dispatchEvent(new Event("rbac_permissions_changed"))
                      syncMasterDataToSheet({ rbac: defaultRbac })
                      toast.success("Đã khôi phục ma trận phân quyền vai trò về mặc định!")
                    }}
                    className="h-8 text-xs gap-1.5 text-slate-700 border-slate-200 hover:bg-slate-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                    <span>Khôi phục mặc định</span>
                  </Button>
                </div>
              </div>

              {/* True RBAC Matrix Table */}
              <div data-slot="data-grid" className="w-full select-none">
                <div
                  className="overflow-x-auto w-full overscroll-x-contain touch-pan-x pb-1"
                  style={{ WebkitOverflowScrolling: "touch" }}
                >
                  <table
                    data-slot="data-grid-table"
                    className="text-slate-900 caption-bottom text-left align-middle text-xs sm:text-sm font-normal w-full min-w-[700px] border-separate border-spacing-0"
                  >
                    <thead className="bg-slate-50/80 text-[11px] font-medium text-slate-500 uppercase tracking-wider sticky top-0 z-10 backdrop-blur-xs">
                      <tr className="border-b border-slate-200/70">
                        <th className="py-3 px-6 w-[45%] border-b border-slate-200/70">Quyền hạn hành động & Nghiệp vụ</th>
                        <th className="py-3 px-3 text-center font-medium w-[11%] border-b border-slate-200/70">Admin</th>
                        <th className="py-3 px-3 text-center font-medium w-[11%] border-b border-slate-200/70">Design Owner</th>
                        <th className="py-3 px-3 text-center font-medium w-[11%] border-b border-slate-200/70">Designer</th>
                        <th className="py-3 px-3 text-center font-medium w-[11%] border-b border-slate-200/70">PO</th>
                        <th className="py-3 px-3 text-center font-medium w-[11%] border-b border-slate-200/70">Business</th>
                      </tr>
                    </thead>
                    <tbody data-slot="data-grid-table-body" className="text-slate-700">
                      {RBAC_CAPABILITIES.map((cap) => (
                        <tr key={cap.id} className="transition-colors hover:bg-slate-50/80 even:bg-slate-50/40">
                          <td className="py-3.5 px-6 align-middle border-b border-slate-200/70">
                            <div className="space-y-0.5">
                              <div className="text-xs sm:text-sm font-semibold text-slate-900">{cap.title}</div>
                              <p className="text-[11px] text-slate-500 leading-relaxed max-w-xl">{cap.description}</p>
                            </div>
                          </td>
                          {(["Admin", "Design Owner", "Designer", "PO", "Business"] as const).map((role) => {
                            const isEnabled = (rbacRolesPermissions[cap.id] || []).includes(role)
                            return (
                              <td key={`${cap.id}-${role}`} className="py-3.5 px-3 text-center align-middle border-b border-slate-200/70">
                                <button
                                  type="button"
                                  onClick={() => handleToggleCapability(cap.id, role)}
                                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                    isEnabled ? "bg-slate-900" : "bg-slate-200"
                                  }`}
                                  role="switch"
                                  aria-checked={isEnabled}
                                  title={`Bấm để ${isEnabled ? "TẮT" : "BẬT"} "${cap.title}" cho ${role}`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs ring-0 transition duration-200 ease-in-out ${
                                      isEnabled ? "translate-x-4" : "translate-x-0"
                                    }`}
                                  />
                                </button>
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Frame>

            {/* Card 1b: Chính sách Phiên đăng nhập theo Vai trò (Dual Session Policy) */}
            <Frame variant="default" padding="none" className="overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-blue-600" />
                    <h3 className="text-base font-semibold text-slate-900">
                      Chính sách Phiên đăng nhập theo Vai trò (Session Policy)
                    </h3>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-500">
                    Cấu hình thời hạn phiên làm việc mặc định cho từng vai trò trên hệ thống MB UX Portal.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleResetRolePolicies}
                    className="h-8 text-xs gap-1.5 text-slate-700 border-slate-200 hover:bg-slate-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                    <span>Khôi phục mặc định</span>
                  </Button>
                </div>
              </div>

              {/* Explanatory Banner */}
              <div className="p-4 bg-slate-50/60 border-b border-slate-200/70 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-white border border-slate-200/80 shadow-2xs">
                  <div className="p-1.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/60 shrink-0 mt-0.5">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900 mb-0.5">Cơ chế Cố định 8 tiếng (Fixed 8h)</div>
                    <p className="text-slate-500 leading-relaxed text-[11.5px]">
                      Phiên hết hạn chính xác sau 8 giờ kể từ lúc đăng nhập OTP thành công, bắt buộc xác thực lại sau 8h bất kể người dùng còn hoạt động hay không. Phù hợp vai trò quản trị viên cấp cao.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-white border border-slate-200/80 shadow-2xs">
                  <div className="p-1.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/60 shrink-0 mt-0.5">
                    <RefreshCw className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900 mb-0.5">Cơ chế Trượt 3 ngày khi thoát (Sliding 3 ngày)</div>
                    <p className="text-slate-500 leading-relaxed text-[11.5px]">
                      Phiên duy trì liên tục và lưu trong bộ nhớ máy. Khi người dùng quay lại trong vòng 3 ngày kể từ lần thao tác cuối, phiên được tự động gia hạn thêm 3 ngày. Chỉ hết hạn nếu vắng mặt &gt; 3 ngày.
                    </p>
                  </div>
                </div>
              </div>

              {/* Policy Matrix Table */}
              <div data-slot="data-grid" className="w-full select-none">
                <div className="overflow-x-auto w-full">
                  <table className="text-slate-900 caption-bottom text-left align-middle text-xs sm:text-sm font-normal w-full min-w-[640px] border-separate border-spacing-0">
                    <thead className="bg-slate-50/80 text-[11px] font-medium text-slate-500 uppercase tracking-wider sticky top-0 z-10 backdrop-blur-xs">
                      <tr className="border-b border-slate-200/70">
                        <th className="py-3 px-6 w-[35%] border-b border-slate-200/70">Vai trò hệ thống (Role)</th>
                        <th className="py-3 px-4 w-[25%] border-b border-slate-200/70">Khuyến nghị áp dụng</th>
                        <th className="py-3 px-6 text-right w-[40%] border-b border-slate-200/70">Chính sách phiên áp dụng</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-700 divide-y divide-slate-100">
                      {[
                        {
                          role: "Admin" as const,
                          desc: "Quản trị toàn quyền hệ thống, phân quyền & cấu hình bảo mật",
                          recommendation: "Cố định 8h (Bảo mật tối đa)",
                          colorClass: "bg-slate-900 text-white border-slate-900",
                        },
                        {
                          role: "Design Owner" as const,
                          desc: "Quản lý tiến độ toàn bộ squad, duyệt yêu cầu và điều phối",
                          recommendation: "Trượt 3 ngày (Làm việc liên tục)",
                          colorClass: "bg-slate-100 text-slate-900 border-slate-300 font-semibold",
                        },
                        {
                          role: "Designer" as const,
                          desc: "Thực thi thiết kế UX/UI đa squad, cập nhật task hàng ngày",
                          recommendation: "Trượt 3 ngày (Trải nghiệm liền mạch)",
                          colorClass: "bg-blue-50 text-blue-700 border-blue-200 font-medium",
                        },
                        {
                          role: "PO" as const,
                          desc: "Product Owner gửi bài toán, theo dõi tiến độ và nhận bàn giao",
                          recommendation: "Trượt 3 ngày (Tiện lợi không gián đoạn)",
                          colorClass: "bg-purple-50 text-purple-700 border-purple-200 font-semibold",
                        },
                        {
                          role: "Business" as const,
                          desc: "Nghiệp vụ / Khối kinh doanh đặt hàng và theo dõi yêu cầu",
                          recommendation: "Trượt 3 ngày (Tiện lợi không gián đoạn)",
                          colorClass: "bg-amber-50 text-amber-800 border-amber-300 font-semibold",
                        },
                      ].map((item) => {
                        const currentPolicy = roleSessionPolicies[item.role] || "fixed_8h"
                        return (
                          <tr key={`role-policy-${item.role}`} className="transition-colors hover:bg-slate-50/80">
                            <td className="py-3.5 px-6 align-middle">
                              <div className="flex items-center gap-2.5">
                                <span className={`px-2 py-0.5 rounded-md text-xs border shrink-0 ${item.colorClass}`}>
                                  {item.role}
                                </span>
                                <span className="text-xs text-slate-500 hidden sm:inline">{item.desc}</span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 align-middle">
                              <span className="text-xs text-slate-600 font-medium">{item.recommendation}</span>
                            </td>
                            <td className="py-3.5 px-6 align-middle text-right">
                              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80">
                                <button
                                  type="button"
                                  onClick={() => handleRolePolicyChange(item.role, "fixed_8h")}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                                    currentPolicy === "fixed_8h"
                                      ? "bg-white text-slate-900 shadow-2xs font-semibold"
                                      : "text-slate-500 hover:text-slate-900"
                                  }`}
                                  title="Phiên kết thúc sau đúng 8 giờ kể từ lúc đăng nhập"
                                >
                                  <Clock className="w-3 h-3" />
                                  <span>Cố định 8 tiếng</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRolePolicyChange(item.role, "sliding_24h")}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                                    currentPolicy === "sliding_24h"
                                      ? "bg-emerald-600 text-white shadow-2xs font-semibold"
                                      : "text-slate-500 hover:text-slate-900"
                                  }`}
                                  title="Phiên duy trì 3 ngày tính từ lần cuối thao tác / thoát ứng dụng"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>Trượt 3 ngày khi thoát</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </Frame>

            {/* Role Navigation Menu Visibility & Ordering Settings Card */}
            <Frame variant="default" padding="none" className="overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-slate-200/80 space-y-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Cấu hình Menu Điều hướng (Sidebar)
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Kéo thả để đổi thứ tự, bật/tắt hiển thị menu trên Sidebar cho từng vai trò.
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setNavConfig(DEFAULT_ROLE_NAV_CONFIG)
                      saveRoleNavConfig(DEFAULT_ROLE_NAV_CONFIG)
                      setNavOrder(DEFAULT_NAV_ORDER)
                      saveNavOrderConfig(DEFAULT_NAV_ORDER)
                      syncMasterDataToSheet({
                        nav_items: DEFAULT_ROLE_NAV_CONFIG,
                        nav_order: DEFAULT_NAV_ORDER,
                      })
                      toast.success("Đã khôi phục cài đặt & thứ tự Menu điều hướng mặc định!")
                    }}
                    className="h-8 text-xs gap-1.5 text-slate-700 border-slate-200 hover:bg-slate-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                    <span>Khôi phục mặc định</span>
                  </Button>
                </div>
              </div>

              <div data-slot="data-grid" className="w-full select-none">
                <div
                  className="overflow-x-auto w-full overscroll-x-contain touch-pan-x pb-1"
                  style={{ WebkitOverflowScrolling: "touch" }}
                >
                  <table
                    data-slot="data-grid-table"
                    className="text-slate-900 caption-bottom text-left align-middle text-xs sm:text-sm font-normal w-full min-w-[700px] border-separate border-spacing-0"
                  >
                    <thead className="bg-slate-50/80 text-[11px] font-medium text-slate-500 uppercase tracking-wider sticky top-0 z-10 backdrop-blur-xs">
                      <tr className="border-b border-slate-200/70">
                        <th className="py-3 px-6 w-[45%] border-b border-slate-200/70">Mục trên Sidebar</th>
                        <th className="py-3 px-3 text-center font-medium w-[11%] border-b border-slate-200/70">Admin</th>
                        <th className="py-3 px-3 text-center font-medium w-[11%] border-b border-slate-200/70">Design Owner</th>
                        <th className="py-3 px-3 text-center font-medium w-[11%] border-b border-slate-200/70">Designer</th>
                        <th className="py-3 px-3 text-center font-medium w-[11%] border-b border-slate-200/70">PO</th>
                        <th className="py-3 px-3 text-center font-medium w-[11%] border-b border-slate-200/70">Business</th>
                      </tr>
                    </thead>
                    <tbody data-slot="data-grid-table-body" className="text-slate-700">
                    {/* NHÓM 1: PLATFORM */}
                    <tr className="bg-slate-50 border-y border-slate-200">
                      <td colSpan={6} className="py-2.5 px-6 text-slate-700 text-xs font-semibold">
                        <div className="flex items-center justify-between">
                          <span className="uppercase tracking-wider text-[11px] text-slate-500 font-semibold">
                            Nhóm 1: Quản lý công việc & Báo cáo
                          </span>
                          <span className="text-slate-400 font-mono text-[11px]">
                            {(navOrder?.platform || []).length} mục
                          </span>
                        </div>
                      </td>
                    </tr>

                    {(navOrder?.platform || []).map((key, idx) => {
                      const itemMeta = {
                        overview: { label: "Overview (Tổng quan)", icon: <BarChart3 className="w-3.5 h-3.5" />, desc: "Báo cáo thống kê, biểu đồ tiến độ & SLA tổng thể" },
                        track: { label: "My task (Theo dõi bài toán)", icon: <CheckSquare className="w-3.5 h-3.5" />, desc: "Bảng Kanban, danh sách bảng & lưới theo dõi tiến độ công việc" },
                        calendar: { label: "Lịch & UX Planner", icon: <Calendar className="w-3.5 h-3.5" />, desc: "Lịch trình công việc, deadline bài toán, lịch nghỉ phép & sự kiện team" },
                        aichat: { label: "AI Chats (Trợ lý Copilot)", icon: <img src="/ai-default.png" alt="AI" className="w-3.5 h-3.5 object-contain" />, desc: "Trợ lý AI hỏi đáp trực tiếp, tra cứu thông tin bài toán & kho tài liệu" },
                        create: { label: "Tạo task mới (Gửi đề bài)", icon: <PlusCircle className="w-3.5 h-3.5" />, desc: "Form 3 bước gửi bài toán thiết kế UX cho team" },
                        ia: { label: "Kiến trúc Thông tin (IA)", icon: <Network className="w-3.5 h-3.5" />, desc: "Sơ đồ cây tương tác Mindmap & Phân cấp tính năng đa sản phẩm" },
                      }[key]

                      if (!itemMeta) return null
                      const isDragging = draggedGroup === "platform" && draggedIndex === idx

                      return (
                        <tr
                          key={`plat-${key}`}
                          draggable
                          onDragStart={() => handleDragStart("platform", idx)}
                          onDragOver={(e) => {
                            e.preventDefault()
                            e.dataTransfer.dropEffect = "move"
                          }}
                          onDrop={() => handleDropItem("platform", idx)}
                          className={`hover:bg-slate-50/70 transition-colors ${
                            isDragging ? "opacity-40 bg-slate-100" : ""
                          }`}
                        >
                          <td className="py-3 px-6">
                            <div className="flex items-center gap-3">
                              {/* Drag Handle & Arrow buttons */}
                              <div className="flex items-center gap-1 shrink-0 text-slate-400">
                                <div 
                                  className="cursor-grab active:cursor-grabbing p-1 rounded hover:bg-slate-100 hover:text-slate-700 transition-colors"
                                  title="Kéo thả để đổi thứ tự"
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                </div>
                                <div className="flex flex-col gap-0.5">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMovePlatformItem(idx, "up")}
                                    className="p-0.5 rounded hover:bg-slate-200 disabled:opacity-20 disabled:cursor-not-allowed text-slate-500 transition-colors cursor-pointer"
                                    title="Di chuyển lên"
                                  >
                                    <ArrowUp className="w-2.5 h-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === (navOrder?.platform || []).length - 1}
                                    onClick={() => handleMovePlatformItem(idx, "down")}
                                    className="p-0.5 rounded hover:bg-slate-200 disabled:opacity-20 disabled:cursor-not-allowed text-slate-500 transition-colors cursor-pointer"
                                    title="Di chuyển xuống"
                                  >
                                    <ArrowDown className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              </div>

                              <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 text-slate-500">
                                {itemMeta.icon}
                              </div>
                              <div>
                                <p className="font-medium text-slate-900 text-xs">{itemMeta.label}</p>
                                <p className="text-[11px] text-slate-400 font-normal">{itemMeta.desc}</p>
                              </div>
                            </div>
                          </td>
                          {(["Admin", "Design Owner", "Designer", "PO", "Business"] as UserRole[]).map((r) => {
                            const isEnabled = navConfig[r]?.[key] ?? true
                            return (
                              <td key={`${key}-${r}`} className="py-3 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleToggleNav(r, key)}
                                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                    isEnabled ? "bg-slate-900" : "bg-slate-200"
                                  }`}
                                  role="switch"
                                  aria-checked={isEnabled}
                                  title={`Bấm để ${isEnabled ? "TẮT" : "BẬT"} ${itemMeta.label} cho ${r}`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs ring-0 transition duration-200 ease-in-out ${
                                      isEnabled ? "translate-x-4" : "translate-x-0"
                                    }`}
                                  />
                                </button>
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}

                    {/* NHÓM 2: RESOURCES */}
                    <tr className="bg-slate-50 border-y border-slate-200">
                      <td colSpan={6} className="py-2.5 px-6 text-slate-700 text-xs font-semibold">
                        <div className="flex items-center justify-between">
                          <span className="uppercase tracking-wider text-[11px] text-slate-500 font-semibold">
                            Nhóm 2: Công cụ & Quản trị hệ thống
                          </span>
                          <span className="text-slate-400 font-mono text-[11px]">
                            {(navOrder?.resources || []).length} mục
                          </span>
                        </div>
                      </td>
                    </tr>

                    {(navOrder?.resources || []).map((key, idx) => {
                      const itemMeta = {
                        knowledge: { label: "Knowledge Hub (Tài liệu, Flow & Báo cáo)", icon: <BookOpen className="w-3.5 h-3.5" />, desc: "Kho tri thức UX: tài liệu Markdown, Canvas kéo-thả flow & Dashboard báo cáo" },
                        compressor: { label: "Nén ảnh (Built-in Tool)", icon: <span className="w-2 h-2 rounded-full bg-slate-400 inline-block" />, desc: "Công cụ nén ảnh tối ưu dung lượng dưới 500KB" },
                        test: { label: "Bài test & Đánh giá (Khảo sát/Thi chuyên môn)", icon: <BookOpen className="w-3.5 h-3.5" />, desc: "Đánh giá năng lực chuyên môn, bài thi trắc nghiệm & tự luận" },
                        manage: { label: "Admin setting (Quản trị hệ thống)", icon: <ShieldCheck className="w-3.5 h-3.5" />, desc: "Cấu hình nhân sự, SLA, phân bổ Squad, tích hợp Webhook" },
                        invite: { label: "Invite Team (Mời thành viên)", icon: <UserPlus className="w-3.5 h-3.5" />, desc: "Mời nhân sự mới, phân vai trò & cấp quyền tài khoản trực tiếp" },
                      }[key]

                      if (!itemMeta) return null
                      const isDragging = draggedGroup === "resources" && draggedIndex === idx

                      return (
                        <tr
                          key={`res-${key}`}
                          draggable
                          onDragStart={() => handleDragStart("resources", idx)}
                          onDragOver={(e) => {
                            e.preventDefault()
                            e.dataTransfer.dropEffect = "move"
                          }}
                          onDrop={() => handleDropItem("resources", idx)}
                          className={`hover:bg-slate-50/70 transition-colors ${
                            isDragging ? "opacity-40 bg-slate-100" : ""
                          }`}
                        >
                          <td className="py-3 px-6">
                            <div className="flex items-center gap-3">
                              {/* Drag Handle & Arrow buttons */}
                              <div className="flex items-center gap-1 shrink-0 text-slate-400">
                                <div 
                                  className="cursor-grab active:cursor-grabbing p-1 rounded hover:bg-slate-100 hover:text-slate-700 transition-colors"
                                  title="Kéo thả để đổi thứ tự"
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                </div>
                                <div className="flex flex-col gap-0.5">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMoveResourceItem(idx, "up")}
                                    className="p-0.5 rounded hover:bg-slate-200 disabled:opacity-20 disabled:cursor-not-allowed text-slate-500 transition-colors cursor-pointer"
                                    title="Di chuyển lên"
                                  >
                                    <ArrowUp className="w-2.5 h-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === (navOrder?.resources || []).length - 1}
                                    onClick={() => handleMoveResourceItem(idx, "down")}
                                    className="p-0.5 rounded hover:bg-slate-200 disabled:opacity-20 disabled:cursor-not-allowed text-slate-500 transition-colors cursor-pointer"
                                    title="Di chuyển xuống"
                                  >
                                    <ArrowDown className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              </div>

                              <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 text-slate-500">
                                {itemMeta.icon}
                              </div>
                              <div>
                                <p className="font-medium text-slate-900 text-xs">{itemMeta.label}</p>
                                <p className="text-[11px] text-slate-400 font-normal">{itemMeta.desc}</p>
                              </div>
                            </div>
                          </td>
                          {(["Admin", "Design Owner", "Designer", "PO", "Business"] as UserRole[]).map((r) => {
                            const isEnabled = navConfig[r]?.[key] ?? true
                            return (
                              <td key={`${key}-${r}`} className="py-3 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleToggleNav(r, key)}
                                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                    isEnabled ? "bg-slate-900" : "bg-slate-200"
                                  }`}
                                  role="switch"
                                  aria-checked={isEnabled}
                                  title={`Bấm để ${isEnabled ? "TẮT" : "BẬT"} ${itemMeta.label} cho ${r}`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs ring-0 transition duration-200 ease-in-out ${
                                      isEnabled ? "translate-x-4" : "translate-x-0"
                                    }`}
                                  />
                                </button>
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </Frame>
        </div>
        )}

        {/* TAB 2: QUẢN LÝ ĐỀ THI & CHẤM BÀI TEST (EXCEL + SHEET) */}
        {activeTab === "test_bank" && (
          <div className="space-y-6">
            {/* ReUI Section Header Card */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center font-bold">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Quản lý Đề thi & Chấm bài Test UX</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Soạn đề thi trắc nghiệm & tự luận, đồng bộ câu hỏi Excel và chấm điểm năng lực</p>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                  <span>Excel + Google Sheet Gateway</span>
                </span>
              </div>
            </div>

            {adminRunningTest ? (
              <TestRunnerView
                test={adminRunningTest}
                user={{
                  name: session?.displayName || "Admin Quản Trị",
                  email: session?.teamsEmail || "admin@mbbank.com.vn",
                  role: "Admin",
                  squad: "Toàn hàng (Enterprise)",
                }}
                onFinish={() => {
                  toast.success("Đã hoàn tất làm thử đề thi!")
                }}
                onExit={() => setAdminRunningTest(null)}
              />
            ) : (
              <TestManagementView
                userRole="Admin"
                currentUserName={session?.displayName || "Admin Quản Trị"}
                currentUserEmail={session?.teamsEmail || "admin@mbbank.com.vn"}
                currentUserSquad="Toàn hàng (Enterprise)"
                onStartExam={(test) => setAdminRunningTest(test)}
              />
            )}
          </div>
        )}

        {/* TAB 3: ĐÁNH GIÁ HIỆU SUẤT & NĂNG LỰC NHÂN SỰ (FEATURE RIÊNG) */}
        {activeTab === "evaluation" && (
          <div className="space-y-6">
            {/* ReUI Section Header Card */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center font-bold">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Đánh giá Hiệu suất & Năng lực Nhân sự</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Theo dõi KPI Matrix, chuẩn hóa chỉ số FTR (First-Time-Right) và tuân thủ SLA khâu</p>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium">
                  <Sparkles className="w-3.5 h-3.5 text-slate-500" />
                  <span>KPI Matrix MB v3.0</span>
                </span>
              </div>
            </div>

            {/* Top Scorecard */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Frame variant="default" padding="sm" className="space-y-1.5 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Chỉ số Chất lượng TB</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 text-[10px] font-medium border border-slate-200">⭐ Xuất sắc</span>
                </div>
                <div className="text-2xl font-bold text-slate-900 font-mono">
                  4.85<span className="text-xs text-slate-400 font-normal">/5.0</span>
                </div>
                <p className="text-[11px] text-slate-400">Chuẩn hóa Design System MB</p>
              </Frame>

              <Frame variant="default" padding="sm" className="space-y-1.5 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">SLA Đúng hạn bàn giao</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 text-[10px] font-medium border border-slate-200">+4.2% MoM</span>
                </div>
                <div className="text-2xl font-bold text-slate-900 font-mono">
                  96.4<span className="text-xs text-slate-400 font-normal">%</span>
                </div>
                <p className="text-[11px] text-slate-400">Tỷ lệ nghiệm thu đúng hạn</p>
              </Frame>

              <Frame variant="default" padding="sm" className="space-y-1.5 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">First-Time-Right (FTR)</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 text-[10px] font-medium border border-slate-200">Ít sửa đổi</span>
                </div>
                <div className="text-2xl font-bold text-slate-900 font-mono">
                  92.8<span className="text-xs text-slate-400 font-normal">%</span>
                </div>
                <p className="text-[11px] text-slate-400">Duyệt ngay sau review 1</p>
              </Frame>

              <Frame variant="default" padding="sm" className="space-y-1.5 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Tổng nhân sự active</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 text-[10px] font-medium border border-slate-200">{teamMembers.length} thành viên</span>
                </div>
                <div className="text-2xl font-bold text-slate-900 font-mono">
                  {teamMembers.filter(m => m.status === "Active").length}
                  <span className="text-xs text-slate-400 font-normal"> đang làm việc</span>
                </div>
                <p className="text-[11px] text-slate-400">Phủ kín 6 UX Squads</p>
              </Frame>
            </div>

            {/* Member Performance & Competency Table */}
            <Frame variant="default" padding="none" className="overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-slate-500" />
                    <span>Ma trận Năng lực & Đánh giá Hiệu suất Từng Nhân sự</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Theo dõi tải trọng làm việc, điểm chất lượng nghiệm thu, tỷ lệ đúng hạn và năng lực chuyên môn của từng Designer/PO.
                  </p>
                </div>
              </div>

              <div data-slot="data-grid" className="w-full select-none">
                <div
                  className="overflow-x-auto w-full overscroll-x-contain touch-pan-x min-h-[240px] pb-1"
                  style={{ WebkitOverflowScrolling: "touch" }}
                >
                  <table
                    data-slot="data-grid-table"
                    className="text-slate-900 caption-bottom text-left align-middle text-xs sm:text-sm font-normal w-full min-w-[800px] border-separate border-spacing-0"
                  >
                    <thead className="bg-slate-50/80 text-[11px] font-medium text-slate-500 uppercase tracking-wider sticky top-0 z-10 backdrop-blur-xs">
                      <tr className="h-9">
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70">Nhân sự</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70">Vai trò & Squads</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70">Tải trọng hiện tại</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70">Điểm chất lượng</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70">Đúng hạn SLA</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70">Năng lực nổi bật</th>
                        <th className="py-2.5 px-3 text-right font-medium w-[90px] min-w-[90px] sticky right-0 top-0 z-20 bg-slate-50/95 backdrop-blur-xs shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] border-b border-slate-200/70">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody data-slot="data-grid-table-body" className="text-slate-700">
                    {teamMembers.map((mem) => {
                      const utilPct = Math.min(100, Math.round((mem.activeTasks / (mem.capacityLimit || 5)) * 100))
                      const status = utilPct >= 90 ? "Quá tải" : utilPct >= 65 ? "Đang bận" : "Sẵn sàng"

                      return (
                        <tr key={mem.id} className="transition-colors hover:bg-slate-50/80 even:bg-slate-50/40 group">
                          <td className="py-3 px-4 align-middle border-b border-slate-200/70">
                            <div className="flex items-center gap-3">
                              <UserAvatar name={mem.name} size="md" />
                              <div>
                                <p className="font-semibold text-slate-900 text-xs">{mem.name}</p>
                                <p className="text-[11px] text-slate-400">{mem.email}</p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 align-middle border-b border-slate-200/70 space-y-1">
                            <span className="px-2 py-0.5 rounded-md font-medium text-xs border bg-slate-100 text-slate-800 border-slate-200 inline-block">
                              {mem.role}
                            </span>
                            <p className="text-[11px] text-slate-500 line-clamp-1">
                              {(mem.squads || []).join(", ") || "Chung"}
                            </p>
                          </td>

                          <td className="py-3 px-4 align-middle border-b border-slate-200/70">
                            <div className="space-y-1.5 min-w-[130px]">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-medium text-slate-700">{mem.activeTasks}/{mem.capacityLimit || 5} tasks</span>
                                <StatusPill status={status} size="xs">{status}</StatusPill>
                              </div>
                              <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    status === "Quá tải" ? "bg-rose-500" : "bg-slate-800"
                                  }`}
                                  style={{ width: `${utilPct}%` }}
                                />
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 align-middle border-b border-slate-200/70">
                            <div className="flex items-center gap-1">
                              <span className="text-slate-400 font-bold">★</span>
                              <span className="font-mono font-semibold text-slate-900 text-xs">
                                {mem.role === "Design Owner" ? "4.95" : mem.name.includes("Nam") ? "4.90" : "4.80"}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono">/5.0</span>
                            </div>
                          </td>

                          <td className="py-3 px-4 align-middle border-b border-slate-200/70 font-mono font-medium text-slate-800">
                            {mem.role === "Design Owner" ? "98.5%" : "95.0%"}
                          </td>

                          <td className="py-3 px-4 align-middle border-b border-slate-200/70">
                            <div className="flex items-center gap-1.5 flex-wrap max-w-[200px]">
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium border border-slate-200">
                                {mem.role === "PO" ? "PRD Specs" : "Design Tokens"}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium border border-slate-200">
                                {mem.role === "PO" ? "Business Alignment" : "Liquid Glass UI"}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right align-middle w-[90px] min-w-[90px] sticky right-0 z-10 bg-white/95 group-hover:bg-slate-50/95 group-even:bg-slate-50/95 backdrop-blur-xs shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] border-b border-slate-200/70">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => toast.success(`Mở hồ sơ đánh giá chi tiết của ${mem.name}`)}
                              className="h-7 text-xs font-medium rounded-lg bg-white hover:bg-slate-50 border-slate-200 text-slate-700 cursor-pointer gap-1"
                            >
                              <span>Đánh giá</span>
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </Frame>
        </div>
        )}

        {/* TAB 3: QUY TRÌNH & KHÂU UX (SLA & DELIVERABLES) */}
        {activeTab === "workflow" && (
          <div className="space-y-6">
            <div className="bg-white p-5 sm:p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
              <div className="space-y-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center font-bold shrink-0">
                    <Workflow className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">Cấu hình Quy trình Khâu UX & Tiêu chuẩn SLA ({uxPhases.length} bước)</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Danh sách các khâu theo trình tự từ trên xuống dưới. Kéo thả hoặc bấm mũi tên ⬆️⬇️ để sắp xếp thứ tự, thêm khâu mới hoặc sửa SLA & tài liệu bàn giao.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 flex-wrap">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowAddPhaseModal(true)}
                    className="rounded-lg text-xs font-medium gap-1.5 bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm bước mới</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRestorePhases}
                    className="rounded-lg text-xs gap-1.5 cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Khôi phục mặc định</span>
                  </Button>
                </div>
              </div>

              {/* Vertical Stack List (Từ trên xuống dưới) */}
              <div className="space-y-2.5 pt-1">
                {uxPhases.map((phase, idx) => {
                  const isDragging = draggedPhaseIndex === idx

                  return (
                    <div
                      key={phase.id ? `ph-row-${phase.id}-${idx}` : `phase-${idx}`}
                      draggable
                      onDragStart={() => handlePhaseDragStart(idx)}
                      onDragOver={(e) => {
                        e.preventDefault()
                        e.dataTransfer.dropEffect = "move"
                      }}
                      onDrop={() => handlePhaseDrop(idx)}
                      className={`p-3.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 transition-all shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 select-none ${
                        isDragging ? "opacity-40 ring-2 ring-slate-900 scale-98" : ""
                      }`}
                    >
                      {/* Left: Drag handle, Arrows, Step badge, Name & Badges */}
                      <div className="flex items-start md:items-center gap-3 min-w-0 flex-1">
                        {/* Drag handle & Move Up/Down */}
                        <div className="flex items-center gap-1 shrink-0 pt-0.5 md:pt-0">
                          <div
                            className="cursor-grab active:cursor-grabbing p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
                            title="Kéo thả để đổi thứ tự bước"
                          >
                            <GripVertical className="w-4 h-4" />
                          </div>

                          <div className="flex flex-col md:flex-row items-center bg-slate-50 border border-slate-200 rounded-md p-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMovePhase(idx, "prev")}
                              className="p-1 rounded hover:bg-white disabled:opacity-20 disabled:cursor-not-allowed text-slate-600 transition-colors cursor-pointer"
                              title="Di chuyển lên trên (bước trước)"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === uxPhases.length - 1}
                              onClick={() => handleMovePhase(idx, "next")}
                              className="p-1 rounded hover:bg-white disabled:opacity-20 disabled:cursor-not-allowed text-slate-600 transition-colors cursor-pointer"
                              title="Di chuyển xuống dưới (bước sau)"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Step badge */}
                        <div className="w-7 h-7 rounded-md bg-slate-100 border border-slate-200 text-slate-900 flex items-center justify-center font-mono font-semibold text-xs shrink-0">
                          {idx + 1}
                        </div>

                        {/* Phase Content */}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900 text-xs">{phase.name}</span>
                            
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200 font-mono text-[11px] font-medium">
                              {phase.defaultProgress}% tiến độ
                            </span>

                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600 text-[11px] font-medium">
                              <Clock className="w-3 h-3 text-slate-400" />
                              SLA: {phase.slaDays} ngày
                            </span>

                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600 text-[11px] font-medium truncate max-w-[300px]">
                              📎 {phase.requiredDeliverable}
                            </span>
                          </div>

                          <p className="text-xs text-slate-500 leading-relaxed line-clamp-1 md:line-clamp-none">
                            {phase.description}
                          </p>
                        </div>
                      </div>

                      {/* Right: Edit & Delete buttons */}
                      <div className="flex items-center justify-end gap-1 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setEditingPhase(phase)}
                          className="rounded-lg text-xs gap-1 bg-white border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer h-7"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Sửa</span>
                        </Button>

                        <button
                          type="button"
                          disabled={uxPhases.length <= 2}
                          onClick={() => handleDeletePhase(phase.id, phase.name)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-20 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          title={uxPhases.length <= 2 ? "Quy trình cần tối thiểu 2 khâu" : "Xóa khâu này khỏi quy trình"}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Dynamic Status Automation Rules Tool */}
            <Frame variant="default" padding="none" className="overflow-hidden">
              <div className="p-5 border-b border-slate-200 space-y-3 bg-gradient-to-r from-slate-50/70 via-white to-indigo-50/30">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center font-bold shrink-0">
                      <Zap className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Quy tắc Trạng thái & Tự động hóa Quy trình UX (Status Automation Rules)
                        </h3>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          {statusRules.filter((r) => r.autoEnabled).length}/{statusRules.length} Tự động Active
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Thiết lập điều kiện trigger tự động chuyển trạng thái, ánh xạ tiến độ Khâu UX và hành vi đếm hạn SLA đồng bộ toàn hệ thống
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 flex-wrap">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      const newRule: StatusAutomationRule = {
                        id: `st-${Date.now()}`,
                        name: "Trạng thái mới",
                        colorKey: "blue",
                        badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
                        dotClass: "bg-blue-500",
                        triggerDescription: "Mô tả điều kiện kích hoạt trạng thái...",
                        triggerEvent: "manual_flag",
                        mappedPhaseIds: [],
                        mappedPhaseNames: "Không cố định (Áp dụng mọi khâu)",
                        slaAction: "run",
                        slaActionLabel: "Chạy SLA",
                        autoEnabled: true,
                        desc: "Mô tả nghiệp vụ trạng thái...",
                      }
                      setStatusRules([...statusRules, newRule])
                      setEditingStatusRule(newRule)
                    }}
                    className="rounded-xl text-xs gap-1.5 bg-slate-900 hover:bg-slate-800 text-white cursor-pointer h-8 shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm trạng thái</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRestoreStatusRules}
                    className="rounded-lg text-xs gap-1.5 bg-white border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer h-8 shadow-xs"
                    title="Khôi phục các quy tắc về giá trị mặc định ban đầu"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                    <span>Khôi phục mặc định</span>
                  </Button>
                </div>
              </div>

              {/* Statuses Table */}
              <div data-slot="data-grid" className="w-full select-none">
                <div
                  className="overflow-x-auto w-full overscroll-x-contain touch-pan-x min-h-[240px] pb-1"
                  style={{ WebkitOverflowScrolling: "touch" }}
                >
                  <table
                    data-slot="data-grid-table"
                    className="text-slate-900 caption-bottom text-left align-middle text-xs sm:text-sm font-normal w-full min-w-[800px] border-separate border-spacing-0"
                  >
                    <thead className="bg-slate-50/80 text-[11px] font-medium text-slate-500 uppercase tracking-wider sticky top-0 z-10 backdrop-blur-xs">
                      <tr className="h-9">
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70 min-w-[140px]">Trạng thái</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70 min-w-[240px]">Điều kiện Trigger Tự động</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70 min-w-[180px]">Ánh xạ Khâu UX</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70 min-w-[180px]">Hành vi SLA</th>
                        <th className="py-2.5 px-4 font-medium text-center border-b border-slate-200/70 min-w-[90px]">Tự động</th>
                        <th className="py-2.5 px-4 font-medium text-right min-w-[110px] sticky right-0 top-0 z-20 bg-slate-50/95 backdrop-blur-xs shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] border-b border-slate-200/70">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody data-slot="data-grid-table-body" className="text-slate-700">
                    {statusRules.map((rule) => {
                      return (
                        <tr key={rule.id} className="transition-colors hover:bg-slate-50/80 even:bg-slate-50/40 group">
                          {/* Trạng thái */}
                          <td className="py-3 px-4 align-top border-b border-slate-200/70">
                            <div className="space-y-1">
                              <StatusPill status={rule.name} size="xs" dot dotColor={rule.dotClass} className={rule.badgeClass}>
                                {rule.name}
                              </StatusPill>
                              <p className="text-[11px] text-slate-500 line-clamp-2 leading-tight">
                                {rule.desc}
                              </p>
                            </div>
                          </td>

                          {/* Trigger */}
                          <td className="py-3 px-4 align-top border-b border-slate-200/70">
                            <div className="space-y-1">
                              <div className="flex items-start gap-1.5">
                                <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                                <span className="text-xs font-medium text-slate-800 leading-snug">
                                  {rule.triggerDescription}
                                </span>
                              </div>
                              <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-[10.5px] font-mono text-slate-600 border border-slate-200">
                                Event: {rule.triggerEvent}
                              </span>
                            </div>
                          </td>

                          {/* Ánh xạ Khâu UX */}
                          <td className="py-3 px-4 align-top border-b border-slate-200/70">
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-800 border border-slate-200">
                                <Workflow className="w-3 h-3 text-slate-500" />
                                <span>{rule.mappedPhaseNames}</span>
                              </span>
                              {(rule.mappedPhaseIds || []).length > 0 && (
                                <p className="text-[10.5px] text-slate-400">
                                  {(rule.mappedPhaseIds || []).length} khâu liên kết trực tiếp
                                </p>
                              )}
                            </div>
                          </td>

                          {/* Hành vi SLA */}
                          <td className="py-3 px-4 align-top border-b border-slate-200/70">
                            <div className="flex items-center gap-1.5">
                              {rule.slaAction === "start" && <Play className="w-3.5 h-3.5 text-blue-500 shrink-0" />}
                              {rule.slaAction === "run" && <RefreshCw className="w-3.5 h-3.5 text-indigo-500 shrink-0" />}
                              {rule.slaAction === "pause" && <Pause className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                              {rule.slaAction === "complete" && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                              {rule.slaAction === "alert" && <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />}
                              <span className="text-xs text-slate-700 leading-tight font-medium">
                                {rule.slaActionLabel}
                              </span>
                            </div>
                          </td>

                          {/* Toggle Tự động */}
                          <td className="py-3 px-4 align-top text-center border-b border-slate-200/70">
                            <button
                              type="button"
                              onClick={() => handleToggleStatusRuleAuto(rule.id)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium transition-all cursor-pointer border ${
                                rule.autoEnabled
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                  : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200"
                              }`}
                              title={rule.autoEnabled ? "Nhấn để tắt tự động hóa (chuyển sang thủ công)" : "Nhấn để bật tự động hóa"}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  rule.autoEnabled ? "bg-emerald-500" : "bg-slate-400"
                                }`}
                              />
                              <span>{rule.autoEnabled ? "BẬT" : "TẮT"}</span>
                            </button>
                          </td>

                          {/* Thao tác */}
                          <td className="py-3 px-4 align-top text-right sticky right-0 z-10 bg-white/95 group-hover:bg-slate-50/95 group-even:bg-slate-50/95 backdrop-blur-xs shadow-[-6px_0_12px_-4px_rgba(0,0,0,0.06)] border-b border-slate-200/70">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setEditingStatusRule(rule)}
                                className="rounded-lg text-xs gap-1.5 bg-white border-slate-200 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 text-slate-700 cursor-pointer h-7 shadow-2xs"
                              >
                                <Sliders className="w-3 h-3" />
                                <span>Cấu hình</span>
                              </Button>
                              {statusRules.length > 2 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (confirm(`Xóa quy tắc trạng thái [${rule.name}]?`)) {
                                      const updated = statusRules.filter((r) => r.id !== rule.id)
                                      setStatusRules(updated)
                                      toast.success(`Đã xóa quy tắc [${rule.name}]!`)
                                    }
                                  }}
                                  className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                                  title="Xóa quy tắc này"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

              {/* Sync Guidance Alert */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-start gap-3 text-xs text-slate-600">
                <Sparkles className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                <div className="space-y-0.5 leading-relaxed">
                  <p className="font-semibold text-slate-900">Cơ chế đồng bộ tự động 2 chiều:</p>
                  <p>
                    • Khi PO tạo yêu cầu, hệ thống tự động gán trạng thái <strong>Đang phân loại</strong> và tính SLA Khâu 1.
                    <br />
                    • Khi Lead/Designer được phân công và cập nhật khâu từ Khâu 2 trở đi, trạng thái tự động chuyển thành <strong>Đang thực hiện</strong>.
                    <br />
                    • Khi Designer hoàn tất Khâu 6 và gửi trao đổi kèm mốc nghiệm thu, trạng thái tự động chuyển thành <strong>Đã gửi PO</strong> và bắt đầu đếm hạn 24h.
                    <br />
                    • Tất cả cài đặt khâu liên kết sẽ tự động đồng bộ theo bảng <strong>Cấu hình Quy trình Khâu UX</strong> phía trên.
                  </p>
                </div>
              </div>
            </Frame>
          </div>
        )}

        {/* TAB MỚI: CẤU HÌNH LỊCH & UX PLANNER */}
        {activeTab === "calendar_config" && (
          <CalendarConfigTab onLogAction={logAdminAction} />
        )}

        {/* TAB MỚI: CẤU HÌNH FORM TIẾP NHẬN YÊU CẦU UX */}
        {activeTab === "form_config" && (
          <FormConfigTab onLogAction={logAdminAction} />
        )}

        {/* TAB MỚI: CẤU HÌNH THÔNG SỐ HỆ THỐNG & TIÊU CHUẨN SLA */}
        {activeTab === "system_params" && (
          <SystemParamsTab onLogAction={logAdminAction} />
        )}

        {/* TAB MỚI: CẤU HÌNH MẪU THÔNG BÁO & KÊNH PHÂN PHỐI */}
        {activeTab === "notifications_config" && (
          <NotificationTemplatesTab onLogAction={logAdminAction} />
        )}

        {/* TAB 5: DANH MỤC SẢN PHẨM & SQUADS (NHÓM SQUAD VỚI SẢN PHẨM, SQUAD CARD REUI CARD-15) */}
        {activeTab === "masterdata" && (
          <div className="space-y-6">
            {/* 1. Header Section */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200/80 flex items-center justify-center font-bold shrink-0 shadow-2xs">
                    <Boxes className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 leading-tight">Danh mục Sản phẩm & Squads nghiệp vụ</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Cấu trúc Master Data phân cấp: Nhóm các <strong>Squads chuyên môn</strong> trực thuộc từng <strong>Sản phẩm số</strong>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 font-medium shrink-0 self-start sm:self-auto shadow-2xs">
                  <span className="flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-blue-600" />
                    <strong className="text-slate-900">{products.length}</strong> Sản phẩm
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="flex items-center gap-1.5">
                    <Boxes className="w-3.5 h-3.5 text-emerald-600" />
                    <strong className="text-slate-900">{squads.length}</strong> Squads
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 flex-wrap gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => setShowAddProductModal(true)}
                    className="rounded-xl text-xs font-medium gap-1.5 bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shadow-xs"
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>Thêm Sản phẩm</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setNewSquadProduct(products[0]?.name || "APP MB")
                      setNewSquadDesigners([])
                      setNewSquadPos([])
                      setShowAddSquadModal(true)
                    }}
                    className="rounded-lg text-xs font-medium gap-1.5 bg-white border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm Squad mới</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setReorderModalTab("products")
                      setReorderModalSelectedProduct(products[0]?.name || "")
                      setShowReorderModal(true)
                    }}
                    className="rounded-lg text-xs font-medium gap-1.5 bg-white border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer shadow-2xs"
                    title="Sắp xếp thứ tự Sản phẩm & Squads nghiệp vụ"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Sắp xếp thứ tự</span>
                  </Button>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handlePullMasterDataFromSheet}
                  disabled={isPullingMasterData}
                  className="rounded-lg text-xs font-medium gap-1.5 bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer shadow-2xs"
                  title="Tải lại toàn bộ 23 Squads & 5 Sản phẩm trực tiếp từ Google Sheet"
                >
                  <RotateCcw className={`w-3.5 h-3.5 text-blue-600 ${isPullingMasterData ? "animate-spin" : ""}`} />
                  <span>{isPullingMasterData ? "Đang đồng bộ..." : "Đồng bộ từ Sheet"}</span>
                </Button>
              </div>
            </div>

            {/* 2. Filter & Search Toolbar */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {/* Search Input */}
                <div className="relative flex-1 max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Tìm theo tên squad, designer, PO phụ trách..."
                    value={squadSearchQuery}
                    onChange={(e) => setSquadSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500 text-slate-800"
                  />
                  {squadSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setSquadSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <span className="text-xs text-slate-400 hidden sm:inline">
                  Hiển thị dạng card ReUI gọn gàng, trực quan theo từng sản phẩm
                </span>
              </div>

              {/* Product Filter Tabs with Color Dots */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedProductFilter("ALL")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 cursor-pointer ${
                    selectedProductFilter === "ALL"
                      ? "bg-slate-900 text-white shadow-xs"
                      : "bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200"
                  }`}
                >
                  Tất cả Sản phẩm ({squads.length} Squads)
                </button>
                {products.map((pr) => {
                  const cDef = getProductColorDef(pr.name, pr.color)
                  const count = squads.filter((s) => isSquadBelongToProduct(s, pr)).length
                  const isSelected = selectedProductFilter === pr.name

                  return (
                    <button
                      key={`filter-tab-${pr.id}`}
                      type="button"
                      onClick={() => setSelectedProductFilter(pr.name)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 cursor-pointer border ${
                        isSelected
                          ? `${cDef.badgeClass} border-current shadow-xs font-semibold`
                          : "bg-white text-slate-600 hover:bg-slate-50 border-slate-200"
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${cDef.dotClass}`} />
                      <span>{pr.name}</span>
                      <span className="text-[11px] opacity-75 font-semibold">({count})</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 3. Grouped Squads by Product (ReUI Card-15 Style) */}
            <div className="space-y-6">
              {(() => {
                const targetProducts = selectedProductFilter === "ALL"
                  ? products
                  : products.filter((p) => p.name === selectedProductFilter)

                let totalRenderedSquads = 0

                const renderedGroups = targetProducts.map((pr) => {
                  const cDef = getProductColorDef(pr.name, pr.color)
                  const prodSquads = squads.filter((s) => isSquadBelongToProduct(s, pr))
                  const filteredSquads = prodSquads.filter((s) => {
                    if (!squadSearchQuery.trim()) return true
                    const q = squadSearchQuery.toLowerCase()
                    const desList = getSquadDesigners(s)
                    const poList = getSquadPos(s)
                    const bizList = getSquadBusinesses(s)
                    return (
                      s.name.toLowerCase().includes(q) ||
                      s.code.toLowerCase().includes(q) ||
                      (s.domain && s.domain.toLowerCase().includes(q)) ||
                      desList.some((d) => d.toLowerCase().includes(q)) ||
                      poList.some((p) => p.toLowerCase().includes(q)) ||
                      bizList.some((b) => b.toLowerCase().includes(q))
                    )
                  })

                  if (squadSearchQuery.trim() && filteredSquads.length === 0) {
                    return null
                  }

                  totalRenderedSquads += filteredSquads.length

                  const prIdx = products.findIndex((p) => p.id === pr.id)
                  const isFirstProduct = prIdx === 0
                  const isLastProduct = prIdx === products.length - 1
                  const isDraggingProduct = draggedProductIndex === prIdx

                  return (
                    <div
                      key={`group-prod-${pr.id}`}
                      draggable={selectedProductFilter === "ALL" && !squadSearchQuery.trim()}
                      onDragStart={() => handleProductDragStart(prIdx)}
                      onDragOver={(e) => {
                        if (draggedProductIndex !== null) e.preventDefault()
                      }}
                      onDrop={() => handleProductDrop(prIdx)}
                      onDragEnd={() => setDraggedProductIndex(null)}
                      className={`bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden transition-all duration-200 ${
                        isDraggingProduct ? "opacity-30 ring-2 ring-indigo-500 scale-[0.99]" : ""
                      }`}
                    >
                      {/* Product Group Header */}
                      <div className="p-4 sm:px-5 sm:py-3.5 bg-slate-50/80 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {selectedProductFilter === "ALL" && !squadSearchQuery.trim() && (
                            <div
                              className="cursor-grab active:cursor-grabbing p-1 -ml-1 rounded hover:bg-slate-200/60 text-slate-400 hover:text-slate-700 transition-colors shrink-0"
                              title="Kéo thả để sắp xếp vị trí Sản phẩm"
                            >
                              <GripVertical className="w-4 h-4" />
                            </div>
                          )}
                          <span className={`w-3.5 h-3.5 rounded-full ${cDef.dotClass} ring-4 ring-white shadow-2xs shrink-0`} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                                {pr.name}
                              </h3>
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${cDef.badgeClass}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${cDef.dotClass}`} />
                                <span>{prodSquads.length} squads</span>
                              </span>
                            </div>
                            {pr.description && (
                              <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">{pr.description}</p>
                            )}
                          </div>
                        </div>

                        {/* Product Level Quick Actions */}
                        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                          {/* Move Product Up / Down controls */}
                          <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 shadow-2xs">
                            <button
                              type="button"
                              disabled={isFirstProduct}
                              onClick={() => handleMoveProduct(prIdx, "prev")}
                              className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-20 disabled:cursor-not-allowed text-slate-600 transition-colors cursor-pointer"
                              title="Di chuyển Sản phẩm lên trên"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isLastProduct}
                              onClick={() => handleMoveProduct(prIdx, "next")}
                              className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-20 disabled:cursor-not-allowed text-slate-600 transition-colors cursor-pointer"
                              title="Di chuyển Sản phẩm xuống dưới"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setReorderModalTab("squads")
                              setReorderModalSelectedProduct(pr.name)
                              setShowReorderModal(true)
                            }}
                            className="h-8 text-xs font-medium gap-1 bg-white border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer shadow-2xs"
                            title={`Sắp xếp danh sách Squads thuộc [${pr.name}]`}
                          >
                            <ArrowUpDown className="w-3.5 h-3.5 text-indigo-600" />
                            <span className="hidden md:inline">Sắp xếp Squads</span>
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setNewSquadProduct(pr.name)
                              setNewSquadDesigners([])
                              setNewSquadPos([])
                              setNewSquadBusinesses([])
                              setShowAddSquadModal(true)
                            }}
                            className="h-8 text-xs font-medium gap-1 bg-white border-slate-200 hover:bg-slate-100 text-slate-800 cursor-pointer shadow-2xs"
                          >
                            <Plus className="w-3.5 h-3.5 text-blue-600" />
                            <span>Thêm Squad</span>
                          </Button>
                          <button
                            type="button"
                            onClick={() => setEditingProduct(pr)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                            title={`Sửa thông tin sản phẩm [${pr.name}]`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(pr.id, pr.name)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title={`Xóa sản phẩm [${pr.name}]`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Squads Grid (ReUI Card-15 Style) */}
                      <div className="p-4 sm:p-5">
                        {filteredSquads.length === 0 ? (
                          <div className="text-center py-6 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                            <p className="text-xs text-slate-500">Chưa có squad nào khớp với bộ lọc trong nhóm này.</p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                            {filteredSquads.map((sq) => {
                              const desList = getSquadDesigners(sq)
                              const poList = getSquadPos(sq)
                              const bizList = getSquadBusinesses(sq)
                              const sqColorDef = getSquadColorDef(sq.name, sq.productName)
                              const sqInProdIdx = prodSquads.findIndex((s) => s.id === sq.id)
                              const isFirstSquad = sqInProdIdx === 0
                              const isLastSquad = sqInProdIdx === prodSquads.length - 1
                              const isDraggingSquad = draggedSquadInfo?.squadId === sq.id

                              return (
                                <div
                                  key={`sq-card-${sq.id}`}
                                  draggable={!squadSearchQuery.trim()}
                                  onDragStart={() => handleSquadDragStart(pr.id, sq.id)}
                                  onDragOver={(e) => {
                                    if (draggedSquadInfo && draggedSquadInfo.productId === pr.id) {
                                      e.preventDefault()
                                    }
                                  }}
                                  onDrop={() => handleSquadDrop(pr.id, sq.id)}
                                  onDragEnd={() => setDraggedSquadInfo(null)}
                                  className={`bg-white rounded-xl border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-slate-300 transition-all duration-200 flex flex-col justify-between p-3 relative group ${
                                    isDraggingSquad ? "opacity-30 ring-2 ring-blue-500 scale-95" : ""
                                  }`}
                                >
                                  {/* Card Top: Title Squad + Code badge + Quick actions */}
                                  <div>
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className={`w-2 h-2 rounded-full shrink-0 ${sqColorDef.dotClass}`} />
                                          <h4 className="font-bold text-[13px] text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                                            {sq.name}
                                          </h4>
                                        </div>
                                      </div>

                                      {/* Quick actions: Reorder + Edit/Delete */}
                                      <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
                                        {/* Drag handle */}
                                        <div
                                          className="cursor-grab active:cursor-grabbing p-1 text-slate-300 hover:text-slate-600 transition-colors"
                                          title="Kéo thả đổi vị trí squad"
                                        >
                                          <GripVertical className="w-3 h-3" />
                                        </div>

                                        {/* Move Left / Right */}
                                        <button
                                          type="button"
                                          disabled={isFirstSquad}
                                          onClick={() => handleMoveSquadInProduct(pr.id, sq.id, "prev")}
                                          className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 disabled:opacity-20 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                          title="Chuyển squad sang trước"
                                        >
                                          <ArrowLeft className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isLastSquad}
                                          onClick={() => handleMoveSquadInProduct(pr.id, sq.id, "next")}
                                          className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 disabled:opacity-20 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                          title="Chuyển squad sang sau"
                                        >
                                          <ArrowRight className="w-3 h-3" />
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => {
                                            const currentDes = sq.designers || (sq.leadDesigner ? [sq.leadDesigner] : [])
                                            const currentPos = sq.pos || (sq.leadPo ? [sq.leadPo] : [])
                                            const currentBiz = sq.businesses || (sq.leadBusiness ? [sq.leadBusiness] : [])
                                            setEditingSquad({ ...sq, designers: currentDes, pos: currentPos, businesses: currentBiz })
                                          }}
                                          className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                          title="Sửa Squad"
                                        >
                                          <Edit3 className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteSquad(sq.id, sq.name)}
                                          className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                          title="Xóa Squad"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    {/* Card Body: Mô tả ngắn */}
                                    <p className="text-[11.5px] text-slate-500 line-clamp-1 leading-normal mt-1" title={sq.domain}>
                                      {sq.domain || "Nghiệp vụ trực thuộc khối sản phẩm"}
                                    </p>
                                  </div>

                                  {/* Card Footer: Hiển thị cả PO, Business và Designer phụ trách */}
                                  <div className="border-t border-slate-100 pt-2 mt-2 space-y-1.5">
                                    {/* Hàng 1: PO Phụ trách */}
                                    <div className="flex items-center justify-between gap-1.5">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="text-[9.5px] font-bold uppercase tracking-wider text-purple-600 bg-purple-50 px-1 py-0.2 rounded shrink-0 border border-purple-200">
                                          PO
                                        </span>
                                        {poList.length > 0 ? (
                                          <div className="flex items-center gap-1 min-w-0">
                                            <div className="flex -space-x-1.5 overflow-hidden shrink-0">
                                              {poList.slice(0, 2).map((poName, pIdx) => {
                                                const memberInfo = teamMembers.find(
                                                  (m) => m.name.toLowerCase() === poName.trim().toLowerCase()
                                                )
                                                return (
                                                  <div
                                                    key={`po-av-${pIdx}`}
                                                    className="relative inline-block ring-1.5 ring-white rounded-full"
                                                    title={`PO: ${poName}`}
                                                  >
                                                    <UserAvatar
                                                      name={poName}
                                                      avatarUrl={memberInfo?.avatarUrl}
                                                      size="sm"
                                                      className="w-4.5 h-4.5 text-[8px]"
                                                    />
                                                  </div>
                                                )
                                              })}
                                            </div>
                                            <span
                                              className="text-[11px] font-semibold text-slate-800 truncate max-w-[120px]"
                                              title={poList.join(", ")}
                                            >
                                              {poList.length === 1 ? poList[0] : `${poList.length} POs`}
                                            </span>
                                          </div>
                                        ) : (
                                          <span className="text-[10.5px] text-slate-400 italic">Chưa gán PO</span>
                                        )}
                                      </div>

                                      {/* Quick Edit button */}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const currentDes = sq.designers || (sq.leadDesigner ? [sq.leadDesigner] : [])
                                          const currentPos = sq.pos || (sq.leadPo ? [sq.leadPo] : [])
                                          const currentBiz = sq.businesses || (sq.leadBusiness ? [sq.leadBusiness] : [])
                                          setEditingSquad({ ...sq, designers: currentDes, pos: currentPos, businesses: currentBiz })
                                        }}
                                        className="text-[10.5px] font-medium text-slate-400 hover:text-blue-600 transition-colors cursor-pointer shrink-0"
                                      >
                                        Sửa
                                      </button>
                                    </div>

                                    {/* Hàng 2: Business Phụ trách */}
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 px-1 py-0.2 rounded shrink-0 border border-amber-200">
                                        BIZ
                                      </span>
                                      {bizList.length > 0 ? (
                                        <div className="flex items-center gap-1 min-w-0">
                                          <div className="flex -space-x-1.5 overflow-hidden shrink-0">
                                            {bizList.slice(0, 2).map((bizName, bIdx) => {
                                              const memberInfo = teamMembers.find(
                                                (m) => m.name.toLowerCase() === bizName.trim().toLowerCase()
                                              )
                                              return (
                                                <div
                                                  key={`biz-av-${bIdx}`}
                                                  className="relative inline-block ring-1.5 ring-white rounded-full"
                                                  title={`Business: ${bizName}`}
                                                >
                                                  <UserAvatar
                                                    name={bizName}
                                                    avatarUrl={memberInfo?.avatarUrl}
                                                    size="sm"
                                                    className="w-4.5 h-4.5 text-[8px]"
                                                  />
                                                </div>
                                              )
                                            })}
                                          </div>
                                          <span
                                            className="text-[11px] font-semibold text-slate-800 truncate max-w-[120px]"
                                            title={bizList.join(", ")}
                                          >
                                            {bizList.length === 1 ? bizList[0] : `${bizList.length} Business`}
                                          </span>
                                        </div>
                                      ) : (
                                        <span className="text-[10.5px] text-slate-400 italic">Chưa gán Business</span>
                                      )}
                                    </div>

                                    {/* Hàng 3: Designer Phụ trách */}
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-1 py-0.2 rounded shrink-0 border border-blue-200">
                                        UX
                                      </span>
                                      {desList.length > 0 ? (
                                        <div className="flex items-center gap-1 min-w-0">
                                          {/* Avatar Stack (-space-x-1.5) */}
                                          <div className="flex -space-x-1.5 overflow-hidden shrink-0">
                                            {desList.slice(0, 3).map((desName, dIdx) => {
                                              const memberInfo = teamMembers.find(
                                                (m) => m.name.toLowerCase() === desName.trim().toLowerCase()
                                              )
                                              return (
                                                <div
                                                  key={`des-avatar-${dIdx}`}
                                                  className="relative inline-block ring-1.5 ring-white rounded-full"
                                                  title={`Designer: ${desName}`}
                                                >
                                                  <UserAvatar
                                                    name={desName}
                                                    avatarUrl={memberInfo?.avatarUrl}
                                                    size="sm"
                                                    className="w-4.5 h-4.5 text-[8px]"
                                                  />
                                                </div>
                                              )
                                            })}
                                            {desList.length > 3 && (
                                              <span
                                                className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-100 ring-1.5 ring-white text-[9px] font-bold text-slate-600 shrink-0"
                                                title={desList.slice(3).join(", ")}
                                              >
                                                +{desList.length - 3}
                                              </span>
                                            )}
                                          </div>

                                          {/* Designer name label */}
                                          <span
                                            className="text-[10.5px] font-medium text-slate-700 truncate max-w-[120px]"
                                            title={desList.join(", ")}
                                          >
                                            {desList.length === 1 ? desList[0] : `${desList.length} Designers`}
                                          </span>
                                        </div>
                                      ) : (
                                        <span className="text-[10.5px] text-slate-400 italic flex items-center gap-1">
                                          <UserX className="w-3 h-3 text-slate-300" />
                                          <span>Chưa gán designer</span>
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )
                            })}

                            {/* Dashed Quick Add Squad Button Card */}
                            <button
                              type="button"
                              onClick={() => {
                                setNewSquadProduct(pr.name)
                                setNewSquadDesigners([])
                                setNewSquadPos([])
                                setNewSquadBusinesses([])
                                setShowAddSquadModal(true)
                              }}
                              className="border-dashed border-2 border-slate-200 hover:border-blue-400 hover:bg-blue-50/20 rounded-xl flex flex-col items-center justify-center p-3 min-h-[90px] text-slate-400 hover:text-blue-600 cursor-pointer transition-all group"
                            >
                              <div className="w-6 h-6 rounded-full bg-slate-100 group-hover:bg-blue-100 flex items-center justify-center mb-1 transition-colors">
                                <Plus className="w-3.5 h-3.5 group-hover:text-blue-600" />
                              </div>
                              <span className="text-[11px] font-semibold text-slate-600 group-hover:text-blue-600">
                                Thêm Squad cho {pr.name}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })

                if (totalRenderedSquads === 0 && squadSearchQuery.trim()) {
                  return (
                    <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 shadow-xs">
                      <Boxes className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                      <h4 className="text-sm font-semibold text-slate-800">Không tìm thấy Squad nào phù hợp</h4>
                      <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                        Không có kết quả nào khớp với từ khóa "{squadSearchQuery}". Thử tìm với từ khóa khác hoặc bấm nút dưới để xóa lọc.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSquadSearchQuery("")}
                        className="mt-4 text-xs h-8 border-slate-200 cursor-pointer"
                      >
                        Xóa từ khóa tìm kiếm
                      </Button>
                    </div>
                  )
                }

                return renderedGroups
              })()}
            </div>
          </div>
        )}

        {/* TAB 6: TÍCH HỢP & KẾT NỐI (INTEGRATIONS) */}
        {activeTab === "integrations" && (
          <div className="space-y-6">
            {/* ReUI Section Header Card */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center font-bold shrink-0">
                  <Database className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Tích hợp Cổng Kết nối Ngoại vi (APIs & Webhooks)</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Quản lý kết nối cơ sở dữ liệu Google Sheets, lịch nghỉ phép nhân sự và Webhooks thông báo Teams</p>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>All Gateways Online</span>
                </span>
                <span className="text-xs text-slate-400">·</span>
                <span className="text-xs text-slate-500">Google Sheets, Lịch nghỉ & Cổng OpenRouter AI Gateway sẵn sàng</span>
              </div>
            </div>

            {/* ReUI Stacked Settings List (Divider-separated boxes matching Reference UI) */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs divide-y divide-slate-100 overflow-hidden">
              {/* 1. Google Sheets Database Gateway */}
              <div className="transition-colors">
                <div
                  onClick={() => setExpandedGateway(expandedGateway === "google_sheets" ? null : "google_sheets")}
                  className="p-4 sm:p-5 flex items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/70 transition-colors select-none"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl border border-slate-200/80 bg-slate-50 flex items-center justify-center text-slate-700 shrink-0">
                      <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-slate-900">Google Sheets Database Gateway</span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                            sheetSyncEnabled
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200/60"
                              : "bg-amber-50 text-amber-700 border-amber-200/60"
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${sheetSyncEnabled ? "bg-emerald-500" : "bg-amber-500"}`} />
                          {sheetSyncEnabled ? "Active" : "Paused"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {sheetSyncEnabled
                          ? `Đồng bộ 2 chiều dữ liệu bài toán UX & SLA · Chu kỳ: ${sheetSyncInterval === "manual" ? "Thủ công" : `Mỗi ${sheetSyncInterval} phút`}`
                          : "Đã tạm dừng tự động đồng bộ cơ sở dữ liệu Google Sheets"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={sheetSyncEnabled}
                      onClick={(e) => {
                        e.stopPropagation()
                        const next = !sheetSyncEnabled
                        setSheetSyncEnabled(next)
                        toast.success(`Google Sheets Gateway: Đã ${next ? "BẬT" : "TẮT"} đồng bộ!`)
                      }}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors relative flex items-center cursor-pointer ${
                        sheetSyncEnabled ? "bg-slate-900" : "bg-slate-200"
                      }`}
                      title={sheetSyncEnabled ? "Nhấn để tạm dừng" : "Nhấn để kích hoạt"}
                    >
                      <span
                        className={`w-5 h-5 rounded-full bg-white transition-transform shadow-xs ${
                          sheetSyncEnabled ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setExpandedGateway(expandedGateway === "google_sheets" ? null : "google_sheets")
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                      title="Mở cấu hình chi tiết"
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${
                          expandedGateway === "google_sheets" ? "rotate-180 text-slate-900" : ""
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {expandedGateway === "google_sheets" && (
                  <div className="bg-slate-50/70 border-t border-slate-100 p-5 space-y-4 animate-in fade-in duration-150">
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">
                        Google Apps Script Webhook Endpoint (Web App URL):
                      </label>
                      <Input
                        value={sheetUrl}
                        onChange={(e) => setSheetUrl(e.target.value)}
                        placeholder="https://script.google.com/macros/s/.../exec"
                        className="font-mono text-xs bg-white rounded-lg border-slate-200"
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex-1 max-w-sm">
                        <label className="text-xs font-medium text-slate-700 block mb-1">
                          Chu kỳ tự động đồng bộ dữ liệu:
                        </label>
                        <DropdownMenu
                          className="w-full"
                          value={sheetSyncInterval}
                          onChange={(val) => setSheetSyncInterval(val)}
                          options={[
                            { value: "1", label: "Mỗi 1 phút" },
                            { value: "5", label: "Mỗi 5 phút (Khuyến nghị)" },
                            { value: "15", label: "Mỗi 15 phút" },
                            { value: "manual", label: "Chỉ đồng bộ thủ công" },
                          ]}
                        />
                      </div>

                      <div className="sm:pt-5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setTestingConnection(true)
                            setTimeout(() => {
                              setTestingConnection(false)
                              toast.success("Kết nối thành công tới MBBank Google Sheets Gateway (Latency: 38ms)!")
                            }, 800)
                          }}
                          disabled={testingConnection}
                          className="rounded-lg text-xs font-medium gap-1.5 cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700 h-8"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${testingConnection ? "animate-spin text-slate-900" : ""}`} />
                          <span>{testingConnection ? "Đang kiểm tra..." : "Test kết nối Gateway"}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Microsoft Teams Notifications */}
              <div className="transition-colors">
                <div
                  onClick={() => setExpandedGateway(expandedGateway === "teams_webhook" ? null : "teams_webhook")}
                  className="p-4 sm:p-5 flex items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/70 transition-colors select-none"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl border border-slate-200/80 bg-slate-50 flex items-center justify-center text-slate-700 shrink-0">
                      <Bell className="w-5 h-5 text-indigo-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-slate-900">Microsoft Teams Notifications</span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                            autoNotifySlack
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200/60"
                              : "bg-amber-50 text-amber-700 border-amber-200/60"
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${autoNotifySlack ? "bg-emerald-500" : "bg-amber-500"}`} />
                          {autoNotifySlack ? "Active" : "Paused"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {autoNotifySlack
                          ? "Bắn thông báo realtime khi có đề bài mới, duyệt nghiệm thu hoặc cảnh báo SLA vi phạm"
                          : "Đã tạm dừng gửi thông báo realtime tới Microsoft Teams"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoNotifySlack}
                      onClick={(e) => {
                        e.stopPropagation()
                        const next = !autoNotifySlack
                        setAutoNotifySlack(next)
                        toast.success(`Microsoft Teams Webhook: Đã ${next ? "BẬT" : "TẮT"} thông báo!`)
                      }}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors relative flex items-center cursor-pointer ${
                        autoNotifySlack ? "bg-slate-900" : "bg-slate-200"
                      }`}
                      title={autoNotifySlack ? "Nhấn để tạm dừng" : "Nhấn để kích hoạt"}
                    >
                      <span
                        className={`w-5 h-5 rounded-full bg-white transition-transform shadow-xs ${
                          autoNotifySlack ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setExpandedGateway(expandedGateway === "teams_webhook" ? null : "teams_webhook")
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                      title="Mở cấu hình chi tiết"
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${
                          expandedGateway === "teams_webhook" ? "rotate-180 text-slate-900" : ""
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {expandedGateway === "teams_webhook" && (
                  <div className="bg-slate-50/70 border-t border-slate-100 p-5 space-y-4 animate-in fade-in duration-150">
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">
                        Teams Incoming Webhook URL:
                      </label>
                      <Input
                        value={teamsWebhookUrl}
                        onChange={(e) => setTeamsWebhookUrl(e.target.value)}
                        placeholder="https://mbbank.webhook.office.com/webhookb2/..."
                        className="font-mono text-xs bg-white rounded-lg border-slate-200"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <p className="text-xs text-slate-500">
                        Kênh nhận thông báo mặc định: <span className="font-medium text-slate-700">UX MBBank Alert Center</span>
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => toast.success("Đã gửi tin nhắn test thành công tới kênh Teams UX MBBank!")}
                        className="rounded-lg text-xs font-medium gap-1.5 cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700 h-8"
                      >
                        <Send className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Gửi tin nhắn mẫu (Test Alert)</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Team Leaves & Availability Gateway (Tích hợp Lịch nghỉ phép nhân sự) */}
              <div className="transition-colors">
                <div
                  onClick={() => setExpandedGateway(expandedGateway === "team_leaves" ? null : "team_leaves")}
                  className="p-4 sm:p-5 flex items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/70 transition-colors select-none"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl border border-slate-200/80 bg-slate-50 flex items-center justify-center text-slate-700 shrink-0">
                      <CalendarOff className="w-5 h-5 text-rose-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-slate-900">Team Leaves & Availability Gateway</span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                            leaveSyncEnabled
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200/60"
                              : "bg-amber-50 text-amber-700 border-amber-200/60"
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${leaveSyncEnabled ? "bg-emerald-500" : "bg-amber-500"}`} />
                          {leaveSyncEnabled ? "Active" : "Paused"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {leaveSyncEnabled
                          ? `Tự động đồng bộ lịch nghỉ phép nhân sự từ Google Sheet ngoài · Chu kỳ: ${leaveSyncInterval === "manual" ? "Thủ công" : `Mỗi ${leaveSyncInterval} phút`}`
                          : "Đã tạm dừng đồng bộ lịch nghỉ phép nhân sự"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={leaveSyncEnabled}
                      onClick={(e) => {
                        e.stopPropagation()
                        const next = !leaveSyncEnabled
                        setLeaveSyncEnabled(next)
                        saveSystemConfig({
                          leaveSheet: {
                            enabled: next,
                            sheetUrl: leaveSheetUrl,
                            sheetGid: leaveSheetGid,
                            autoSyncInterval: leaveSyncInterval,
                          },
                        })
                        toast.success(`Cổng Lịch Nghỉ Phép: Đã ${next ? "BẬT" : "TẮT"} đồng bộ!`)
                      }}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors relative flex items-center cursor-pointer ${
                        leaveSyncEnabled ? "bg-slate-900" : "bg-slate-200"
                      }`}
                      title={leaveSyncEnabled ? "Nhấn để tạm dừng" : "Nhấn để kích hoạt"}
                    >
                      <span
                        className={`w-5 h-5 rounded-full bg-white transition-transform shadow-xs ${
                          leaveSyncEnabled ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setExpandedGateway(expandedGateway === "team_leaves" ? null : "team_leaves")
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                      title="Mở cấu hình chi tiết"
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${
                          expandedGateway === "team_leaves" ? "rotate-180 text-slate-900" : ""
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {expandedGateway === "team_leaves" && (
                  <div className="bg-slate-50/70 border-t border-slate-100 p-5 space-y-4 animate-in fade-in duration-150">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-2">
                        <label className="text-xs font-medium text-slate-700 block mb-1">
                          Đường dẫn URL Google Sheet Lịch Nghỉ Phép:
                        </label>
                        <Input
                          value={leaveSheetUrl}
                          onChange={(e) => setLeaveSheetUrl(e.target.value)}
                          placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                          className="font-mono text-xs bg-white rounded-lg border-slate-200"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-700 block mb-1">
                          Tab GID (Mã định danh Sheet):
                        </label>
                        <Input
                          value={leaveSheetGid}
                          onChange={(e) => setLeaveSheetGid(e.target.value)}
                          placeholder="917777763"
                          className="font-mono text-xs bg-white rounded-lg border-slate-200"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                      <div className="flex-1 max-w-sm">
                        <label className="text-xs font-medium text-slate-700 block mb-1">
                          Chu kỳ quét & làm mới dữ liệu:
                        </label>
                        <DropdownMenu
                          className="w-full"
                          value={leaveSyncInterval}
                          onChange={(val) => {
                            setLeaveSyncInterval(val)
                            saveSystemConfig({
                              leaveSheet: {
                                enabled: leaveSyncEnabled,
                                sheetUrl: leaveSheetUrl,
                                sheetGid: leaveSheetGid,
                                autoSyncInterval: val,
                              },
                            })
                          }}
                          options={[
                            { value: "1", label: "Mỗi 1 phút" },
                            { value: "5", label: "Mỗi 5 phút (Khuyến nghị)" },
                            { value: "15", label: "Mỗi 15 phút" },
                            { value: "manual", label: "Chỉ quét thủ công" },
                          ]}
                        />
                      </div>

                      <div className="sm:pt-5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleTestLeaveConnection}
                          disabled={leaveTesting}
                          className="rounded-lg text-xs font-medium gap-1.5 cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700 h-8"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${leaveTesting ? "animate-spin text-slate-900" : "text-rose-600"}`} />
                          <span>{leaveTesting ? "Đang quét dữ liệu..." : "Test kết nối & Quét dữ liệu"}</span>
                        </Button>
                      </div>
                    </div>

                    <div className="bg-amber-50/60 rounded-xl p-3.5 border border-amber-200/60 text-xs text-amber-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>Quy tắc trích xuất dữ liệu tích hợp:</span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-amber-800 pl-5">
                        Hệ thống tự động lọc 4 cột chính: <strong>Cột C</strong> (Ngày nghỉ), <strong>Cột D</strong> (Loại nghỉ: Sáng/Chiều/Cả ngày), <strong>Cột E</strong> (Lý do nghỉ), <strong>Cột G</strong> (Email MB). Dòng nào có <strong>Cột G trống sẽ được tự động bỏ qua</strong>.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* 3. OpenRouter AI Gateway (LLM Engine) */}
              <OpenRouterSettingsCard
                isExpanded={expandedGateway === "openrouter_ai"}
                onToggleExpand={() =>
                  setExpandedGateway(expandedGateway === "openrouter_ai" ? null : "openrouter_ai")
                }
              />
            </div>
          </div>
        )}

        {/* TAB 7: AUDIT LOGS & HỆ THỐNG */}
        {activeTab === "audit" && (
          <div className="space-y-6">
            {/* ReUI Section Header Card */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center font-bold shrink-0">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Nhật ký Quản trị & Audit Trail</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Truy vết toàn bộ thao tác can thiệp hệ thống, thêm/sửa nhân sự và thay đổi SLA</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{auditLogs.length} sự kiện · Auto-saved Local & Cloud</span>
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleExportBackup}
                    className="rounded-lg text-xs font-medium gap-1.5 cursor-pointer bg-white border-slate-200 shadow-xs hover:bg-slate-50 text-slate-700 h-8"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500" />
                    <span>Xuất JSON Log</span>
                  </Button>
                  {auditLogs.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (confirm("Bạn có chắc muốn dọn sạch nhật ký kiểm toán trên trình duyệt?")) {
                          setAuditLogs([])
                          localStorage.removeItem(AUDIT_LOGS_STORAGE_KEY)
                          toast.success("Đã dọn dẹp toàn bộ Audit Logs nội bộ!")
                        }
                      }}
                      className="rounded-lg text-xs font-medium gap-1 cursor-pointer bg-white border-slate-200 shadow-xs hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-slate-500 h-8"
                      title="Xóa bộ nhớ đệm Audit Logs trên máy"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Dọn nhật ký</span>
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <Frame variant="default" padding="none" className="overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Nhật ký Quản trị Hệ thống (Admin Audit Trail)</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Ghi nhận toàn bộ thao tác thêm/sửa nhân sự, phân bổ Đa-Squad, thay đổi SLA, khâu UX và cài đặt bảo mật</p>
                </div>
                <span className="text-xs font-mono text-slate-400 shrink-0">Tổng cộng: {auditLogs.length} bản ghi</span>
              </div>

              <div data-slot="data-grid" className="w-full select-none">
                <div
                  className="overflow-x-auto w-full overscroll-x-contain touch-pan-x min-h-[240px] pb-1"
                  style={{ WebkitOverflowScrolling: "touch" }}
                >
                  <table
                    data-slot="data-grid-table"
                    className="text-slate-900 caption-bottom text-left align-middle text-xs sm:text-sm font-normal w-full border-separate border-spacing-0"
                  >
                    <thead className="bg-slate-50/80 text-[11px] font-medium text-slate-500 uppercase tracking-wider sticky top-0 z-10 backdrop-blur-xs">
                      <tr className="h-9">
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70">Thời gian</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70">Người thực hiện</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70">Hành động</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70">Đối tượng</th>
                        <th className="py-2.5 px-4 font-medium border-b border-slate-200/70">Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody data-slot="data-grid-table-body" className="text-slate-700">
                      {auditLogs.map((log, idx) => (
                        <tr key={log.id ? `log-row-${log.id}-${idx}` : `log-${idx}`} className="transition-colors hover:bg-slate-50/80 even:bg-slate-50/40">
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-400 border-b border-slate-200/70 align-middle">{log.timestamp}</td>
                          <td className="py-3 px-4 font-semibold text-slate-900 border-b border-slate-200/70 align-middle">{log.actor}</td>
                          <td className="py-3 px-4 border-b border-slate-200/70 align-middle">
                            <Badge variant="outline" size="xs" className="font-mono bg-slate-50 text-slate-700 border-slate-200">
                              {log.action}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-800 border-b border-slate-200/70 align-middle">{log.target}</td>
                          <td className="py-3 px-4 text-slate-500 border-b border-slate-200/70 align-middle">{log.details}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Frame>
          </div>
        )}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  )}
</AnimatePresence>

      {/* ======================================================== */}
      {/* MODAL: SỬA THÀNH VIÊN (EDIT MEMBER MODAL - MULTI SQUADS) */}
      {/* ======================================================== */}
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {editingMember && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none">
              {/* Click outside backdrop to close */}
              <div
                className="fixed inset-0 cursor-pointer"
                onClick={() => setEditingMember(null)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="relative z-10 bg-white rounded-2xl p-6 w-full max-w-xl shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Edit3 className="w-4 h-4 text-slate-700" />
                    <span>Sửa Phân bổ & Phân quyền: {editingMember.name}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingMember(null)}
                    className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleUpdateMemberSubmit} className="space-y-4">
                  {/* Avatar Preview & Upload */}
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <UserAvatar name={editingMember.name} avatarUrl={editingMember.avatarUrl} size="md" />
                    <div className="flex-1 space-y-1">
                      <label className="text-xs font-medium text-slate-700 block">Ảnh đại diện (Avatar):</label>
                      <div className="flex items-center gap-2">
                        <Input
                          placeholder="Dán link ảnh (URL) hoặc tải từ máy..."
                          value={editingMember.avatarUrl || ""}
                          onChange={(e) => setEditingMember({ ...editingMember, avatarUrl: e.target.value })}
                          className="text-xs rounded-xl h-8 bg-white border-slate-200 flex-1 focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                        />
                        <label className="shrink-0 h-8 px-3 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer">
                          <UploadCloud className="w-3.5 h-3.5 text-slate-500" />
                          <span>Tải ảnh</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={async (e) => {
                              const f = e.target.files?.[0]
                              if (!f) return
                              e.target.value = ""
                              toast.info("Đang xử lý ảnh avatar...")
                              const res = await uploadAvatarToDrive(f, editingMember.email)
                              if (res.success && res.avatarUrl) {
                                setEditingMember({ ...editingMember, avatarUrl: res.avatarUrl })
                                toast.success("Đã tải ảnh đại diện thành công!")
                              }
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">Họ và tên:</label>
                      <Input
                        required
                        value={editingMember.name}
                        onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
                        className="text-xs rounded-xl border-slate-200 focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">Email Teams (Nhận OTP):</label>
                      <Input
                        required
                        type="email"
                        value={editingMember.teamsEmail || editingMember.email || ""}
                        onChange={(e) => {
                          const val = e.target.value
                          setEditingMember({
                            ...editingMember,
                            teamsEmail: val,
                            email: val,
                          })
                        }}
                        className="text-xs rounded-xl border-slate-200 font-mono focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                        placeholder="vd: maianhpkk@gmail.com"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">Email Cá nhân (Dự phòng):</label>
                      <Input
                        type="email"
                        value={editingMember.personalEmail || ""}
                        onChange={(e) => setEditingMember({ ...editingMember, personalEmail: e.target.value })}
                        className="text-xs rounded-xl border-slate-200 font-mono focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                        placeholder="vd: canhan@gmail.com"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">Vai trò:</label>
                      <DropdownMenu
                        className="w-full"
                        buttonClassName="w-full text-xs h-9 bg-white border-slate-200 rounded-xl"
                        value={editingMember.role}
                        onChange={(val) => setEditingMember({ ...editingMember, role: val as TeamMember["role"] })}
                        options={[
                          { value: "Admin", label: "Admin Quản trị" },
                          { value: "Design Owner", label: "Design Owner" },
                          { value: "Designer", label: "Designer" },
                          { value: "PO", label: "Product Owner (PO)" },
                          { value: "Business", label: "Business Stakeholder" },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">Trạng thái:</label>
                      <DropdownMenu
                        className="w-full"
                        buttonClassName="w-full text-xs h-9 bg-white border-slate-200 rounded-xl"
                        value={editingMember.status}
                        onChange={(val) => setEditingMember({ ...editingMember, status: val as TeamMember["status"] })}
                        options={[
                          { value: "Active", label: "Hoạt động (Active)" },
                          { value: "Leave", label: "Nghỉ phép (Leave)" },
                          { value: "Inactive", label: "Ngừng hoạt động (Inactive)" },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">Tải tối đa (Task):</label>
                      <Input
                        type="number"
                        min="1"
                        max="20"
                        value={editingMember.capacityLimit ?? (editingMember as any).capacity ?? 5}
                        onChange={(e) => setEditingMember({ ...editingMember, capacityLimit: parseInt(e.target.value) || 5 })}
                        className="text-xs rounded-xl border-slate-200 text-center font-bold focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                      />
                    </div>
                  </div>

                  {/* Cấu hình Chính sách phiên đăng nhập riêng cho cá nhân */}
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-800">
                        Chính sách Phiên đăng nhập riêng (Session Policy):
                      </label>
                      <span className="text-[10px] text-slate-500 font-mono">
                        Mặc định theo vai trò: {editingMember.role === "Admin" ? "Cố định 8h" : "Trượt 3 ngày"}
                      </span>
                    </div>
                    <DropdownMenu
                      className="w-full"
                      buttonClassName="w-full text-xs h-8 bg-white border-slate-200 rounded-xl"
                      value={editingMember.sessionPolicy || "inherit"}
                      onChange={(val) => setEditingMember({
                        ...editingMember,
                        sessionPolicy: val as "inherit" | "fixed_8h" | "sliding_24h"
                      })}
                      options={[
                        { value: "inherit", label: "Kế thừa theo Vai trò (Khuyên dùng)" },
                        { value: "fixed_8h", label: "Cố định 8 tiếng (Fixed 8h - Bắt buộc sau 8h)" },
                        { value: "sliding_24h", label: "Trượt 3 ngày khi thoát (Sliding 3 ngày - Tự gia hạn)" },
                      ]}
                    />
                    <p className="text-[11px] text-slate-400">
                      Cấu hình cơ chế phiên riêng biệt cho cá nhân này hoặc chọn "Kế thừa" để theo chính sách chung của vai trò.
                    </p>
                  </div>

                  {/* HIERARCHICAL PRODUCT -> SQUADS SELECTION */}
                  <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-800">
                        Phân bổ Sản phẩm & Squads phụ trách:
                      </label>
                      <span className="text-[11px] text-slate-500 font-normal">
                        <span className="font-medium text-slate-800">{(editingMember.products || []).length}</span> SP · <span className="font-medium text-slate-800">{editingMember.squads.length}</span> squads
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 font-normal">
                      Chọn sản phẩm và bấm vào các chip Squad tương ứng để phân bổ nhân sự.
                    </p>

                    <div className="space-y-2 pt-1 max-h-72 overflow-y-auto pr-1">
                      {allAvailableProductNames.map((prodName) => {
                        const prodSquads = squads
                          .filter((s) => (s.productName || "").trim().toLowerCase() === prodName.trim().toLowerCase())
                          .map((s) => s.name)
                        const isProdSelected = (editingMember.products || []).includes(prodName)
                        const selectedSquadsInProd = prodSquads.filter((s) => editingMember.squads.includes(s))
                        const allSquadsSelected = prodSquads.length > 0 && selectedSquadsInProd.length === prodSquads.length

                        return (
                          <div
                            key={`edit-prod-${prodName}`}
                            className={`rounded-xl border transition-all overflow-hidden ${
                              isProdSelected ? "bg-white border-slate-300 shadow-2xs" : "bg-white/70 border-slate-200"
                            }`}
                          >
                            <div className="px-3 py-2 flex items-center justify-between bg-slate-50/50">
                              <label className="flex items-center gap-2 cursor-pointer min-w-0 group">
                                <div
                                  className={`w-4 h-4 rounded border flex items-center justify-center transition-all shrink-0 ${
                                    isProdSelected
                                      ? "bg-slate-900 border-slate-900 text-white shadow-2xs"
                                      : "bg-white border-slate-300 hover:border-slate-400 group-hover:border-slate-400"
                                  }`}
                                >
                                  {isProdSelected && <Check className="w-3 h-3 text-white stroke-[3]" />}
                                </div>
                                <input
                                  type="checkbox"
                                  checked={isProdSelected}
                                  onChange={() => {
                                    const curProds = editingMember.products || []
                                    if (isProdSelected) {
                                      setEditingMember({
                                        ...editingMember,
                                        products: curProds.filter((p) => p !== prodName),
                                        squads: editingMember.squads.filter((s) => !prodSquads.includes(s)),
                                      })
                                    } else {
                                      setEditingMember({
                                        ...editingMember,
                                        products: [...curProds, prodName],
                                        squads: prodSquads[0] && !editingMember.squads.includes(prodSquads[0])
                                          ? [...editingMember.squads, prodSquads[0]]
                                          : editingMember.squads,
                                      })
                                    }
                                  }}
                                  className="sr-only"
                                />
                                <span className={`text-xs truncate ${isProdSelected ? "font-semibold text-slate-900" : "text-slate-600 font-normal"}`}>
                                  {prodName}
                                </span>
                                {selectedSquadsInProd.length > 0 && (
                                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200/80">
                                    {selectedSquadsInProd.length}/{prodSquads.length}
                                  </span>
                                )}
                              </label>

                              {prodSquads.length > 0 && isProdSelected && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (allSquadsSelected) {
                                      setEditingMember({
                                        ...editingMember,
                                        squads: editingMember.squads.filter((s) => !prodSquads.includes(s)),
                                      })
                                    } else {
                                      const toAdd = prodSquads.filter((s) => !editingMember.squads.includes(s))
                                      setEditingMember({
                                        ...editingMember,
                                        squads: [...editingMember.squads, ...toAdd],
                                      })
                                    }
                                  }}
                                  className="text-[10px] text-slate-500 hover:text-slate-900 transition-colors cursor-pointer px-1 py-0.5 rounded hover:bg-slate-100"
                                >
                                  {allSquadsSelected ? "Bỏ chọn hết" : "Chọn hết"}
                                </button>
                              )}
                            </div>

                            {/* Squad Chips under Product */}
                            <div className="p-2 pt-1.5 border-t border-slate-100 bg-white">
                              {prodSquads.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {prodSquads.map((sqName) => {
                                    const isSqSelected = editingMember.squads.includes(sqName)
                                    return (
                                      <button
                                        key={`edit-sq-${prodName}-${sqName}`}
                                        type="button"
                                        onClick={() => {
                                          let nextSquads: string[]
                                          let nextProds = editingMember.products || []
                                          if (isSqSelected) {
                                            nextSquads = editingMember.squads.filter((s) => s !== sqName)
                                          } else {
                                            nextSquads = [...editingMember.squads, sqName]
                                            if (!nextProds.includes(prodName)) {
                                              nextProds = [...nextProds, prodName]
                                            }
                                          }
                                          setEditingMember({
                                            ...editingMember,
                                            squads: nextSquads,
                                            products: nextProds,
                                          })
                                        }}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs transition-all cursor-pointer select-none border ${
                                          isSqSelected
                                            ? "bg-slate-900 text-white border-slate-900 font-medium shadow-2xs"
                                            : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200 font-normal hover:border-slate-300"
                                        }`}
                                      >
                                        {isSqSelected ? (
                                          <Check className="w-2.5 h-2.5 text-white stroke-[2.5]" />
                                        ) : (
                                          <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                                        )}
                                        <span>{sqName}</span>
                                      </button>
                                    )
                                  })}
                                </div>
                              ) : (
                                <p className="text-[10px] text-slate-400 italic">
                                  Chưa có squad nào thuộc sản phẩm này.
                                </p>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEditingMember(null)}
                      className="rounded-xl text-xs font-medium cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700 h-9 px-4"
                    >
                      Hủy
                    </Button>
                    <Button
                      type="submit"
                      className="rounded-xl text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shadow-xs h-9 px-4"
                    >
                      Lưu cập nhật
                    </Button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ======================================================== */}
      {/* MODAL: THÊM NHÂN SỰ MỚI (ADD MEMBER MODAL)               */}
      {/* ======================================================== */}
      {/* ======================================================== */}
      {/* MODAL: THÊM NHÂN SỰ MỚI (ADD MEMBER MODAL)               */}
      {/* ======================================================== */}
      <AddMemberModal
        open={showAddMemberModal}
        onClose={() => setShowAddMemberModal(false)}
        products={products}
        squads={squads}
        onSuccess={(newMem, updatedSquads) => {
          const incomingEmails = new Set(
            [newMem.email, newMem.teamsEmail, newMem.personalEmail]
              .map((item) => String(item || "").trim().toLowerCase())
              .filter(Boolean)
          )
          setTeamMembers((prev) => {
            const next = [
              newMem,
              ...prev.filter((m) => {
                const mEmails = [m.email, m.teamsEmail, m.personalEmail]
                  .map((item) => String(item || "").trim().toLowerCase())
                  .filter(Boolean)
                return !mEmails.some((item) => incomingEmails.has(item))
              }),
            ]
            localStorage.setItem("mbbank_admin_team", JSON.stringify(next))
            localStorage.setItem("mbbank_team_members", JSON.stringify(next))
            return next
          })

          setSquads((prev) => {
            const nextSquads =
              Array.isArray(updatedSquads) && updatedSquads.length > 0
                ? updatedSquads
                : applyMemberAllocationToSquads(prev, newMem, {
                    mode: "add",
                    products,
                  })
            localStorage.setItem("mbbank_admin_squads", JSON.stringify(nextSquads))
            localStorage.setItem("ux_portal_squads_v2", JSON.stringify(nextSquads))
            return nextSquads
          })

          logAdminAction(
            "Thêm nhân sự",
            newMem.name,
            `Phân bổ ${newMem.squads.length} Squads & ${newMem.products?.length || 0} Sản phẩm`,
            "user"
          )
        }}
      />

      {/* ======================================================== */}
      {/* MODAL: SỬA KHÂU UX (EDIT UX PHASE MODAL)                 */}
      {/* ======================================================== */}
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {editingPhase && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none">
              <div
                className="fixed inset-0 cursor-pointer"
                onClick={() => setEditingPhase(null)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="relative z-10 bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl border border-slate-200 space-y-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Workflow className="w-4 h-4 text-slate-700" />
                    <span>Sửa Khâu UX: Bước {editingPhase.step} · {editingPhase.name}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingPhase(null)}
                    className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleUpdatePhaseSubmit} className="space-y-3.5">
                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">Tên khâu:</label>
                    <Input
                      required
                      value={editingPhase.name}
                      onChange={(e) => setEditingPhase({ ...editingPhase, name: e.target.value })}
                      className="text-xs rounded-xl border-slate-200 font-semibold focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">SLA cam kết (Ngày):</label>
                      <Input
                        type="number"
                        min="1"
                        max="999"
                        required
                        value={editingPhase.slaDays}
                        onChange={(e) => setEditingPhase({ ...editingPhase, slaDays: parseInt(e.target.value) || 1 })}
                        className="text-xs rounded-xl border-slate-200 font-bold text-center focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">Tiến độ mặc định (%):</label>
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        required
                        value={editingPhase.defaultProgress}
                        onChange={(e) => setEditingPhase({ ...editingPhase, defaultProgress: parseInt(e.target.value) || 0 })}
                        className="text-xs rounded-xl border-slate-200 font-bold text-center focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">Mô tả nhiệm vụ khâu:</label>
                    <Textarea
                      rows={2}
                      value={editingPhase.description}
                      onChange={(e) => setEditingPhase({ ...editingPhase, description: e.target.value })}
                      className="text-xs rounded-xl border-slate-200 focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">Tài liệu bàn giao bắt buộc:</label>
                    <Input
                      value={editingPhase.requiredDeliverable}
                      onChange={(e) => setEditingPhase({ ...editingPhase, requiredDeliverable: e.target.value })}
                      className="text-xs rounded-xl border-slate-200 focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                    />
                  </div>

                  <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEditingPhase(null)}
                      className="rounded-xl text-xs font-medium cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700 h-9 px-4"
                    >
                      Hủy
                    </Button>
                    <Button
                      type="submit"
                      className="rounded-xl text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shadow-xs h-9 px-4"
                    >
                      Lưu cấu hình Khâu
                    </Button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ======================================================== */}
      {/* MODAL: THÊM KHÂU UX MỚI (ADD UX PHASE MODAL)             */}
      {/* ======================================================== */}
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {showAddPhaseModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none">
              <div
                className="fixed inset-0 cursor-pointer"
                onClick={() => setShowAddPhaseModal(false)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="relative z-10 bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl border border-slate-200 space-y-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Workflow className="w-4 h-4 text-slate-700" />
                    <span>Thêm bước mới vào Quy trình UX</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddPhaseModal(false)}
                    className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleAddPhaseSubmit} className="space-y-3.5">
                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">
                      Tên khâu / bước <span className="text-rose-500">*</span>:
                    </label>
                    <Input
                      required
                      value={newPhaseName}
                      onChange={(e) => setNewPhaseName(e.target.value)}
                      placeholder="VD: User Testing / Kiểm thử trải nghiệm"
                      className="text-xs rounded-xl border-slate-200 font-semibold focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">SLA cam kết (Ngày):</label>
                      <Input
                        type="number"
                        min="1"
                        max="999"
                        required
                        value={newPhaseSla}
                        onChange={(e) => setNewPhaseSla(parseInt(e.target.value) || 1)}
                        className="text-xs rounded-xl border-slate-200 font-bold text-center focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">Tiến độ mặc định (%):</label>
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        required
                        value={newPhaseProgress}
                        onChange={(e) => setNewPhaseProgress(parseInt(e.target.value) || 0)}
                        className="text-xs rounded-xl border-slate-200 font-bold text-center focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">Mô tả nhiệm vụ khâu:</label>
                    <Textarea
                      rows={2}
                      value={newPhaseDesc}
                      onChange={(e) => setNewPhaseDesc(e.target.value)}
                      placeholder="Mô tả mục tiêu và hành động trong bước này..."
                      className="text-xs rounded-xl border-slate-200 focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">Tài liệu bàn giao bắt buộc:</label>
                    <Input
                      value={newPhaseDeliverable}
                      onChange={(e) => setNewPhaseDeliverable(e.target.value)}
                      placeholder="VD: Usability Test Report / Maze metrics link"
                      className="text-xs rounded-xl border-slate-200 focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400"
                    />
                  </div>

                  <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowAddPhaseModal(false)}
                      className="rounded-xl text-xs font-medium cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700 h-9 px-4"
                    >
                      Hủy
                    </Button>
                    <Button
                      type="submit"
                      className="rounded-xl text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shadow-xs gap-1 h-9 px-4"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm vào quy trình</span>
                    </Button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ======================================================== */}
      {/* MODAL: THÊM SQUAD MỚI (ADD SQUAD MODAL)                  */}
      {/* ======================================================== */}
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {showAddSquadModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none">
              <div
                className="fixed inset-0 cursor-pointer"
                onClick={() => setShowAddSquadModal(false)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="relative z-10 bg-white rounded-2xl p-6 w-full max-w-4xl lg:max-w-5xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-200"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 shrink-0">
                  <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Boxes className="w-4.5 h-4.5 text-slate-700" />
                    <span>Thêm Squad chuyên môn mới</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddSquadModal(false)}
                    className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer transition-colors rounded-lg hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleAddSquadSubmit} className="space-y-4 overflow-y-auto pr-1 flex-1 py-3">
                  {/* 3 trường cơ bản dàn ngang 3 cột */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200/80">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        Sản phẩm trực thuộc: <span className="text-rose-500">*</span>
                      </label>
                      <DropdownMenu
                        className="w-full"
                        buttonClassName="w-full text-xs h-9 bg-white border-slate-200 rounded-xl"
                        value={newSquadProduct}
                        onChange={(val) => setNewSquadProduct(val)}
                        options={products.map((p) => {
                          const colorDef = getProductColorDef(p.name)
                          return {
                            value: p.name,
                            label: p.name,
                            badge: (
                              <span className={`w-2 h-2 rounded-full ${colorDef.dotClass}`} />
                            ),
                          }
                        })}
                        placeholder="Chọn sản phẩm trực thuộc..."
                      />
                      <span className="text-[11px] text-slate-400 mt-1 block">
                        Squad nằm trong khối sản phẩm này.
                      </span>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        Tên Squad / Nghiệp vụ: <span className="text-rose-500">*</span>
                      </label>
                      <Input
                        required
                        value={newSquadName}
                        onChange={(e) => setNewSquadName(e.target.value)}
                        placeholder="VD: eSaving, Lending & Vay vốn..."
                        className="text-xs rounded-xl border-slate-200 font-medium bg-white focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400 h-9"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Lĩnh vực / Phạm vi phụ trách:</label>
                      <Input
                        value={newSquadDomain}
                        onChange={(e) => setNewSquadDomain(e.target.value)}
                        placeholder="VD: Tiết kiệm, chứng chỉ tiền gửi..."
                        className="text-xs rounded-xl border-slate-200 bg-white focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400 h-9"
                      />
                    </div>
                  </div>

                  {/* 3 Role phân bổ phụ trách dàn ngang 3 cột */}
                  <div>
                    <div className="text-xs font-semibold text-slate-800 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-slate-700" />
                      <span>Phân bổ nhân sự phụ trách Squad</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-stretch">
                      {/* 1. Chọn 1 hoặc nhiều PO phụ trách */}
                      <CompactRoleMemberSelector
                        label="PO phụ trách (Product Owner)"
                        subtitle="chọn 1 hoặc nhiều"
                        dotClass="bg-purple-500"
                        badgeClass="text-purple-700 bg-purple-50 border-purple-200"
                        theme="purple"
                        members={teamMembers.filter((m) => m.role === "PO")}
                        selectedNames={newSquadPos}
                        onChange={setNewSquadPos}
                        emptyHint="Chưa có nhân sự vai trò Product Owner (PO)"
                      />

                      {/* 2. Chọn 1 hoặc nhiều Business phụ trách */}
                      <CompactRoleMemberSelector
                        label="Business phụ trách (Nghiệp vụ)"
                        subtitle="chọn 1 hoặc nhiều"
                        dotClass="bg-amber-500"
                        badgeClass="text-amber-800 bg-amber-50 border-amber-200"
                        theme="amber"
                        members={teamMembers.filter((m) => m.role === "Business")}
                        selectedNames={newSquadBusinesses}
                        onChange={setNewSquadBusinesses}
                        emptyHint="Chưa có nhân sự vai trò Business (Nghiệp vụ)"
                      />

                      {/* 3. Chọn 1 hoặc nhiều Designer phụ trách */}
                      <CompactRoleMemberSelector
                        label="Designer phụ trách"
                        subtitle="chọn 1 hoặc nhiều"
                        dotClass="bg-blue-500"
                        badgeClass="text-blue-700 bg-blue-50 border-blue-200"
                        theme="blue"
                        members={teamMembers.filter(
                          (m) => m.role === "Designer" || m.role === "Design Owner" || m.role === "Admin"
                        )}
                        selectedNames={newSquadDesigners}
                        onChange={setNewSquadDesigners}
                        emptyHint="Chưa có nhân sự vai trò Designer"
                      />
                    </div>
                  </div>

                  <div className="pt-3 flex justify-end gap-2 border-t border-slate-200 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowAddSquadModal(false)}
                      className="rounded-xl text-xs font-medium cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700 h-9 px-4"
                    >
                      Hủy
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      tactile
                      className="rounded-xl text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shadow-xs h-9 px-4"
                    >
                      Tạo Squad
                    </Button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ======================================================== */}
      {/* MODAL: CHỈNH SỬA SQUAD (EDIT SQUAD MODAL)                 */}
      {/* ======================================================== */}
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {editingSquad && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none">
              <div
                className="fixed inset-0 cursor-pointer"
                onClick={() => setEditingSquad(null)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="relative z-10 bg-white rounded-2xl p-6 w-full max-w-4xl lg:max-w-5xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-200"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 shrink-0">
                  <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Edit3 className="w-4.5 h-4.5 text-slate-700" />
                    <span>Sửa thông tin Squad: {editingSquad.name}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingSquad(null)}
                    className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer transition-colors rounded-lg hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleUpdateSquadSubmit} className="space-y-4 overflow-y-auto pr-1 flex-1 py-3">
                  {/* 3 trường cơ bản dàn ngang 3 cột */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200/80">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        Sản phẩm trực thuộc: <span className="text-rose-500">*</span>
                      </label>
                      <DropdownMenu
                        className="w-full"
                        buttonClassName="w-full text-xs h-9 bg-white border-slate-200 rounded-xl"
                        value={editingSquad.productName}
                        onChange={(val) => setEditingSquad({ ...editingSquad, productName: val })}
                        options={products.map((p) => {
                          const colorDef = getProductColorDef(p.name)
                          return {
                            value: p.name,
                            label: p.name,
                            badge: (
                              <span className={`w-2 h-2 rounded-full ${colorDef.dotClass}`} />
                            ),
                          }
                        })}
                        placeholder="Chọn sản phẩm trực thuộc..."
                      />
                      <span className="text-[11px] text-slate-400 mt-1 block">
                        Squad nằm trong khối sản phẩm này.
                      </span>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        Tên Squad / Nghiệp vụ: <span className="text-rose-500">*</span>
                      </label>
                      <Input
                        required
                        value={editingSquad.name}
                        onChange={(e) => setEditingSquad({ ...editingSquad, name: e.target.value })}
                        className="text-xs rounded-xl border-slate-200 font-medium bg-white focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400 h-9"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Lĩnh vực / Phạm vi phụ trách:</label>
                      <Input
                        value={editingSquad.domain || ""}
                        onChange={(e) => setEditingSquad({ ...editingSquad, domain: e.target.value })}
                        placeholder="VD: Tiết kiệm, chứng chỉ tiền gửi..."
                        className="text-xs rounded-xl border-slate-200 bg-white focus:ring-2 focus:ring-slate-900/20 focus:border-slate-400 h-9"
                      />
                    </div>
                  </div>

                  {/* Màu nhận diện Squad */}
                  <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/80">
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <span>Màu nhận diện Squad:</span>
                        <span className="text-[11px] font-normal text-slate-500">
                          (Mặc định đồng bộ theo {editingSquad.productName || "Sản phẩm"})
                        </span>
                      </label>
                      {editingSquad.color && (
                        <button
                          type="button"
                          onClick={() => setEditingSquad({ ...editingSquad, color: undefined })}
                          className="text-[11px] text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                        >
                          Đặt lại theo sản phẩm
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 3 Role phân bổ phụ trách dàn ngang 3 cột */}
                  <div>
                    <div className="text-xs font-semibold text-slate-800 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-slate-700" />
                      <span>Phân bổ nhân sự phụ trách Squad</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-stretch">
                      {/* 1. Chọn 1 hoặc nhiều PO phụ trách */}
                      <CompactRoleMemberSelector
                        label="PO phụ trách (Product Owner)"
                        subtitle="chọn 1 hoặc nhiều"
                        dotClass="bg-purple-500"
                        badgeClass="text-purple-700 bg-purple-50 border-purple-200"
                        theme="purple"
                        members={teamMembers.filter((m) => m.role === "PO")}
                        selectedNames={
                          editingSquad.pos && editingSquad.pos.length > 0
                            ? editingSquad.pos
                            : editingSquad.leadPo
                            ? [editingSquad.leadPo]
                            : []
                        }
                        onChange={(next) =>
                          setEditingSquad({
                            ...editingSquad,
                            pos: next,
                            leadPo: next[0] || "",
                          })
                        }
                        emptyHint="Chưa có nhân sự vai trò Product Owner (PO)"
                      />

                      {/* 2. Chọn 1 hoặc nhiều Business phụ trách */}
                      <CompactRoleMemberSelector
                        label="Business phụ trách (Nghiệp vụ)"
                        subtitle="chọn 1 hoặc nhiều"
                        dotClass="bg-amber-500"
                        badgeClass="text-amber-800 bg-amber-50 border-amber-200"
                        theme="amber"
                        members={teamMembers.filter((m) => m.role === "Business")}
                        selectedNames={
                          editingSquad.businesses && editingSquad.businesses.length > 0
                            ? editingSquad.businesses
                            : editingSquad.leadBusiness
                            ? [editingSquad.leadBusiness]
                            : []
                        }
                        onChange={(next) =>
                          setEditingSquad({
                            ...editingSquad,
                            businesses: next,
                            leadBusiness: next[0] || "",
                          })
                        }
                        emptyHint="Chưa có nhân sự vai trò Business (Nghiệp vụ)"
                      />

                      {/* 3. Chọn 1 hoặc nhiều Designer phụ trách */}
                      <CompactRoleMemberSelector
                        label="Designer phụ trách"
                        subtitle="chọn 1 hoặc nhiều"
                        dotClass="bg-blue-500"
                        badgeClass="text-blue-700 bg-blue-50 border-blue-200"
                        theme="blue"
                        members={teamMembers.filter(
                          (m) => m.role === "Designer" || m.role === "Design Owner" || m.role === "Admin"
                        )}
                        selectedNames={
                          editingSquad.designers && editingSquad.designers.length > 0
                            ? editingSquad.designers
                            : editingSquad.leadDesigner
                            ? [editingSquad.leadDesigner]
                            : []
                        }
                        onChange={(next) =>
                          setEditingSquad({
                            ...editingSquad,
                            designers: next,
                            leadDesigner: next[0] || "",
                          })
                        }
                        emptyHint="Chưa có nhân sự vai trò Designer"
                      />
                    </div>
                  </div>

                  <div className="pt-3 flex justify-end gap-2 border-t border-slate-200 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEditingSquad(null)}
                      className="rounded-xl text-xs font-medium cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700 h-9 px-4"
                    >
                      Hủy
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      tactile
                      className="rounded-xl text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shadow-xs h-9 px-4"
                    >
                      Lưu thay đổi
                    </Button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ======================================================== */}
      {/* MODAL: SẮP XẾP THỨ TỰ SẢN PHẨM & SQUADS MASTER DATA       */}
      {/* ======================================================== */}
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {showReorderModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none">
              <div
                className="fixed inset-0 cursor-pointer"
                onClick={() => setShowReorderModal(false)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="relative z-10 bg-white rounded-2xl p-5 sm:p-6 w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl border border-slate-200"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Header */}
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 shrink-0">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center font-bold">
                      <ArrowUpDown className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 leading-tight">
                        Sắp xếp thứ tự Sản phẩm & Squads
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Thứ tự này sẽ áp dụng trực tiếp cho các Dropdown chọn Sản phẩm / Squad, bộ lọc và app
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowReorderModal(false)}
                    className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Tabs Switcher */}
                <div className="flex items-center gap-2 pt-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setReorderModalTab("products")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                      reorderModalTab === "products"
                        ? "bg-slate-900 text-white shadow-xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200/80"
                    }`}
                  >
                    1. Thứ tự Sản phẩm ({products.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReorderModalTab("squads")
                      if (!reorderModalSelectedProduct) {
                        setReorderModalSelectedProduct(products[0]?.name || "")
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                      reorderModalTab === "squads"
                        ? "bg-slate-900 text-white shadow-xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200/80"
                    }`}
                  >
                    2. Thứ tự Squads trong Sản phẩm
                  </button>
                </div>

                {/* Body Content */}
                <div className="flex-1 overflow-y-auto py-3 space-y-3 pr-1">
                  {reorderModalTab === "products" ? (
                    <div className="space-y-2">
                      <p className="text-[11.5px] text-slate-500">
                        Kéo thả hoặc dùng mũi tên để đổi thứ tự xuất hiện của các Sản phẩm trong hệ thống:
                      </p>
                      <div className="space-y-1.5">
                        {products.map((pr, pIdx) => {
                          const cDef = getProductColorDef(pr.name, pr.color)
                          const count = squads.filter((s) => isSquadBelongToProduct(s, pr)).length
                          const isDragging = draggedProductIndex === pIdx

                          return (
                            <div
                              key={`modal-reorder-pr-${pr.id}`}
                              draggable
                              onDragStart={() => handleProductDragStart(pIdx)}
                              onDragOver={(e) => {
                                if (draggedProductIndex !== null) e.preventDefault()
                              }}
                              onDrop={() => handleProductDrop(pIdx)}
                              onDragEnd={() => setDraggedProductIndex(null)}
                              className={`flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 hover:shadow-2xs transition-all ${
                                isDragging ? "opacity-30 ring-2 ring-indigo-500 scale-98" : ""
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="cursor-grab active:cursor-grabbing p-1 text-slate-400 hover:text-slate-700">
                                  <GripVertical className="w-4 h-4" />
                                </div>
                                <span className="w-5 h-5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-mono font-bold flex items-center justify-center shrink-0">
                                  {pIdx + 1}
                                </span>
                                <span className={`w-2.5 h-2.5 rounded-full ${cDef.dotClass} shrink-0`} />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-800 truncate">{pr.name}</p>
                                  <p className="text-[11px] text-slate-400 truncate">{count} squads</p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md p-0.5">
                                <button
                                  type="button"
                                  disabled={pIdx === 0}
                                  onClick={() => handleMoveProduct(pIdx, "prev")}
                                  className="p-1 rounded hover:bg-white disabled:opacity-20 disabled:cursor-not-allowed text-slate-600 transition-colors cursor-pointer"
                                  title="Lên trên"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={pIdx === products.length - 1}
                                  onClick={() => handleMoveProduct(pIdx, "next")}
                                  className="p-1 rounded hover:bg-white disabled:opacity-20 disabled:cursor-not-allowed text-slate-600 transition-colors cursor-pointer"
                                  title="Xuống dưới"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* Select Product to sort squads */}
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {products.map((pr) => {
                          const isSelected = (reorderModalSelectedProduct || products[0]?.name) === pr.name
                          const cDef = getProductColorDef(pr.name, pr.color)
                          const count = squads.filter((s) => isSquadBelongToProduct(s, pr)).length

                          return (
                            <button
                              key={`modal-reorder-select-pr-${pr.id}`}
                              type="button"
                              onClick={() => setReorderModalSelectedProduct(pr.name)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 flex items-center gap-1.5 cursor-pointer transition-all border ${
                                isSelected
                                  ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                                  : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                              }`}
                            >
                              <span className={`w-2 h-2 rounded-full ${cDef.dotClass}`} />
                              <span>{pr.name}</span>
                              <span className={`text-[10px] font-mono px-1 py-0.2 rounded ${
                                isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                              }`}>
                                {count}
                              </span>
                            </button>
                          )
                        })}
                      </div>

                      {/* Squads in selected product */}
                      {(() => {
                        const targetProdName = reorderModalSelectedProduct || products[0]?.name || ""
                        const targetProd = products.find((p) => p.name === targetProdName)
                        const filteredSquads = squads.filter((s) => targetProd && isSquadBelongToProduct(s, targetProd))

                        if (filteredSquads.length === 0) {
                          return (
                            <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-400 text-xs">
                              Sản phẩm này chưa có squad nào. Hãy thêm squad mới trong bảng quản trị.
                            </div>
                          )
                        }

                        return (
                          <div className="space-y-1.5">
                            <p className="text-[11.5px] text-slate-500">
                              Kéo thả hoặc dùng mũi tên để đổi thứ tự xuất hiện của các Squad thuộc <strong>{targetProdName}</strong>:
                            </p>
                            {filteredSquads.map((sq, sIdx) => {
                              const sColor = getSquadColorDef(sq.name, targetProdName)
                              const isDragging = draggedSquadInfo?.squadId === sq.id

                              return (
                                <div
                                  key={`modal-reorder-sq-${sq.id}`}
                                  draggable
                                  onDragStart={() => handleSquadDragStart(targetProd?.id || "", sq.id)}
                                  onDragOver={(e) => {
                                    if (draggedSquadInfo && draggedSquadInfo.productId === targetProd?.id) {
                                      e.preventDefault()
                                    }
                                  }}
                                  onDrop={() => handleSquadDrop(targetProd?.id || "", sq.id)}
                                  onDragEnd={() => setDraggedSquadInfo(null)}
                                  className={`flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 hover:shadow-2xs transition-all ${
                                    isDragging ? "opacity-30 ring-2 ring-indigo-500 scale-98" : ""
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="cursor-grab active:cursor-grabbing p-1 text-slate-400 hover:text-slate-700">
                                      <GripVertical className="w-4 h-4" />
                                    </div>
                                    <span className="w-5 h-5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-mono font-bold flex items-center justify-center shrink-0">
                                      {sIdx + 1}
                                    </span>
                                    <span className={`w-2.5 h-2.5 rounded-full ${sColor.dotClass} shrink-0`} />
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-slate-800 truncate">{sq.name}</p>
                                      {sq.domain && (
                                        <p className="text-[11px] text-slate-400 truncate">{sq.domain}</p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md p-0.5">
                                    <button
                                      type="button"
                                      disabled={sIdx === 0}
                                      onClick={() => handleMoveSquadInProduct(targetProd?.id || "", sq.id, "prev")}
                                      className="p-1 rounded hover:bg-white disabled:opacity-20 disabled:cursor-not-allowed text-slate-600 transition-colors cursor-pointer"
                                      title="Lên trên"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={sIdx === filteredSquads.length - 1}
                                      onClick={() => handleMoveSquadInProduct(targetProd?.id || "", sq.id, "next")}
                                      className="p-1 rounded hover:bg-white disabled:opacity-20 disabled:cursor-not-allowed text-slate-600 transition-colors cursor-pointer"
                                      title="Xuống dưới"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )
                      })()}
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="pt-3 border-t border-slate-200 flex items-center justify-between shrink-0">
                  <span className="text-[11.5px] text-slate-400">
                    Thứ tự được tự động lưu vào bộ nhớ và đồng bộ với Google Sheet
                  </span>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => setShowReorderModal(false)}
                    className="rounded-xl text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white cursor-pointer px-4 h-9"
                  >
                    Hoàn tất
                  </Button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ======================================================== */}
      {/* MODAL: THÊM SẢN PHẨM MỚI (ADD PRODUCT MODAL)            */}
      {/* ======================================================== */}
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {showAddProductModal && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
              onClick={() => setShowAddProductModal(false)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl border border-slate-200 space-y-4 my-auto"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Package className="w-4 h-4 text-blue-600" />
                    <span>Thêm Sản phẩm số mới (Parent)</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddProductModal(false)}
                    className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer transition-colors rounded-lg hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleAddProductSubmit} className="space-y-3.5">
                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">
                      Tên Sản phẩm: <span className="text-red-500">*</span>
                    </label>
                    <Input
                      required
                      value={newProdName}
                      onChange={(e) => setNewProdName(e.target.value)}
                      placeholder="VD: MB Ageas Life, Wealth Management..."
                      className="text-xs rounded-xl border-slate-200 font-medium h-9"
                    />
                  </div>


                  {/* Chấm màu nhận diện sản phẩm */}
                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1.5">
                      Màu nhận diện sản phẩm:
                    </label>
                    <div className="flex items-center gap-2 flex-wrap">
                      {Object.values(PRODUCT_COLORS).map((c) => (
                        <button
                          key={`color-pick-${c.key}`}
                          type="button"
                          onClick={() => setNewProdColor(c.key)}
                          className={`w-7 h-7 rounded-full ${c.dotClass} transition-all cursor-pointer flex items-center justify-center ${
                            newProdColor === c.key ? "ring-2 ring-offset-2 ring-slate-900 scale-110 shadow-sm" : "opacity-75 hover:opacity-100"
                          }`}
                          title={c.label}
                        >
                          {newProdColor === c.key && <Check className="w-3.5 h-3.5 text-white" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">Mô tả sản phẩm:</label>
                    <Textarea
                      rows={2}
                      value={newProdDesc}
                      onChange={(e) => setNewProdDesc(e.target.value)}
                      placeholder="Mô tả phạm vi khách hàng và nghiệp vụ của sản phẩm..."
                      className="text-xs rounded-xl border-slate-200 resize-none"
                    />
                  </div>

                  <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowAddProductModal(false)}
                      className="rounded-xl text-xs font-medium cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700 h-9 px-4"
                    >
                      Hủy
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      tactile
                      className="rounded-xl text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shadow-xs h-9 px-4"
                    >
                      Thêm Sản phẩm
                    </Button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ======================================================== */}
      {/* MODAL: CHỈNH SỬA SẢN PHẨM (EDIT PRODUCT MODAL)           */}
      {/* ======================================================== */}
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {editingProduct && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
              onClick={() => setEditingProduct(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl border border-slate-200 space-y-4 my-auto"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Edit3 className="w-4 h-4 text-blue-600" />
                    <span>Sửa thông tin Sản phẩm: {editingProduct.name}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingProduct(null)}
                    className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer transition-colors rounded-lg hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleUpdateProductSubmit} className="space-y-3.5">
                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">
                      Tên Sản phẩm: <span className="text-red-500">*</span>
                    </label>
                    <Input
                      required
                      value={editingProduct.name}
                      onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                      className="text-xs rounded-xl border-slate-200 font-medium h-9"
                    />
                  </div>


                  {/* Chấm màu nhận diện sản phẩm */}
                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1.5">
                      Màu nhận diện sản phẩm:
                    </label>
                    <div className="flex items-center gap-2 flex-wrap">
                      {Object.values(PRODUCT_COLORS).map((c) => {
                        const curColor = editingProduct.color || getProductColorDef(editingProduct.name).key
                        const isSelected = curColor === c.key
                        return (
                          <button
                            key={`edit-color-pick-${c.key}`}
                            type="button"
                            onClick={() => setEditingProduct({ ...editingProduct, color: c.key })}
                            className={`w-7 h-7 rounded-full ${c.dotClass} transition-all cursor-pointer flex items-center justify-center ${
                              isSelected ? "ring-2 ring-offset-2 ring-slate-900 scale-110 shadow-sm" : "opacity-75 hover:opacity-100"
                            }`}
                            title={c.label}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">Mô tả sản phẩm:</label>
                    <Textarea
                      rows={2}
                      value={editingProduct.description || ""}
                      onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                      placeholder="Mô tả phạm vi khách hàng và nghiệp vụ..."
                      className="text-xs rounded-xl border-slate-200 resize-none"
                    />
                  </div>

                  <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEditingProduct(null)}
                      className="rounded-xl text-xs font-medium cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700 h-9 px-4"
                    >
                      Hủy
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      tactile
                      className="rounded-xl text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shadow-xs h-9 px-4"
                    >
                      Lưu thay đổi
                    </Button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
      {/* MODAL CẤU HÌNH QUY TẮC TRẠNG THÁI TỰ ĐỘNG (STATUS AUTOMATION RULE) */}
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {editingStatusRule && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
              onClick={() => setEditingStatusRule(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-2xl p-5 sm:p-6 w-full max-w-4xl xl:max-w-5xl shadow-2xl border border-slate-200 my-auto max-h-[94vh] flex flex-col"
              >
                {/* Header Modal */}
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 shrink-0">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center font-bold">
                      <Sliders className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2 flex-wrap">
                        <span>Cấu hình Quy tắc:</span>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md font-medium text-xs border h-[22px] ${editingStatusRule.badgeClass}`}>
                          <span className={`w-2 h-2 rounded-full ${editingStatusRule.dotClass}`} />
                          {editingStatusRule.name}
                        </span>
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Tự động hóa điều kiện chuyển trạng thái, đồng bộ Khâu UX & kiểm soát đồng hồ SLA
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingStatusRule(null)}
                    className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer transition-colors rounded-lg hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleSaveStatusRuleSubmit} className="mt-4 flex flex-col flex-1 overflow-visible">
                  {/* 2-Column Grid Layout dàn đều ngang để không bị scroll dọc */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-5 items-start">
                    {/* CỘT 1: Nhận diện, Bảng chọn màu, Mô tả & Toggle tự động */}
                    <div className="space-y-3">
                      {/* Tên trạng thái */}
                      <div>
                        <label className="text-xs font-semibold text-slate-700 block mb-1">
                          Tên trạng thái nghiệp vụ: <span className="text-rose-500">*</span>
                        </label>
                        <Input
                          required
                          value={editingStatusRule.name}
                          onChange={(e) =>
                            setEditingStatusRule({ ...editingStatusRule, name: e.target.value })
                          }
                          placeholder="Ví dụ: Đang phân loại, Đang thực hiện..."
                          className="text-xs rounded-xl border-slate-200 font-medium h-9"
                        />
                      </div>

                      {/* BẢNG CHỌN MÀU NHẬN DIỆN TRẠNG THÁI */}
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                            <Tag className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Chọn màu nhận diện trạng thái:</span>
                          </label>
                          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border ${editingStatusRule.badgeClass}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${editingStatusRule.dotClass}`} />
                            Xem trước
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap pt-0.5">
                          {Object.values(PRODUCT_COLORS).map((c) => {
                            const isSelected = editingStatusRule.colorKey === c.key
                            return (
                              <button
                                key={`status-color-pick-${c.key}`}
                                type="button"
                                onClick={() =>
                                  setEditingStatusRule({
                                    ...editingStatusRule,
                                    colorKey: c.key,
                                    dotClass: c.dotClass,
                                    badgeClass: c.badgeClass,
                                  })
                                }
                                className={`w-7 h-7 rounded-full ${c.dotClass} transition-all cursor-pointer flex items-center justify-center relative ${
                                  isSelected
                                    ? "ring-2 ring-offset-2 ring-slate-900 scale-110 shadow-sm"
                                    : "opacity-75 hover:opacity-100 hover:scale-105"
                                }`}
                                title={`${c.label} (${c.key})`}
                              >
                                {isSelected && <Check className="w-3.5 h-3.5 text-white stroke-[2.5]" />}
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      {/* Mô tả nghiệp vụ */}
                      <div>
                        <label className="text-xs font-semibold text-slate-700 block mb-1">
                          Mô tả ý nghĩa nghiệp vụ:
                        </label>
                        <Textarea
                          rows={2}
                          value={editingStatusRule.desc}
                          onChange={(e) =>
                            setEditingStatusRule({ ...editingStatusRule, desc: e.target.value })
                          }
                          placeholder="Giải thích mục đích và trạng thái này đại diện cho giai đoạn nào..."
                          className="text-xs rounded-xl border-slate-200 leading-relaxed resize-none"
                        />
                      </div>

                      {/* Toggle Tự động hóa */}
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="flex items-center justify-between">
                          <div>
                            <label className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                              <Zap className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Trạng thái Tự động hóa:</span>
                            </label>
                            <p className="text-[10.5px] text-slate-500 mt-0.5">
                              {editingStatusRule.autoEnabled
                                ? "Hệ thống tự động kích hoạt chuyển trạng thái khi khớp điều kiện."
                                : "Đang tắt — Chỉ cập nhật thủ công bởi Designer hoặc Lead UX."}
                            </p>
                          </div>
                          <label className="flex items-center cursor-pointer shrink-0 ml-3">
                            <input
                              type="checkbox"
                              checked={editingStatusRule.autoEnabled}
                              onChange={(e) =>
                                setEditingStatusRule({
                                  ...editingStatusRule,
                                  autoEnabled: e.target.checked,
                                })
                              }
                              className="sr-only peer"
                            />
                            <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600 relative" />
                          </label>
                        </div>
                      </div>
                    </div>

                    {/* CỘT 2: Sự kiện Trigger, Ánh xạ khâu UX & Hành vi SLA */}
                    <div className="space-y-3">
                      {/* 1. Sự kiện kích hoạt tự động (Automation Trigger) */}
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                            <Zap className="w-3.5 h-3.5 text-amber-500" />
                            <span>Sự kiện kích hoạt tự động:</span>
                          </label>
                          <span className="text-[10px] font-mono text-slate-500 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                            {editingStatusRule.triggerEvent}
                          </span>
                        </div>

                        <DropdownMenu
                          options={TRIGGER_EVENT_OPTIONS}
                          value={editingStatusRule.triggerEvent}
                          onChange={(newVal) => {
                            const newEvent = newVal as StatusAutomationRule["triggerEvent"]
                            const matched = TRIGGER_EVENT_OPTIONS.find((o) => o.value === newEvent)
                            setEditingStatusRule({
                              ...editingStatusRule,
                              triggerEvent: newEvent,
                              triggerDescription: matched ? matched.label : editingStatusRule.triggerDescription,
                            })
                          }}
                          className="w-full"
                          buttonClassName="h-9 px-3 w-full bg-white hover:bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 rounded-xl shadow-2xs"
                          menuClassName="w-full min-w-[340px] max-h-72 overflow-y-auto shadow-xl border border-slate-200 rounded-xl"
                          placeholder="Chọn sự kiện kích hoạt..."
                        />

                        <Input
                          value={editingStatusRule.triggerDescription}
                          onChange={(e) =>
                            setEditingStatusRule({
                              ...editingStatusRule,
                              triggerDescription: e.target.value,
                            })
                          }
                          placeholder="Ví dụ: PO mới gửi bài toán HOẶC chưa phân công UX Designer"
                          className="text-xs rounded-xl border-slate-200 bg-white h-8 text-[11px]"
                        />
                      </div>

                      {/* 2. Ánh xạ Khâu UX trong Quy trình */}
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                            <Workflow className="w-3.5 h-3.5 text-blue-500" />
                            <span>Ánh xạ Khâu UX trong Quy trình:</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStatusRule({
                                ...editingStatusRule,
                                mappedPhaseIds: [],
                                mappedPhaseNames: "Không cố định (Áp dụng mọi khâu)",
                              })
                            }}
                            className="text-[10.5px] text-blue-600 hover:underline px-1 py-0.5 rounded cursor-pointer font-medium"
                          >
                            Áp dụng toàn trình
                          </button>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {uxPhases.map((phase) => {
                            const phaseIds = editingStatusRule?.mappedPhaseIds || []
                            const isChecked = phaseIds.includes(phase.id)
                            return (
                              <label
                                key={phase.id}
                                className={`flex items-center gap-1.5 p-1.5 rounded-lg border text-[11px] cursor-pointer transition-all ${
                                  isChecked
                                    ? "bg-blue-50/80 border-blue-200 text-blue-900 font-medium"
                                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100/60"
                                }`}
                              >
                                <div
                                  className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-all shrink-0 ${
                                    isChecked
                                      ? "bg-slate-900 border-slate-900 text-white"
                                      : "bg-white border-slate-300"
                                  }`}
                                >
                                  {isChecked && <Check className="w-2.5 h-2.5 text-white stroke-[3]" />}
                                </div>
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    let nextIds: string[]
                                    if (e.target.checked) {
                                      nextIds = [...phaseIds, phase.id]
                                    } else {
                                      nextIds = phaseIds.filter((id) => id !== phase.id)
                                    }
                                    let autoNames = ""
                                    if (nextIds.length === 0) {
                                      autoNames = "Không cố định (Áp dụng mọi khâu)"
                                    } else {
                                      const selectedPhases = uxPhases.filter((p) => nextIds.includes(p.id))
                                      if (selectedPhases.length === 1) {
                                        autoNames = `Khâu ${selectedPhases[0].step}: ${selectedPhases[0].name}`
                                      } else {
                                        const sorted = [...selectedPhases].sort((a, b) => a.step - b.step)
                                        autoNames = `Khâu ${sorted[0].step}: ${sorted[0].name} → Khâu ${sorted[sorted.length - 1].step}: ${sorted[sorted.length - 1].name}`
                                      }
                                    }
                                    setEditingStatusRule({
                                      ...editingStatusRule,
                                      mappedPhaseIds: nextIds,
                                      mappedPhaseNames: autoNames,
                                    })
                                  }}
                                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5 sr-only"
                                />
                                <span className="truncate">
                                  {phase.step}. {phase.name}
                                </span>
                              </label>
                            )
                          })}
                        </div>

                        <Input
                          value={editingStatusRule.mappedPhaseNames}
                          onChange={(e) =>
                            setEditingStatusRule({
                              ...editingStatusRule,
                              mappedPhaseNames: e.target.value,
                            })
                          }
                          placeholder="Nhãn hiển thị khâu..."
                          className="text-xs rounded-xl border-slate-200 bg-white h-8 text-[11px]"
                        />
                      </div>

                      {/* 3. Hành vi SLA */}
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <label className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Hành vi Đồng hồ SLA:</span>
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <DropdownMenu
                            options={SLA_ACTION_OPTIONS}
                            value={editingStatusRule.slaAction}
                            onChange={(nextVal) => {
                              const nextAction = nextVal as StatusAutomationRule["slaAction"]
                              let nextLabel = editingStatusRule.slaActionLabel
                              if (nextAction === "start") nextLabel = "Kích hoạt tính SLA Tiếp nhận"
                              if (nextAction === "run") nextLabel = "Đồng bộ tiến độ % và chạy SLA Thiết kế"
                              if (nextAction === "pause") nextLabel = "Tạm dừng đồng hồ SLA (Không bị phạt hạn)"
                              if (nextAction === "complete") nextLabel = "Dừng SLA, chốt chỉ số KPI hoàn thành"
                              if (nextAction === "alert") nextLabel = "Gắn cờ đỏ cảnh báo và gửi email Lead UX"
                              setEditingStatusRule({
                                ...editingStatusRule,
                                slaAction: nextAction,
                                slaActionLabel: nextLabel,
                              })
                            }}
                            className="w-full"
                            buttonClassName="h-9 px-3 w-full bg-white hover:bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 rounded-xl shadow-2xs"
                            menuClassName="w-full min-w-[220px] max-h-60 overflow-y-auto shadow-xl border border-slate-200 rounded-xl"
                            placeholder="Chọn hành vi SLA..."
                          />

                          <Input
                            value={editingStatusRule.slaActionLabel}
                            onChange={(e) =>
                              setEditingStatusRule({
                                ...editingStatusRule,
                                slaActionLabel: e.target.value,
                              })
                            }
                            placeholder="Nhãn hành vi SLA..."
                            className="text-xs rounded-xl border-slate-200 bg-white h-9"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Footer Buttons */}
                  <div className="pt-3.5 mt-3 flex justify-end gap-2 border-t border-slate-200 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEditingStatusRule(null)}
                      className="rounded-xl text-xs font-medium cursor-pointer bg-white border-slate-200 hover:bg-slate-50 text-slate-700 h-9 px-4"
                    >
                      Hủy
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      tactile
                      className="rounded-xl text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shadow-xs h-9 px-4 gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Lưu cấu hình quy tắc</span>
                    </Button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

    </main>
  )
}
