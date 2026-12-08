import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  isPlannerLandingRole,
  parseHashRoute,
  resolvePostLoginRoute,
  resolveRoleDefaultPage,
} from "../src/lib/postLoginRouting.ts"

const allowAll = () => true

// 1. Empty hash + Admin / Designer / Design Owner -> calendar (#calendar)
for (const role of ["Admin", "Designer", "Design Owner", "designer owner"]) {
  const res = resolvePostLoginRoute({ role, rawHash: "", isPageAllowed: allowAll })
  assert.deepEqual(res, {
    page: "calendar",
    hash: "#calendar",
    preservedDeepLink: false,
  })
  assert.equal(isPlannerLandingRole(role), true)
}

// 2. Empty hash + PO / Business -> overview (#overview)
for (const role of ["PO", "Business"]) {
  const res = resolvePostLoginRoute({ role, rawHash: "", isPageAllowed: allowAll })
  assert.deepEqual(res, {
    page: "overview",
    hash: "#overview",
    preservedDeepLink: false,
  })
  assert.equal(isPlannerLandingRole(role), false)
}

// 3. Designer with calendar disabled -> falls back to overview -> track -> create
assert.equal(
  resolveRoleDefaultPage("Designer", (p) => p !== "calendar"),
  "overview"
)
assert.equal(
  resolveRoleDefaultPage("Designer", (p) => p !== "calendar" && p !== "overview"),
  "track"
)
assert.equal(
  resolveRoleDefaultPage("Designer", (p) => p === "create"),
  "create"
)

// 4. Deep-link #track?requestId=REQ-123 + Designer (allowed) -> preserved with query
assert.deepEqual(
  resolvePostLoginRoute({
    role: "Designer",
    rawHash: "#track?requestId=REQ-123",
    isPageAllowed: allowAll,
  }),
  {
    page: "track",
    hash: "#track?requestId=REQ-123",
    preservedDeepLink: true,
  }
)

// 5. Deep-link #manage?tab=users + Admin (allowed) -> preserved
assert.deepEqual(
  resolvePostLoginRoute({
    role: "Admin",
    rawHash: "#manage?tab=users",
    isPageAllowed: allowAll,
  }),
  {
    page: "manage",
    hash: "#manage?tab=users",
    preservedDeepLink: true,
  }
)

// 6. Deep-link #manage?tab=users + PO (disallowed) -> overview
assert.deepEqual(
  resolvePostLoginRoute({
    role: "PO",
    rawHash: "#manage?tab=users",
    isPageAllowed: allowAll,
  }),
  {
    page: "overview",
    hash: "#overview",
    preservedDeepLink: false,
  }
)

// 7. Alias deep-links #admin?tab=squads (Admin) and #planner?view=week (Designer)
assert.deepEqual(
  resolvePostLoginRoute({
    role: "Admin",
    rawHash: "#admin?tab=squads",
    isPageAllowed: allowAll,
  }),
  {
    page: "manage",
    hash: "#manage?tab=squads",
    preservedDeepLink: true,
  }
)
assert.deepEqual(
  resolvePostLoginRoute({
    role: "Designer",
    rawHash: "#planner?view=week",
    isPageAllowed: allowAll,
  }),
  {
    page: "calendar",
    hash: "#calendar?view=week",
    preservedDeepLink: true,
  }
)

// 8. Invalid hash #unknown + Admin -> calendar, not preserved
assert.deepEqual(parseHashRoute("#unknown"), { page: null, query: "" })
assert.deepEqual(
  resolvePostLoginRoute({
    role: "Admin",
    rawHash: "#unknown",
    isPageAllowed: allowAll,
  }),
  {
    page: "calendar",
    hash: "#calendar",
    preservedDeepLink: false,
  }
)

// 9. Static source invariants (prevent regression to double-jump & premature unmount)
const otpSrc = readFileSync(new URL("../src/services/otpAuthService.ts", import.meta.url), "utf8")
const loginGateSrc = readFileSync(new URL("../src/components/auth/LoginGate.tsx", import.meta.url), "utf8")
const appSrc = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8")

const navIdx = otpSrc.indexOf("if (data.nav_items)")
const saveIdx = otpSrc.indexOf("let session = saveSession(", otpSrc.indexOf("export async function verifyTeamsOtp"))
assert.ok(navIdx > 0 && saveIdx > navIdx, "verifyTeamsOtp must persist nav_items before saveSession")
assert.ok(
  otpSrc.includes("{ suppressEvents: true }"),
  "verifyTeamsOtp / bypass must suppress premature auth_session_changed events"
)

assert.equal(
  loginGateSrc.includes("syncNavConfigFastOnLogin"),
  false,
  "LoginGate must not await syncNavConfigFastOnLogin (Style 2 instant entry)"
)
assert.equal(
  loginGateSrc.includes("isSyncing"),
  false,
  "LoginGate must not render blocking isSyncing screen"
)

assert.ok(
  appSrc.includes("clearUrlHash()"),
  "App handleLogout must clear URL hash instead of forcing #overview"
)
assert.equal(
  appSrc.includes('window.location.hash = "#overview"'),
  false,
  "App must not hardcode #overview on logout"
)
assert.match(
  appSrc,
  /if \(!current\) \{\r?\n\s+return/,
  "syncFromHash must preserve #manage/#admin deep-link when logged out"
)

console.log("✅ All post-login routing & regression invariant tests passed!")
