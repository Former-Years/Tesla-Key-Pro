export function readingTime(at?: number | null): string {
  if (typeof at !== "number" || !Number.isFinite(at) || at <= 0) return "未读取"
  const date = new Date(at)
  const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })
  const now = new Date()
  if (date.toDateString() === now.toDateString()) return time
  return `${date.getMonth() + 1}/${date.getDate()} ${time}`
}
