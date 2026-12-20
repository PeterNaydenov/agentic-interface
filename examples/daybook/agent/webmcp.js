// Expose one read-only projection under the browser grant. Local tab approval
// is a different scope and must never register browser tools.
export async function registerWeeklyCount(session, signal) {
  if (signal.aborted) return
  try {
    await document.modelContext?.registerTool({
      name: 'daybook_weekly_count',
      description: 'Count open personal tasks due this UTC week. Returns the count and date range.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      execute: async (input) => JSON.stringify(await session.read('todos.countDueThisWeek', input))
    }, { signal })
  } catch {
    // Registration is optional. The approved session remains usable.
  }
}
