// Presentation shared by the live list and read-only snapshots.

function calendarDay(now, delta = 0) {
  const date = new Date(now)
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

// Create the formatter once. Building one per row dominated large redraws.
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export function due(date, now = new Date()) {
  if (!date) return ''
  if (date === calendarDay(now)) return 'Today'
  if (date === calendarDay(now, 1)) return 'Tomorrow'
  return shortDate.format(new Date(date))
}

export function matches(item, filter) {
  return filter === 'All' || item.completed === (filter === 'Completed')
}

// A snapshot is inert: no item ID, a disabled checkbox and no handlers.
export function TaskItem({ item, checked, disabled, onChange, snapshot, className }) {
  return (
    <li data-id={snapshot ? undefined : item.id} className={className}>
      <label>
        {snapshot
          ? <input type="checkbox" defaultChecked={item.completed} disabled />
          : <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} />}
        <span className="title">{item.title}</span>
      </label>
      <span className="due">{due(item.dueDate)}</span>
    </li>
  )
}
