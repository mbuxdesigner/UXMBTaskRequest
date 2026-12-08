import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  applyMemberAllocationToSquads,
  syncSquadsWithMembers,
  reconcileMembersAfterSquadEdit,
  isExactNormalizedName,
  isWordBoundaryNameMatch,
  normalizeAllocationList,
  PLACEHOLDER_SQUADS,
} from "../src/lib/memberSquadSync.ts"

const products = [
  { id: "prod-1", name: "APP MB" },
  { id: "prod-2", name: "MBseller" },
  { id: "prod-3", name: "CRM" },
]

const baseSquads = [
  {
    id: "sq-1",
    name: "Core",
    productName: "APP MB",
    productId: "prod-1",
    pos: ["Nguyễn Yến My"],
    leadPo: "Nguyễn Yến My",
    businesses: [],
    leadBusiness: "",
    designers: ["Triết"],
    leadDesigner: "Triết",
  },
  {
    id: "sq-2",
    name: "Core",
    productName: "MBseller",
    productId: "prod-2",
    pos: [],
    leadPo: "",
    businesses: [],
    leadBusiness: "",
    designers: [],
    leadDesigner: "",
  },
  {
    id: "sq-3",
    name: "SME",
    productName: "CRM",
    productId: "prod-3",
    pos: [],
    leadPo: "",
    businesses: [],
    leadBusiness: "",
    designers: [],
    leadDesigner: "",
  },
]

// 1. Add Designer / PO / Business & disambiguate duplicate squad names by product
{
  let squads = applyMemberAllocationToSquads(baseSquads, {
    name: "Lê Thị Thu Trang",
    role: "Designer",
    squads: ["Core"],
    products: ["MBseller"],
  }, { mode: "add", products })

  assert.deepEqual(squads[0].designers, ["Triết"], "Designer allocated to MBseller Core must not be added to APP MB Core")
  assert.deepEqual(squads[1].designers, ["Lê Thị Thu Trang"], "Designer must be added to MBseller Core")
  assert.equal(squads[1].leadDesigner, "Lê Thị Thu Trang")

  squads = applyMemberAllocationToSquads(squads, {
    name: "Trần Mai Lan",
    role: "PO",
    squads: ["SME"],
    products: ["CRM"],
  }, { mode: "add", products })

  assert.deepEqual(squads[2].pos, ["Trần Mai Lan"])
  assert.equal(squads[2].leadPo, "Trần Mai Lan")

  squads = applyMemberAllocationToSquads(squads, {
    name: "Nguyễn Minh Tuấn",
    role: "Business",
    squads: ["SME"],
    products: ["CRM"],
  }, { mode: "add", products })

  assert.deepEqual(squads[2].businesses, ["Nguyễn Minh Tuấn"])
  assert.equal(squads[2].leadBusiness, "Nguyễn Minh Tuấn")
}

// 2. Sheet pull reconciliation ignores placeholders and is idempotent
{
  const membersFromSheet = [
    {
      name: "Admin Quản Trị",
      role: "Admin",
      squads: ["All Squads"],
      products: ["Toàn hàng"],
    },
    {
      name: "Nhân Sự Mới",
      role: "Designer",
      squads: ["Chưa phân bổ"],
      products: ["Chưa gán"],
    },
    {
      name: "Phạm Văn A",
      role: "PO",
      squads: ["SME"],
      products: ["CRM"],
    },
  ]

  const once = syncSquadsWithMembers(baseSquads, membersFromSheet, products)
  const twice = syncSquadsWithMembers(once, membersFromSheet, products)

  assert.deepEqual(once[0].designers, ["Triết"], "Placeholder squads must not pollute existing squads")
  assert.deepEqual(once[2].pos, ["Phạm Văn A"])
  assert.deepEqual(twice, once, "Repeated Sheet pulls must be idempotent without duplicates")
}

// 3. Vietnamese name matching non-collision
{
  assert.equal(isWordBoundaryNameMatch("An", "Nguyễn Hoàng Anh"), false, "Substring 'An' must not match 'Anh'")
  assert.equal(isWordBoundaryNameMatch("Lê Thị Thu Trang", "Trang"), true, "Full name suffix match should still work")
  assert.equal(isExactNormalizedName("Trang", "Hoàng Thu Trang"), false, "Exact match must not collide short/full names")
  assert.equal(isExactNormalizedName("Lê Thị Thu Trang (UX)", "  lê thị thu trang "), true)
}

// 4. Member edit (replace mode: rename, role change, squad change) and delete (remove mode)
{
  const initial = applyMemberAllocationToSquads(baseSquads, {
    name: "Hoàng Thu Trang",
    role: "Designer",
    squads: ["SME"],
    products: ["CRM"],
  }, { mode: "add", products })

  const edited = applyMemberAllocationToSquads(initial, {
    name: "Hoàng Thu Trang Updated",
    role: "PO",
    squads: ["Core"],
    products: ["MBseller"],
  }, {
    mode: "replace",
    previousName: "Hoàng Thu Trang",
    previousRole: "Designer",
    products,
  })

  assert.deepEqual(edited[2].designers, [], "Old squad must have old designer removed")
  assert.deepEqual(edited[1].pos, ["Hoàng Thu Trang Updated"], "New squad & new role bucket must contain updated name")

  const deleted = applyMemberAllocationToSquads(edited, {
    name: "Hoàng Thu Trang Updated",
    role: "PO",
    squads: ["Core"],
    products: ["MBseller"],
  }, { mode: "remove", products })

  assert.deepEqual(deleted[1].pos, [], "Deleted member must be removed from all squads")
  assert.equal(deleted[1].leadPo, "")
}

// 5. Squad edit removal must not resurrect removed member on next Sheet pull
{
  const prevSquad = {
    id: "sq-3",
    name: "SME",
    productName: "CRM",
    productId: "prod-3",
    pos: [],
    businesses: [],
    designers: ["Lê Thị Thu Trang"],
    leadDesigner: "Lê Thị Thu Trang",
  }
  const nextSquad = {
    ...prevSquad,
    designers: [],
    leadDesigner: "",
  }
  const updatedSquads = [baseSquads[0], baseSquads[1], nextSquad]
  const members = [
    {
      id: "m-1",
      name: "Lê Thị Thu Trang",
      role: "Designer",
      squad: "SME",
      squads: ["SME"],
      products: ["CRM"],
    },
  ]

  const reconciledMembers = reconcileMembersAfterSquadEdit(members, updatedSquads, prevSquad, nextSquad)
  assert.deepEqual(reconciledMembers[0].squads, ["Chưa phân bổ"])
  assert.deepEqual(reconciledMembers[0].products, ["Chưa gán"])

  const afterPull = syncSquadsWithMembers(updatedSquads, reconciledMembers, products)
  assert.deepEqual(afterPull[2].designers, [], "Removed member must not be resurrected after squad edit")
}

// 6. Allocation list normalization
{
  assert.deepEqual(
    normalizeAllocationList("Core, SME; core, All Squads,  ", PLACEHOLDER_SQUADS),
    ["Core", "SME"]
  )
}

// 7. displayName-only members, case-insensitive roles, and CRM 8-PO reconciliation scenario
{
  const crmSquads = [
    { id: "sq-sme", name: "SME", productName: "CRM", pos: ["PO1", "PO2", "PO3", "PO4", "PO5", "PO6", "PO7", "PO8"], designers: [] },
    { id: "sq-indiv", name: "INDIV", productName: "CRM", pos: ["PO1", "PO2", "PO3", "PO4"], designers: [] },
    { id: "sq-crm", name: "CRM", productName: "CRM", pos: ["PO1", "PO2", "PO3", "PO4"], designers: [] },
  ]
  const crmMembers = [
    { displayName: "PO5", role: "po", squads: ["SME", "INDIV", "CRM"], products: ["CRM"] },
    { displayName: "PO6", role: "Product Owner", squads: ["SME", "INDIV", "CRM"], products: ["CRM"] },
    { displayName: "PO7", role: "PO", squads: ["SME", "INDIV", "CRM"], products: ["CRM"] },
    { displayName: "PO8", role: "PO", squads: ["SME", "INDIV", "CRM"], products: ["CRM"] },
    { displayName: "Biz1", role: "business", squads: ["SME"], products: ["CRM"] },
  ]
  const reconciled = syncSquadsWithMembers(crmSquads, crmMembers, [{ id: "p-crm", name: "CRM" }])
  assert.equal(reconciled[0].pos.length, 8)
  assert.equal(reconciled[1].pos.length, 8, "INDIV must receive all 4 missing POs")
  assert.equal(reconciled[2].pos.length, 8, "CRM must receive all 4 missing POs")
  assert.deepEqual(reconciled[0].businesses, ["Biz1"])
}

console.log("✓ memberSquadSync unit tests passed")

// 8. Source contract checks
const addModalSrc = readFileSync(new URL("../src/components/common/AddMemberModal.tsx", import.meta.url), "utf8")
assert.match(addModalSrc, /applyMemberAllocationToSquads/, "AddMemberModal must project new member into squads")
assert.match(addModalSrc, /syncMasterDataToSheet/, "AddMemberModal must sync updated squads to Google Sheet")
assert.match(addModalSrc, /admin_team_squads_updated/, "AddMemberModal must broadcast squad update event")

const quanLySrc = readFileSync(new URL("../src/pages/QuanLyPage.tsx", import.meta.url), "utf8")
assert.match(quanLySrc, /syncSquadsWithMembers/, "QuanLyPage must reconcile pulled members into squads")
assert.match(quanLySrc, /reconcileMembersAfterSquadEdit/, "QuanLyPage must reconcile members when editing/deleting squads")
assert.match(quanLySrc, /healSyncResult\s*=\s*await\s+syncMasterDataToSheet/, "QuanLyPage must await self-healing syncMasterDataToSheet on pull")
assert.match(quanLySrc, /const reconciledSquads = syncSquadsWithMembers\(squads,\s*teamMembers,\s*products\)/, "QuanLyPage must reconcile squads in handleSyncAllSettings")

const otpAuthSrc = readFileSync(new URL("../src/services/otpAuthService.ts", import.meta.url), "utf8")
assert.match(otpAuthSrc, /syncSquadsWithMembers/, "otpAuthService must reconcile squads with team_members on login bootstrap")

const gasSrc = readFileSync(new URL("../google-apps-script-backend.js", import.meta.url), "utf8")
assert.match(gasSrc, /readMasterDataFromSettingsSheet\(rawSettings\)[\s\S]*USERS_LIST/, "GAS getOrInitTeamMembers must support chunked USERS_LIST")

console.log("✓ member-squad sync source contract checks passed")
