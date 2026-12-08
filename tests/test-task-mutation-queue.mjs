import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  enqueueTaskMutation,
  getTaskMutationSeq,
  isTaskMutationBusy,
  resetTaskMutationState,
} from "../src/lib/taskMutationQueue.ts"

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 1. Serial execution on the same task (#1 completes before #2 starts)
{
  resetTaskMutationState("UXMB-1")
  const timeline = []

  const p1 = enqueueTaskMutation("UXMB-1", async () => {
    timeline.push("start-1")
    await delay(30)
    timeline.push("end-1")
    return "first"
  })

  const p2 = enqueueTaskMutation("UXMB-1", async () => {
    timeline.push("start-2")
    await delay(10)
    timeline.push("end-2")
    return "second"
  })

  const [r1, r2] = await Promise.all([p1, p2])
  assert.deepEqual(timeline, ["start-1", "end-1", "start-2", "end-2"], "Mutations for same task must run strictly serially")
  assert.equal(r1.result, "first")
  assert.equal(r2.result, "second")
}

// 2. Coalescing / rapid select-then-undo drops intermediate queued writes & tracks isLatest()
{
  resetTaskMutationState("UXMB-2")
  const executed = []
  let firstWasLatestAtFinish = null
  let finalWasLatestAtFinish = null

  const p1 = enqueueTaskMutation(
    "UXMB-2",
    async ({ isLatest }) => {
      executed.push("A")
      await delay(40)
      firstWasLatestAtFinish = isLatest()
      return "A"
    },
    { coalesceKey: "phase" }
  )

  const p2 = enqueueTaskMutation(
    "UXMB-2",
    async ({ isLatest }) => {
      executed.push("B")
      return isLatest() ? "B" : "stale"
    },
    { coalesceKey: "phase" }
  )

  const p3 = enqueueTaskMutation(
    "UXMB-2",
    async ({ isLatest }) => {
      executed.push("C")
      await delay(10)
      finalWasLatestAtFinish = isLatest()
      return "C"
    },
    { coalesceKey: "phase" }
  )

  const [r1, r2, r3] = await Promise.all([p1, p2, p3])
  assert.deepEqual(executed, ["A", "C"], "Intermediate coalesced mutation B must be superseded without executing")
  assert.equal(r1.superseded, false)
  assert.equal(r2.superseded, true)
  assert.equal(r3.superseded, false)
  assert.equal(firstWasLatestAtFinish, false, "First mutation must see isLatest() === false when newer mutations were queued")
  assert.equal(finalWasLatestAtFinish, true, "Final mutation must see isLatest() === true")
}

// 3. Polling guard (isTaskMutationBusy & getTaskMutationSeq)
{
  resetTaskMutationState("UXMB-3")
  assert.equal(getTaskMutationSeq("UXMB-3"), 0)
  assert.equal(isTaskMutationBusy("UXMB-3"), false)

  const p = enqueueTaskMutation("UXMB-3", async () => {
    await delay(25)
    return "done"
  })

  assert.equal(getTaskMutationSeq("UXMB-3"), 1)
  assert.equal(isTaskMutationBusy("UXMB-3", 50), true, "Must be busy while mutation is in flight")

  await p
  assert.equal(isTaskMutationBusy("UXMB-3", 80), true, "Must stay busy during settle window after completion")
  await delay(95)
  assert.equal(isTaskMutationBusy("UXMB-3", 80), false, "Must become idle after settle window expires")
}

// 4. Independent tasks run concurrently without blocking each other
{
  resetTaskMutationState("UXMB-A")
  resetTaskMutationState("UXMB-B")
  const order = []

  const pA = enqueueTaskMutation("UXMB-A", async () => {
    order.push("A-start")
    await delay(35)
    order.push("A-end")
  })
  const pB = enqueueTaskMutation("UXMB-B", async () => {
    order.push("B-start")
    await delay(5)
    order.push("B-end")
  })

  await Promise.all([pA, pB])
  assert.equal(order[0], "A-start")
  assert.equal(order[1], "B-start")
  assert.equal(order[2], "B-end")
  assert.equal(order[3], "A-end")
}

console.log("✓ taskMutationQueue unit tests passed")

// 5. Source contract checks
const sheetServiceSrc = readFileSync(new URL("../src/services/googleSheetService.ts", import.meta.url), "utf8")
assert.match(sheetServiceSrc, /enqueueTaskMutation/, "googleSheetService must serialize task updates through enqueueTaskMutation")
assert.match(sheetServiceSrc, /if\s*\(!isLatest\(\)\)/, "googleSheetService must guard serverUpdated cache overwrite with isLatest()")
assert.match(sheetServiceSrc, /isTaskMutationBusy\(requestId\)/, "fetchSingleTaskUpdate must skip polling while task mutation is busy")

const detailSrc = readFileSync(new URL("../src/components/track/RequestDetail.tsx", import.meta.url), "utf8")
assert.match(detailSrc, /commitPendingPopoverDrafts/, "RequestDetail must batch Assignees/Viewers toggles into commitPendingPopoverDrafts")
assert.match(detailSrc, /coalesce_key:\s*"phase"/, "handleUpdatePhase must pass coalesce_key: 'phase'")
assert.match(detailSrc, /if\s*\(isTaskMutationBusy\(id\)\)\s*return/, "RequestDetail active poller must skip while mutation is busy")
assert.match(detailSrc, /new_status:\s*"Đã gửi PO"/, "handleSendToPo must send new_status: 'Đã gửi PO' so sent_to_po_at is preserved")

const iaFieldSrc = readFileSync(new URL("../src/components/track/TaskIALinkField.tsx", import.meta.url), "utf8")
assert.match(iaFieldSrc, /coalesce_key:\s*"ia_link"/, "TaskIALinkField must pass coalesce_key: 'ia_link'")

console.log("✓ task action sync source contract checks passed")
