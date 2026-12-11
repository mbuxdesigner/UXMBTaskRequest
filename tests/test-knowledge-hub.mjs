import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  canCommentOnKnowledge,
  canCreateKnowledge,
  canDeleteKnowledgeComment,
  canDeleteKnowledgeItem,
  canEditKnowledgeItem,
  canLockKnowledgeComments,
  canViewKnowledgeItem,
} from "../src/lib/knowledgePermissions.ts"
import { parseHashRoute } from "../src/lib/postLoginRouting.ts"
import { normalizeNavOrderConfig, normalizeRoleNavConfig } from "../src/config/navVisibilityConfig.ts"

const admin = { role: "Admin", teamsEmail: "admin@mbbank.com.vn" }
const owner = { role: "Design Owner", teamsEmail: "owner@mbbank.com.vn" }
const designerA = { role: "Designer", teamsEmail: "designera@mbbank.com.vn" }
const designerB = { role: "Designer", teamsEmail: "designerb@mbbank.com.vn" }
const po = { role: "PO", teamsEmail: "po@mbbank.com.vn" }
const biz = { role: "Business", teamsEmail: "biz@mbbank.com.vn" }

// 1. Creation & Commenting roles
assert.equal(canCreateKnowledge(admin.role), true)
assert.equal(canCreateKnowledge(owner.role), true)
assert.equal(canCreateKnowledge(designerA.role), true)
assert.equal(canCreateKnowledge(po.role), false)
assert.equal(canCreateKnowledge(biz.role), false)

assert.equal(canCommentOnKnowledge(designerA.role, { commentsLocked: false }), true)
assert.equal(canCommentOnKnowledge(designerA.role, { commentsLocked: true }), false)
assert.equal(canCommentOnKnowledge(po.role, { commentsLocked: false }), false)
assert.equal(canLockKnowledgeComments(admin.role), true)
assert.equal(canLockKnowledgeComments(owner.role), false)
assert.equal(canLockKnowledgeComments(designerA.role), false)

// 2. Visibility matrix (draft, internal, all, custom)
const draftItem = { status: "draft", visibility: "all", authorEmail: "designera@mbbank.com.vn" }
assert.equal(canViewKnowledgeItem(designerA, draftItem), true)
assert.equal(canViewKnowledgeItem(admin, draftItem), true)
assert.equal(canViewKnowledgeItem(designerB, draftItem), false)
assert.equal(canViewKnowledgeItem(po, draftItem), false)

const internalItem = { status: "published", visibility: "internal", authorEmail: "designera@mbbank.com.vn" }
assert.equal(canViewKnowledgeItem(admin, internalItem), true)
assert.equal(canViewKnowledgeItem(owner, internalItem), true)
assert.equal(canViewKnowledgeItem(designerB, internalItem), true)
assert.equal(canViewKnowledgeItem(po, internalItem), false)
assert.equal(canViewKnowledgeItem(biz, internalItem), false)

const allItem = { status: "published", visibility: "all", authorEmail: "designera@mbbank.com.vn" }
assert.equal(canViewKnowledgeItem(po, allItem), true)
assert.equal(canViewKnowledgeItem(biz, allItem), true)

const customItem = {
  status: "published",
  visibility: "custom",
  allowedRoles: ["Admin", "PO"],
  authorEmail: "designera@mbbank.com.vn",
}
assert.equal(canViewKnowledgeItem(po, customItem), true)
assert.equal(canViewKnowledgeItem(biz, customItem), false)
assert.equal(canViewKnowledgeItem(designerA, customItem), true) // author
assert.equal(canViewKnowledgeItem(designerB, customItem), false)

// 3. Edit / Delete / Dashboard protection
const regularDoc = { authorEmail: "designera@mbbank.com.vn" }
assert.equal(canEditKnowledgeItem(designerA, regularDoc), true)
assert.equal(canEditKnowledgeItem(designerB, regularDoc), false)
assert.equal(canEditKnowledgeItem(admin, regularDoc), true)
assert.equal(canDeleteKnowledgeItem(designerA, regularDoc), true)
assert.equal(canDeleteKnowledgeItem(designerB, regularDoc), false)

const systemDash = { authorEmail: "admin@mbbank.com.vn", dashboardKey: "ux-performance" }
assert.equal(canEditKnowledgeItem(designerA, systemDash), false)
assert.equal(canDeleteKnowledgeItem(admin, systemDash), false)
assert.equal(canEditKnowledgeItem(admin, systemDash), true)

assert.equal(canDeleteKnowledgeComment(admin, { authorEmail: "designera@mbbank.com.vn" }), true)
assert.equal(canDeleteKnowledgeComment(designerA, { authorEmail: "designera@mbbank.com.vn" }), true)
assert.equal(canDeleteKnowledgeComment(designerB, { authorEmail: "designera@mbbank.com.vn" }), false)
console.log("✓ Knowledge 5-role permission & visibility matrix passed")

// 4. Routing & Nav Config
const route = parseHashRoute("#knowledge?id=kb-123")
assert.equal(route.page, "knowledge")
assert.equal(route.query, "?id=kb-123")

const navOrder = normalizeNavOrderConfig({ platform: ["overview"], resources: ["compressor", "test"] })
assert.ok(navOrder.resources.includes("knowledge"))

const roleNav = normalizeRoleNavConfig({})
assert.equal(roleNav.Admin.knowledge, true)
assert.equal(roleNav.PO.knowledge, true)
console.log("✓ Knowledge deep-link routing & nav visibility normalization passed")

// 5. GAS Backend Drive-only storage contract (06_Knowledge, zero DocumentApp)
const backendSource = readFileSync(new URL("../google-apps-script-backend.js", import.meta.url), "utf8")
assert.match(backendSource, /06_Knowledge/)
assert.match(backendSource, /1BATMPQ1yVcl6fL_C0TUDje-52yQ3E_4V/)
assert.match(backendSource, /getTargetDriveFolder/)
assert.doesNotMatch(backendSource, /getOrCreateTargetDriveFolder/)
assert.match(backendSource, /get_knowledge_index/)
assert.match(backendSource, /save_knowledge_item/)
assert.match(backendSource, /toggle_knowledge_comments_lock/)
assert.doesNotMatch(backendSource, /DocumentApp/)
console.log("✓ GAS backend uses 06_Knowledge Drive folder (1BATMPQ1yVcl6fL_C0TUDje-52yQ3E_4V) only")

// 6. Doc TOC extractor contract
const rendererSource = readFileSync(new URL("../src/components/knowledge/KnowledgeDocRenderer.tsx", import.meta.url), "utf8")
assert.match(rendererSource, /export function extractTocHeadings/)
assert.match(rendererSource, /mermaid[\s\S]*?\.render/)
console.log("✓ KnowledgeDocRenderer exports TOC extractor and Mermaid support")
