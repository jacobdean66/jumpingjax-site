/* eslint-disable @next/next/no-img-element */
import qr from "qrcode-generator";
import {
  PartyPopper,
  CreditCard,
  QrCode,
  ArrowUpRight,
  ShieldCheck,
} from "lucide-react";
import { Detail } from "@/components/payments/DeskControls";
import {
  FACILITY_DEPOSIT_AMOUNT,
  SWIPESIMPLE_FACILITY_DEPOSIT_URL,
  adjustedCardTotal,
  formatPaymentAmount,
} from "@/lib/payments/swipesimple";

const options = [
  {
    title: "Party deposit",
    icon: PartyPopper,
    href: SWIPESIMPLE_FACILITY_DEPOSIT_URL,
    price: formatPaymentAmount(adjustedCardTotal(FACILITY_DEPOSIT_AMOUNT)),
    note: `$${FACILITY_DEPOSIT_AMOUNT} deposit + 3% · Balance in cash`,
    instruction:
      "Enter the facility booking number in the Invoice Number field.",
  },
].map((option) => {
  const code = qr(0, "M");
  code.addData(option.href);
  code.make();
  return { ...option, src: code.createDataURL(6, 24) };
});

export function Checkout() {
  return (
    <section className="pd-checkout">
      <div className="pd-cards">
        {options.map(
          ({ title, icon: Icon, href, price, note, instruction, src }) => (
            <article key={title}>
              <Icon className="pd-icon" aria-hidden />
              <h2>{title}</h2>
              <strong>{price}</strong>
              <p>{note}</p>
              <p className="pd-guide">{instruction}</p>
              <div className="pd-actions">
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={"Open SwipeSimple for " + title}
                >
                  Pay <ArrowUpRight size={18} />
                </a>
                <Detail
                  label={"Show QR code for " + title}
                  trigger={
                    <>
                      <QrCode size={19} />
                      <span>QR</span>
                    </>
                  }
                >
                  <div className="pd-qr">
                    <h2>{title}</h2>
                    <b>{price}</b>
                    <img
                      src={src}
                      width={250}
                      height={250}
                      alt={"Scan to pay · " + title}
                    />
                    <p>{note}</p>
                    <p>{instruction}</p>
                  </div>
                </Detail>
              </div>
            </article>
          ),
        )}
        <article>
          <CreditCard className="pd-icon" aria-hidden />
          <h2>Rentals and general payments</h2>
          <p>Use the POS for in-person payments. For remote payments, select Invoices in SwipeSimple and send the approved amount to the customer.</p>
          <p className="pd-guide">Check the booking and balance first. Record payment only after approval.</p>
          <div className="pd-actions"><a href="https://swipesimple.com/transactions" target="_blank" rel="noreferrer">Open SwipeSimple <ArrowUpRight size={18} /></a></div>
        </article>
      </div>
      <p className="pd-safe">
        <ShieldCheck size={18} />
        SwipeSimple adds the 3% card fee. Payment doesn’t approve a pending
        booking.
      </p>
    </section>
  );
}
