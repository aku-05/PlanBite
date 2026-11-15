export type Totals = {
  calories: number
  protein: number
  carbs: number
  fat: number
  sodium: number
  saturatedFat: number
  transFat: number
}

export function whole(value: number) {
  return Math.round(value).toLocaleString()
}

export function oneDecimal(value: number) {
  return (Math.round(value * 10) / 10).toString()
}

// 80 -> "1 hr 20 min", 45 -> "45 min", 120 -> "2 hr"
export function formatMinutes(total: number) {
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  if (!hours) return `${minutes} min`
  return minutes ? `${hours} hr ${minutes} min` : `${hours} hr`
}

const FRACTIONS: [number, string][] = [
  [0.25, '¼'],
  [1 / 3, '⅓'],
  [0.5, '½'],
  [2 / 3, '⅔'],
  [0.75, '¾'],
]

// 1.5 -> "1½", 0.75 -> "¾", 2 -> "2", 1.98 -> "1.98"
function niceNumber(value: number) {
  const whole = Math.floor(value)
  const rest = value - whole
  const match = FRACTIONS.find(([fraction]) => Math.abs(rest - fraction) < 0.04)
  if (match) return whole ? `${whole}${match[1]}` : match[1]
  return String(Math.round(value * 100) / 100)
}

// "whole" items have no unit; g and ml stay decimal; cups and spoons use fractions
export function formatAmount(quantity: number, unit: string) {
  if (unit === 'g' || unit === 'ml') return `${Math.round(quantity * 10) / 10} ${unit}`
  const text = niceNumber(quantity)
  return unit === 'whole' ? text : `${text} ${unit}`
}
