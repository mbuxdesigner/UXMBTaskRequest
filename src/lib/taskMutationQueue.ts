export interface TaskMutationContext {
  seq: number
  isLatest: () => boolean
}

export interface TaskMutationOptions {
  coalesceKey?: string
}

export interface TaskMutationResult<T> {
  result?: T
  superseded: boolean
  seq: number
}

interface QueueEntry<T = any> {
  seq: number
  coalesceKey?: string
  executor: (ctx: TaskMutationContext) => Promise<T>
  resolve: (value: TaskMutationResult<T>) => void
  reject: (reason?: any) => void
}

interface TaskQueueState {
  latestSeq: number
  inFlightCount: number
  lastSettledAt: number
  queue: QueueEntry[]
  running: boolean
}

const taskQueues = new Map<string, TaskQueueState>()

function getOrCreateState(requestId: string): TaskQueueState {
  const key = String(requestId || "").trim()
  let state = taskQueues.get(key)
  if (!state) {
    state = {
      latestSeq: 0,
      inFlightCount: 0,
      lastSettledAt: 0,
      queue: [],
      running: false,
    }
    taskQueues.set(key, state)
  }
  return state
}

async function processQueue(requestId: string, state: TaskQueueState): Promise<void> {
  if (state.running) return
  state.running = true

  try {
    while (state.queue.length > 0) {
      const entry = state.queue.shift()!
      const ctx: TaskMutationContext = {
        seq: entry.seq,
        isLatest: () => state.latestSeq === entry.seq,
      }
      try {
        const result = await entry.executor(ctx)
        entry.resolve({
          result,
          superseded: false,
          seq: entry.seq,
        })
      } catch (err) {
        entry.reject(err)
      } finally {
        state.inFlightCount = Math.max(0, state.inFlightCount - 1)
        if (state.inFlightCount === 0) {
          state.lastSettledAt = Date.now()
        }
      }
    }
  } finally {
    state.running = false
    if (state.queue.length > 0) {
      void processQueue(requestId, state)
    }
  }
}

/**
 * Enqueue an async mutation for a specific task so writes execute strictly serially
 * per requestId, pending superseded writes with the same coalesceKey are dropped,
 * and stale responses can check `ctx.isLatest()`.
 */
export function enqueueTaskMutation<T>(
  requestId: string,
  executor: (ctx: TaskMutationContext) => Promise<T>,
  options?: TaskMutationOptions
): Promise<TaskMutationResult<T>> {
  const key = String(requestId || "").trim()
  const state = getOrCreateState(key)
  const seq = ++state.latestSeq
  state.inFlightCount += 1

  const coalesceKey = options?.coalesceKey
  if (coalesceKey) {
    for (let i = state.queue.length - 1; i >= 0; i--) {
      const pending = state.queue[i]
      if (pending.coalesceKey === coalesceKey) {
        state.queue.splice(i, 1)
        state.inFlightCount = Math.max(0, state.inFlightCount - 1)
        pending.resolve({
          superseded: true,
          seq: pending.seq,
        })
      }
    }
  }

  return new Promise<TaskMutationResult<T>>((resolve, reject) => {
    state.queue.push({
      seq,
      coalesceKey,
      executor,
      resolve,
      reject,
    })
    void processQueue(key, state)
  })
}

/**
 * Return the current monotonic mutation sequence number for a task.
 */
export function getTaskMutationSeq(requestId: string): number {
  const key = String(requestId || "").trim()
  return taskQueues.get(key)?.latestSeq || 0
}

/**
 * Return true if the task has an active/queued mutation or is within the post-write settle window.
 */
export function isTaskMutationBusy(requestId: string, settleWindowMs = 6000): boolean {
  const key = String(requestId || "").trim()
  const state = taskQueues.get(key)
  if (!state) return false
  if (state.inFlightCount > 0) return true
  if (state.lastSettledAt > 0 && Date.now() - state.lastSettledAt < settleWindowMs) {
    return true
  }
  return false
}

/**
 * Clear mutation queue state (intended for unit tests).
 */
export function resetTaskMutationState(requestId?: string): void {
  if (requestId) {
    taskQueues.delete(String(requestId).trim())
  } else {
    taskQueues.clear()
  }
}
