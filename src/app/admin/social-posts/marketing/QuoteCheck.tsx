"use client";
import {useState} from "react";
import {RENTALS} from "@/data/rentals";
import {fillQuoteFile,readQuoteFile} from "@/lib/social-posts/quote-file";

export default function QuoteCheck(){
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState("");
  const [text,setText] = useState("");
  const [csv,setCsv] = useState("");
  const info = text ? readQuoteFile(text) : null;
  return <details className="passport">
    <summary>Check Jumping Jax offer prices</summary>
    <p>Download a blank quote test file from Command Center → Results. Your file stays on this device. Only example carts go to the website checkout. No reservation, payment or message.</p>
    <form onChange={()=>{setCsv("");setStatus("");}} onSubmit={async event=>{
      event.preventDefault();
      if(busy || !info) return;
      const data = new FormData(event.currentTarget);
      setBusy(true);setCsv("");setStatus("Checking eight example carts…");
      try {
        const result = await fillQuoteFile(text,String(data.get("rental")),Number(data.get("distance")));
        setCsv(result);setStatus("Eight responses ready. Review prices and refusals under Offer tests in Command Center.");
      } catch(error) {
        setStatus(error instanceof Error && error.name==="Error" ? error.message : "Check interrupted. No file created.");
      } finally {setBusy(false);}
    }}>
      <fieldset disabled={busy}>
        <legend>One rental for one day, with no bundle discount</legend>
        <label>Blank quote file
          <input type="file" accept=".csv" required onChange={async event=>{
            const file=event.target.files?.[0];
            setText("");setCsv("");
            if(!file) return;
            if(file.size>4000){setStatus("Use a blank eight-row file up to 4 KB.");return;}
            setBusy(true);
            try {const value=await file.text();readQuoteFile(value);setText(value);}
            catch(error){setStatus(error instanceof Error ? error.message : "File unavailable.");}
            finally{setBusy(false);}
          }}/>
        </label>
        {info && <p>Offer {info.offer} · Base ${info.base} · Coupon ${info.coupon} · Delivery ${info.fee}. With zero bundle, some rows repeat. The coupon uses the website’s example inflatable promotion.</p>}
        <label>Sample rental
          <select name="rental" required defaultValue=""><option value="">Choose the offer’s rental</option>
            {RENTALS.map(item=><option key={item.id} value={item.slug}>{item.title}</option>)}
          </select>
        </label>
        {info && info.fee!=="0.00" && <label>Sample miles for delivery rows<input name="distance" type="number" min="0.1" max="500" step="0.1" required/></label>}
        <button type="submit" disabled={!info}>Check prices</button>
      </fieldset>
    </form>
    <p role="status">{status}</p>
    {csv && <a download="jumping-jax-quotes.csv" href={"data:text/csv;charset=utf-8,"+encodeURIComponent(csv)}>Download quotes for review</a>}
  </details>;
}
