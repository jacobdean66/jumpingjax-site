import { money, type InvoiceLineItem } from "./shared";

/** Keep the agreed subtotal even when today's catalog exceeds that price. */
export function reconcileRentalLines(lines: InvoiceLineItem[], subtotal: number) {
  let difference = Math.round((money(subtotal) - money(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0))) * 100);
  for (let index = lines.length - 1; index >= 0 && difference !== 0; index--) {
    const line = lines[index]!;
    const cents = Math.round(line.unitPrice * 100) * line.quantity;
    const adjustment = difference > 0 ? difference : Math.max(difference, -cents);
    const remainder = (cents + adjustment) % line.quantity;
    line.unitPrice = Math.floor((cents + adjustment) / line.quantity) / 100;
    if (remainder) {
      line.quantity -= remainder;
      lines.splice(index + 1,0,{...line,id:line.id+"-rounding",quantity:remainder,unitPrice:money(line.unitPrice+0.01)});
    }
    difference -= adjustment;
  }
  return lines;
}
