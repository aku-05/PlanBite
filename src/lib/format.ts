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

// "whole" items have no unit, the others do, e.g. "1.5 cup"
export function formatAmount(quantity: number, unit: string) {
  const rounded = Math.round(quantity * 100) / 100
  return unit === 'whole' ? `${rounded}` : `${rounded} ${unit}`
}
