// Online payment links are paused. No checkout URL should be sent to a client.
export const SWIPESIMPLE_FACILITY_DEPOSIT_URL: string | null = null;

export const SWIPESIMPLE_CARD_ADJUSTMENT_RATE = 0.03;
export const FACILITY_DEPOSIT_AMOUNT = 50;

export function adjustedCardTotal(amount: number): number {
  return Math.round(amount * (1 + SWIPESIMPLE_CARD_ADJUSTMENT_RATE) * 100) / 100;
}

export function formatPaymentAmount(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}
