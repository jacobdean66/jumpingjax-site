export const SWIPESIMPLE_FACILITY_DEPOSIT_URL =
  "https://jjx-staging.185.183.52.5.sslip.io/staging-payment.html#facility_deposit";

export const SWIPESIMPLE_RENTAL_PAYMENT_URL =
  "https://jjx-staging.185.183.52.5.sslip.io/staging-payment.html#rental_payment";

export const SWIPESIMPLE_GENERAL_PAYMENT_URL =
  "https://jjx-staging.185.183.52.5.sslip.io/staging-payment.html#general_payment";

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

export function buildPaymentQrCodeUrl(_paymentUrl: string, _size = 220): string {
  return "/staging-payment.svg";
}
