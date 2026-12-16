import { RENTALS } from "../../data/rentals";
import { prepareRentalBooking as quote } from "./prepare-booking";

export function prepareRentalBooking(body: Record<string,unknown>, offer?: Parameters<typeof quote>[1]) {
  return quote(body,offer,async()=>[...RENTALS]);
}
