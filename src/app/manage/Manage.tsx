"use client";
import { useEffect, useRef, useState } from "react";
import type { details, review } from "@/lib/returning/bookings";

type Booking = {
  id: string;
  kind: "rental" | "facility";
  date: string;
  label: string;
};
type Details = Awaited<ReturnType<typeof details>>;
type Preview = Awaited<ReturnType<typeof review>>;
const money = (n: number) => "$" + n.toFixed(2);
const field =
  "rounded-xl border border-slate-400 px-3 py-3 w-full text-slate-950 bg-white mt-1";
const button =
  "inline-block rounded-xl bg-sky-900 text-white px-5 py-3 font-bold hover:bg-sky-800 disabled:opacity-50";
const link = "font-bold text-sky-900 underline underline-offset-4 py-2";
export default function Manage() {
  const [es, language] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, say] = useState("");
  const [email, setEmail] = useState(""),
    [challenge, setChallenge] = useState("");
  const [bookings, setList] = useState<Booking[] | null>(null),
    [item, select] = useState<Details | null>(null),
    [plan, preview] = useState<Preview | null>(null);
  const [mode, choose] = useState(""),
    [deadline, expire] = useState(0);
  const [pairedRental, setPairedRental] = useState("");
  const [fromCall, setFromCall] = useState(0);
  const ref = useRef(false);
  const t = (en: string, sp: string) => (es ? sp : en);
  useEffect(() => {
    if (!deadline) return;
    const clear = () => {
      if (Date.now() >= deadline) window.location.replace("/manage");
    };
    const timer = setTimeout(clear, Math.max(0, deadline - Date.now()) + 100);
    window.addEventListener("pageshow", clear);
    document.addEventListener("visibilitychange", clear);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", clear);
      document.removeEventListener("visibilitychange", clear);
    };
  }, [deadline]);
  async function run(action: string, args: object = {}) {
    if (ref.current) return;
    ref.current = true;
    wait(true);
    fail("");
    say("");
    const post = async (body: object) => {
      const response = await fetch("/api/manage", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "unavailable");
      return data;
    };
    try {
      const data = await post({ action, ...args });
      if (action === "request") setChallenge(data.id);
      if (action === "verify" || action === "list") {
        if (action === "verify") {
          expire(Date.now() + 890000);
          setEmail("");
          setChallenge("");
        }
        setList(
          action === "list"
            ? data.bookings
            : (await post({ action: "list" })).bookings,
        );
        select(null);
        choose("");
        preview(null);
      }
      if (action === "callDraft") {
        select(data);
        setFromCall(n => n + 1);
        say(t("Review the draft below. Save to approve.", "Revise el borrador y guarde para aprobar."));
      }
      if (action === "delivery" || action === "details" || action === "list") setFromCall(0);
      if (action === "delivery") {
        select(data);
        say(data.delivery?.address || data.delivery?.time
          ? t("Saved. Delivery changes are waiting for staff confirmation.", "Guardado. Los cambios de entrega requieren confirmación del personal.")
          : t("Saved. No delivery changes pending.", "Guardado. No hay cambios de entrega pendientes."));
      }
      if (action === "details") {
        select(data);
        choose("");
        preview(null);
      }
      if (action === "pair" && data.shared === true) {
        setPairedRental(item?.kind === "rental" ? item.id : "");
        say(
          t(
            "Connected. Say “done” on the call. Sign out to stop sharing.",
            "Conectado. Diga “listo”. Cierre la sesión para dejar de compartir.",
          ),
        );
      }
      if (action === "review") preview(data);
      if (action === "apply" && data.changed === true) {
        say(
          (data.action === "cancel"
            ? t("Booking cancelled.", "Reserva cancelada.")
            : t("Booking moved to ", "Reserva trasladada al ") +
              data.date +
              ". ") +
            (data.credit
              ? t(" $50 party credit through ", " Crédito de $50 hasta ") +
                data.credit +
                "."
              : "") +
            (data.attention
              ? t(
                  " Calendar sync needs staff review.",
                  " El personal revisará el calendario.",
                )
              : ""),
        );
        preview(null);
        choose("");
        select(null);
        setList((await post({ action: "list" })).bookings);
      }
      if (action === "end") window.location.replace("/manage");
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code === "pair") {
        fail(
          t(
            "Check the phone pairing number or ask for another.",
            "Revise el número de conexión o pida otro.",
          ),
        );
        return;
      }
      if (code === "expired") {
        window.location.replace("/manage");
        return;
      }
      if (action === "apply") {
        preview(null);
        choose("");
        select(null);
      }
      fail(
        code === "code"
          ? t(
              "Check the code or request another.",
              "Revise el código o solicite otro.",
            )
          : action === "callDraft"
            ? t("No current draft. Check the call connection and ask the receptionist to prepare your changes.", "No hay borrador vigente. Revise la conexión y pida los cambios al recepcionista.")
          : action === "delivery"
            ? t("We couldn't verify your changes. Reopen this booking to check the latest details.", "No pudimos verificar los cambios. Abra la reserva de nuevo para revisar los datos.")
          : code === "review"
            ? t(
                "That change isn’t available online. Refresh the booking, try another date or ask our team.",
                "El cambio no está disponible. Actualice la reserva, pruebe otra fecha o pida ayuda.",
              )
            : action === "apply"
              ? t(
                  "Please check your booking before trying again. We could not verify the outcome.",
                  "Revise su reserva antes de volver a intentarlo. No pudimos verificar el resultado.",
                )
              : t(
                  "Couldn’t load that right now. Please try again later.",
                  "No pudimos consultar los datos. Inténtelo más tarde.",
                ),
      );
    } finally {
      wait(false);
      ref.current = false;
    }
  }
  const key = item && { id: item.id, kind: item.kind };
  const inv = item?.invoice;
  const translated: Record<string, string> = {
    pending: "pendiente",
    approved: "aprobada",
    cancelled: "cancelada",
    confirmed: "confirmada",
    "deposit unverified": "depósito sin verificar",
    "deposit recorded, status pending": "depósito registrado, estado pendiente",
  };
  return (
    <main
      className="min-h-screen bg-cyan-100 px-4 py-10 text-slate-950"
      lang={es ? "es" : "en"}
    >
      <section className="mx-auto max-w-xl rounded-3xl border-2 border-pink-200 bg-white p-6 shadow-lg">
        <div className="flex items-center justify-between">
          <span className="font-bold text-pink-700">Jumping Jax</span>
          <button className={link} onClick={() => language(!es)}>
            {es ? "English" : "Español"}
          </button>
        </div>
        <h1 className="text-3xl font-black mb-5">
          {t("My bookings", "Mis reservas")}
        </h1>
        <p role="status" className="text-emerald-800 font-bold">
          {busy ? t("One moment…", "Un momento…") : notice}
        </p>
        <p role="alert" className="text-red-800 font-semibold">
          {error}
        </p>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          {!bookings && !challenge && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void run("request", { email, consent: true });
              }}
            >
              <label className="block">
                {t("Email used for your booking", "Correo de su reserva")}
                <input
                  className={field}
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <button className={button}>
                {t("Email me a code", "Enviarme un código")}
              </button>
            </form>
          )}
          {challenge && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void run("verify", {
                  email,
                  id: challenge,
                  code: new FormData(e.currentTarget).get("code"),
                });
              }}
            >
              <p>
                {t(
                  "If the email matches a booking, check your inbox. Enter the code here within 10 minutes. Never read it aloud.",
                  "Si el correo coincide, revise su bandeja. Escriba el código aquí en 10 minutos. No lo diga en voz alta.",
                )}
              </p>
              <label className="block">
                {t("8-digit code", "Código de 8 dígitos")}
                <input
                  required
                  name="code"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{8}"
                  className={field}
                />
              </label>
              <button className={button}>
                {t("View bookings", "Ver reservas")}
              </button>{" "}
              <button
                type="button"
                className={link}
                onClick={() => setChallenge("")}
              >
                {t("Start over", "Volver")}
              </button>
            </form>
          )}
          {bookings && !item && (
            <div className="space-y-3">
              {!bookings.length &&
                t("No matching bookings.", "No encontramos reservas.")}
              {bookings.map((b) => (
                <button
                  key={b.kind + b.id}
                  className="block bg-sky-50 border border-sky-300 rounded-xl text-left p-4 w-full"
                  onClick={() => run("details", { id: b.id, kind: b.kind })}
                >
                  <strong>{b.date}</strong> · {b.label}
                  <span className="block text-sky-900">
                    {t("View booking and invoice", "Ver reserva y factura")} →
                  </span>
                </button>
              ))}
            </div>
          )}
          {item && (
            <div className="space-y-4 break-words">
              <h2 className="font-bold text-xl">
                {item.date} · {item.time}
              </h2>
              <p>
                {t("Booking", "Reserva")} #{item.id} ·{" "}
                {es ? translated[item.status] : item.status}
              </p>
              {item.credit && (
                <p>
                  {t("Party credit of $50 through ", "Crédito de $50 hasta ")}
                  {item.credit}
                </p>
              )}
              {!plan && (
                <>
                  {inv ? (
                    <section className="rounded-xl bg-sky-50 p-4 space-y-2">
                      <h3 className="font-bold">
                        {t("Invoice", "Factura")} {inv.number}
                      </h3>
                      {inv.lines.map((l, n) => (
                        <p key={n}>
                          {l.quantity} × {l.description} · {money(l.unitPrice)}
                        </p>
                      ))}
                      <p>
                        {t("Delivery", "Entrega")} {money(inv.delivery)} ·{" "}
                        {t("Tax", "Impuesto")} {money(inv.tax)} ·{" "}
                        {t("Discount", "Descuento")} {money(inv.discount)}
                      </p>
                      <strong>
                        {t("Total", "Total")} {money(inv.total)} ·{" "}
                        {t("Paid", "Pagado")} {money(inv.paid)}
                      </strong>
                      {item.status !== "cancelled" && (
                        <p>
                          {t("Balance", "Saldo")} {money(inv.balanceDue)}
                        </p>
                      )}
                    </section>
                  ) : (
                    <p>
                      {t(
                        "Invoice unavailable. Ask our team.",
                        "Factura no disponible. Consulte al personal.",
                      )}
                    </p>
                  )}
                  {item.delivery && !mode && (
                    <section key={item.delivery.revision + ":" + fromCall} className="rounded-xl border border-sky-200 bg-sky-50 p-4 space-y-3">
                      <h3 className="text-lg font-bold">{t("Rental delivery", "Entrega del alquiler")}</h3>
                      <p>{item.delivery.currentAddress} · {item.delivery.window || t("Time undecided", "Hora por decidir")}</p>
                      {pairedRental === item.id && <button type="button" className={link} onClick={() => run("callDraft", {id:item.id,kind:item.kind})}>
                        {t("Review call draft", "Revisar borrador de llamada")}
                      </button>}
                      {fromCall > 0 && <p className="font-bold text-amber-900">{t("Draft from your call. Check every field before saving. Nothing has changed yet.", "Borrador de su llamada. Revise cada dato antes de guardar. Aún no hay cambios.")}</p>}
                      {!fromCall && (item.delivery.time || item.delivery.address) && (
                        <p className="rounded-lg bg-amber-100 p-2 text-amber-950">
                          {t("Awaiting confirmation", "Pendiente de confirmación")} · {[item.delivery.time, item.delivery.address].filter(Boolean).join(" · ")}
                        </p>
                      )}
                      {!fromCall && item.delivery.note && <p className="whitespace-pre-line"><strong>{t("Arrival note", "Nota de llegada")}</strong> · {item.delivery.note}</p>}
                      <details open={fromCall > 0}>
                        <summary className={link + " cursor-pointer"}>{t("Edit delivery details", "Editar datos de entrega")}</summary>
                        <form className="space-y-4 mt-2" onSubmit={(e) => {
                          e.preventDefault();
                          const fields = new FormData(e.currentTarget);
                          void run("delivery", { ...key, revision: item.delivery?.revision,
                            time: fields.get("time"), address: fields.get("address"), note: fields.get("note"), approved: true });
                        }}>
                          <p>{t("Your current time and address stay in place until we confirm changes. A new address may change the fee. Clear a request to withdraw it.", "La hora y dirección actuales se mantienen hasta que confirmemos los cambios. La tarifa puede cambiar. Borre una solicitud para retirarla.")}</p>
                          <label className="block">{t("Preferred drop-off time (Eastern)", "Hora de entrega preferida (hora del Este)")}
                            <input className={field} type="time" name="time" defaultValue={item.delivery.time} />
                          </label>
                          <label className="block">{t("New street address, city, state and ZIP", "Nueva dirección, ciudad, estado y código postal")}
                            <input className={field} name="address" autoComplete="off" minLength={8} maxLength={250} defaultValue={item.delivery.address} />
                          </label>
                          <label className="block">{t("Note for the driver", "Nota para el conductor")}
                            <textarea className={field} name="note" maxLength={500} rows={3} defaultValue={item.delivery.note}
                              placeholder={t("Sam will meet you at the side gate.", "Sam le espera en la puerta lateral.")} />
                          </label>
                          <button className={button}>{t("Save delivery details", "Guardar datos de entrega")}</button>
                        </form>
                      </details>
                    </section>
                  )}
                  {item.url && !mode && (
                    <>
                      <p className="whitespace-pre-line">
                        {es
                          ? item.kind === "facility"
                            ? "Depósito de $50. No pague dos veces."
                            : "Use el número de reserva y el monto base. Se agrega un 3% por tarjeta. No pague dos veces."
                          : item.info}
                      </p>
                      <a
                        className={button}
                        href={item.url}
                        rel="noreferrer noopener"
                        target="_blank"
                      >
                        {t("Open payment link", "Abrir enlace de pago")}
                      </a>
                    </>
                  )}
                  <details className="rounded-xl border border-sky-200 p-3">
                    <summary className="font-bold cursor-pointer">
                      {t("Connect to my call", "Conectar con mi llamada")}
                    </summary>
                    <form
                      className="space-y-3 mt-4"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void run("pair", {
                          ...key,
                          code: new FormData(e.currentTarget).get("pair"),
                          consent: true,
                        });
                      }}
                    >
                      <p>
                        {t(
                          "Only if you called Jumping Jax yourself. Share this booking’s date, status, credit and balance with the receptionist for up to five minutes. The receptionist can draft delivery changes for your approval here or text a deposit link to the booking phone with your permission.",
                          "Solo si usted llamó a Jumping Jax. Comparta la fecha, estado, crédito y saldo hasta cinco minutos. Puede revisar los cambios de entrega aquí o autorizar un mensaje al teléfono de la reserva para pagar el depósito.",
                        )}
                      </p>
                      <label className="block">
                        {t(
                          "7 digits spoken by the receptionist",
                          "7 dígitos que le dio el recepcionista",
                        )}
                        <input
                          className={field}
                          name="pair"
                          autoComplete="off"
                          inputMode="numeric"
                          pattern="[0-9]{7}"
                          required
                        />
                      </label>
                      <button className={button}>
                        {t("Share with my call", "Compartir con mi llamada")}
                      </button>
                    </form>
                  </details>
                  {item.canChange && (
                    <div className="flex flex-wrap gap-4">
                      <button className={link} onClick={() => choose("move")}>
                        {t("Reschedule", "Cambiar fecha")}
                      </button>
                      <button
                        className={link}
                        onClick={() =>
                          run("review", {
                            ...key,
                            change: "cancel",
                            date: null,
                            time: null,
                          })
                        }
                      >
                        {t("Review cancellation", "Revisar cancelación")}
                      </button>
                    </div>
                  )}
                  {mode === "move" && (
                    <form
                      className="space-y-4"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        void run("review", {
                          ...key,
                          change: "move",
                          date: f.get("date"),
                          time: f.get("time") || null,
                        });
                      }}
                    >
                      <label className="block">
                        {t("New date", "Nueva fecha")}
                        <input
                          className={field}
                          type="date"
                          name="date"
                          required
                          max="2027-12-31"
                        />
                      </label>
                      {item.kind === "facility" && (
                        <label className="block">
                          {t(
                            "New start time, or leave blank to keep it (Eastern)",
                            "Nueva hora o deje en blanco para mantenerla (hora del este)",
                          )}
                          <input className={field} name="time" type="time" />
                        </label>
                      )}
                      <button className={button}>
                        {t("Check availability", "Consultar disponibilidad")}
                      </button>
                    </form>
                  )}
                </>
              )}
              {plan && (
                <section className="space-y-4 rounded-xl border-2 border-amber-400 p-4">
                  <h3 className="font-bold">
                    {plan.change === "move"
                      ? t("Move to ", "Cambiar al ") +
                        plan.date +
                        " " +
                        (plan.when || "")
                      : t("Cancel this booking?", "¿Cancelar esta reserva?")}
                  </h3>
                  <p>
                    {es
                      ? plan.change === "move"
                        ? "Misma reserva y duración. Conserva los pagos registrados."
                        : plan.note.includes("$50")
                          ? "Su depósito se convierte en crédito de $50 por 12 meses. No hay reembolso en efectivo."
                          : "Sin cargo de cancelación."
                      : plan.note}
                  </p>
                  <button
                    className={button}
                    onClick={() =>
                      run("apply", {
                        ...key,
                        change: plan.change,
                        date: plan.date,
                        time: plan.time,
                        operation: plan.operation,
                        revision: plan.revision,
                        approval: plan.approval,
                        approved: true,
                      })
                    }
                  >
                    {plan.change === "move"
                      ? t("Confirm move", "Confirmar cambio")
                      : t("Confirm cancellation", "Confirmar cancelación")}
                  </button>
                  <button
                    className={"block " + link}
                    onClick={() => {
                      preview(null);
                      choose("");
                    }}
                  >
                    {t("Keep my booking", "Mantener la reserva")}
                  </button>
                </section>
              )}
            </div>
          )}
          {bookings && (
            <div className="flex justify-between border-t border-slate-200 mt-6 pt-3">
              <button className={link} onClick={() => run("list")}>
                {t("All bookings", "Mis reservas")}
              </button>
              <button className={link} onClick={() => run("end")}>
                {t("Sign out", "Salir")}
              </button>
            </div>
          )}
        </fieldset>
      </section>
    </main>
  );
}
