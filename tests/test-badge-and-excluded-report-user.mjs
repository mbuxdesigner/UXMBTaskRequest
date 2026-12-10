import assert from "node:assert/strict"

// Minimal browser globals for importing googleSheetService.ts in Node
if (typeof globalThis.localStorage === "undefined") {
  const store = new Map()
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)) },
    removeItem: (k) => { store.delete(k) },
    clear: () => { store.clear() },
  }
}

const { getTaskGroup, isDoingTask } = await import("../src/lib/taskGrouping.ts")
const {
  resolveTaskDesigner,
  extractTaskDesigners,
  calculateWorkloadCapacity,
  calculateOnTimeDelivery,
} = await import("../src/components/dashboard/ai-ops/kpiMetrics.ts")
const { normalizeSheetRequest } = await import("../src/services/googleSheetService.ts")

function runTest(name, fn) {
  try {
    fn()
    console.log(`✓ ${name}`)
  } catch (err) {
    console.error(`✗ ${name}`)
    throw err
  }
}

runTest("isDoingTask & getTaskGroup count overload, unassigned, and running as Doing while excluding pending/completed/frozen/rejected", () => {
  const futureDate = "31/12/2099"
  const pastDate = "01/01/2020"

  const overloadTask = { request_id: "T-1", status: "Chờ xác nhận", expected_deadline: pastDate }
  const unassignedTask = { request_id: "T-2", status: "Đang phân loại", assigned_designer: "Chưa phân công", expected_deadline: futureDate }
  const runningTask = { request_id: "T-3", status: "Đang thực hiện", current_phase: "UI Design", assigned_designer: "Hoàng Thu Trang", design_deadline: futureDate }
  const pendingTask = { request_id: "T-4", status: "Pending", pending_reason: "Chờ PO" }
  const completedTask = { request_id: "T-5", status: "Hoàn thành", progress: 100 }
  const frozenTask = { request_id: "T-6", status: "Tạm dừng", freeze_reason: "Tạm hoãn" }
  const rejectedTask = { request_id: "T-7", status: "Từ chối", rejected_reason: "Hủy" }

  assert.equal(getTaskGroup(overloadTask), "overload")
  assert.equal(getTaskGroup(unassignedTask), "unassigned")
  assert.equal(getTaskGroup(runningTask), "running")
  assert.equal(getTaskGroup(pendingTask), "pending")
  assert.equal(getTaskGroup(completedTask), "completed")
  assert.equal(getTaskGroup(frozenTask), "frozen_rejected")
  assert.equal(getTaskGroup(rejectedTask), "frozen_rejected")

  assert.equal(isDoingTask(overloadTask), true)
  assert.equal(isDoingTask(unassignedTask), true)
  assert.equal(isDoingTask(runningTask), true)
  assert.equal(isDoingTask(pendingTask), false)
  assert.equal(isDoingTask(completedTask), false)
  assert.equal(isDoingTask(frozenTask), false)
  assert.equal(isDoingTask(rejectedTask), false)
})

runTest("normalizeSheetRequest leaves design_owner empty when missing and strips lead.cuong / leader.cuong emails", () => {
  const missingOwner = normalizeSheetRequest({ request_id: "UX-1", title: "Task 1" })
  assert.equal(missingOwner.design_owner, "")

  const excludedOwner = normalizeSheetRequest({
    request_id: "UX-2",
    title: "Task 2",
    design_owner: "lead.cuong@mbbank.com.vn",
    assigned_designer: "lead.cuong@gmail.com",
    ux_owner: "leader.cuong@mbbank.com.vn",
  })
  assert.equal(excludedOwner.design_owner, "")
  assert.equal(excludedOwner.assigned_designer, "")
  assert.equal(excludedOwner.ux_owner, "Chưa phân công")
})

runTest("kpiMetrics excludes lead.cuong from resolveTaskDesigner, extractTaskDesigners, calculateWorkloadCapacity, and calculateOnTimeDelivery", () => {
  const tasks = [
    {
      request_id: "UX-10",
      title: "Task A",
      status: "Đang thực hiện",
      current_phase: "UI Design",
      assigned_designer: "Hoàng Thu Trang",
      design_owner: "lead.cuong@mbbank.com.vn",
      design_deadline: "01/01/2020",
    },
    {
      request_id: "UX-11",
      title: "Task B",
      status: "Đang thực hiện",
      current_phase: "Wireframe",
      assigned_designer: "lead.cuong@mbbank.com.vn",
      design_owner: "Trần Mai Lan",
      design_deadline: "01/01/2020",
    },
    {
      request_id: "UX-12",
      title: "Task C",
      status: "Đang thực hiện",
      current_phase: "UI Design",
      assigned_designer: "Hoàng Thu Trang",
      design_owner: "Trần Mai Lan",
    },
  ]

  assert.equal(resolveTaskDesigner({ assigned_designer: "lead.cuong@mbbank.com.vn" }), "")
  assert.deepEqual(extractTaskDesigners(tasks[0]), ["Hoàng Thu Trang"])
  assert.deepEqual(extractTaskDesigners(tasks[1]), ["Trần Mai Lan"])
  // Does not double-count design_owner when assigned_designer is set
  assert.deepEqual(extractTaskDesigners(tasks[2]), ["Hoàng Thu Trang"])

  const workload = calculateWorkloadCapacity(tasks)
  assert.equal(workload.activeDesigners, 2)
  assert.equal(workload.designerWorkloads["lead.cuong@mbbank.com.vn"], undefined)
  assert.equal(workload.designerWorkloads["Hoàng Thu Trang"], 2)
  assert.equal(workload.designerWorkloads["Trần Mai Lan"], 1)

  const onTime = calculateOnTimeDelivery([
    {
      request_id: "UX-13",
      title: "Task D",
      status: "Đang thực hiện",
      current_phase: "UI Design",
      assigned_designer: "lead.cuong@mbbank.com.vn",
      design_deadline: "01/01/2020",
    },
  ])
  assert.equal(onTime.delayedItems[0].designer, "Chưa phân công")
})

console.log("\nALL BADGE & EXCLUDED REPORT USER TESTS PASSED!")
