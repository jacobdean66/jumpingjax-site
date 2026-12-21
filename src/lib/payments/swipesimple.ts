export const SWIPESIMPLE_FACILITY_DEPOSIT_URL =
  "https://swipesimple.com/links/lnk_b9bb3d8ad1dde33bf500f0ca77665060";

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
