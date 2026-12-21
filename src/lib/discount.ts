export type DiscountType = 'none' | 'percent' | 'fixed'

export interface PriceBreakdown {
  baseAmount: number
  discountValue: number
  discountAmount: number
  amount: number
}

export function calculateDiscount(baseAmountValue: number, discountType: DiscountType, discountValueInput: number): PriceBreakdown {
  const baseAmount = Math.max(0, Number(baseAmountValue) || 0)
  const discountValue = Math.max(0, Number(discountValueInput) || 0)
  const requestedDiscount = discountType === 'percent'
    ? baseAmount * Math.min(discountValue, 100) / 100
    : discountType === 'fixed'
      ? discountValue
      : 0
  const discountAmount = Math.min(baseAmount, Math.round(requestedDiscount * 100) / 100)
  return {
    baseAmount,
    discountValue,
    discountAmount,
    amount: Math.max(0, baseAmount - discountAmount),
  }
}
