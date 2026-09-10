export function schoolDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}
export function nextDate(date: string) {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + 1)
  return day.toISOString().slice(0, 10)
}
// Half-open intervals: a transfer frees the old seat on the effective date.
export function peakOccupancy(
  intervals: { startDate: string; endDate: string }[],
  from: string,
  until: string,
) {
  const changes = new Map<string, number>()
  for (const interval of intervals) {
    const start = interval.startDate > from ? interval.startDate : from,
      end = interval.endDate < until ? interval.endDate : until
    if (start >= end) continue
    changes.set(start, (changes.get(start) ?? 0) + 1)
    changes.set(end, (changes.get(end) ?? 0) - 1)
  }
  let count = 0,
    peak = 0
  for (const date of [...changes.keys()].sort()) {
    count += changes.get(date)!
    peak = Math.max(peak, count)
  }
  return peak
}
