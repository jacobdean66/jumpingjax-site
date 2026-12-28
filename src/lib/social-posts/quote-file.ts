// The owner's local file stays in the browser. The website receives only sample cart inputs.
const header = "environment,workspace,offer,rule,policy,approved_case,case,base_usd,coupon_usd,bundle_usd,fee_usd,observed_at,quote_ref,quoted_usd";
const cases = ["base","coupon","bundle","coupon_bundle","fee","coupon_fee","bundle_fee","coupon_bundle_fee"];
const invalid = "Choose a fresh blank Jumping Jax quote test file from Command Center.";
export function readQuoteFile(text: string) {
  const [first, ...lines] = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  if (text.length > 4000 || first !== header || lines.length !== 8) throw Error(invalid);
  const last = lines[7].split(",");
  const [, , offer, rule, policy, approved, , base, coupon, bundle, fee] = last;
  if (last.length !== 14 || !/^[a-z0-9_][a-z0-9_-]*@[1-9]\d*$/i.test(offer) ||
      !/^RULE-[1-9]\d{0,8}$/.test(rule) || !cases.includes(approved) ||
      !["Best single discount","Stack reductions","Reject combination"].includes(policy) ||
      ![base,coupon,bundle,fee].every(v => /^(0|[1-9]\d{0,7})\.\d{2}$/.test(v))) throw Error(invalid);
  const rows = cases.map((key,i) => {
    const promotion = Boolean(i & 1) && coupon !== "0.00";
    const delivery = Boolean(i & 4) && fee !== "0.00";
    const prefix = ["sandbox","jjx",offer,rule,policy,approved,key,base,promotion?coupon:"0.00",i&2?bundle:"0.00",delivery?fee:"0.00"].join(",");
    if (lines[i] !== prefix + ",,,") throw Error(invalid);
    return {prefix, promotion, delivery};
  });
  if (bundle !== "0.00") throw Error("This checkout has no bundle pricing. Use a zero bundle or review manually.");
  return {rows,offer,base,coupon,fee};
}

export async function fillQuoteFile(text: string, slug: string, miles: number, send: typeof fetch = fetch) {
  const {rows,fee} = readQuoteFile(text);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length>80 ||
      !Number.isFinite(miles) || miles<0 || miles>500 || (fee !== "0.00" && !miles)) throw Error("Choose a rental and check the sample distance.");
  const output = [header], refs = new Set<string>();
  for (const row of rows) {
    const response = await send("/api/admin/rentals/sandbox-quote", {
      method:"POST", credentials:"same-origin", redirect:"error", cache:"no-store",
      headers:{"Content-Type":"application/json"},
      body: JSON.stringify({items:[{slug,quantity:1}],duration:"One Day",promotion:row.promotion,distanceMiles:row.delivery?miles:0}),
      signal: AbortSignal.timeout(20000),
    });
    if (response.status === 403) throw Error("Sign in as the Jumping Jax website owner to run this check.");
    if (!response.ok) throw Error("Checkout could not price this example. Check the rental and distance.");
    const {ref,cents,rejected} = await response.json();
    const refused = rejected === true && cents === undefined;
    if (typeof ref !== "string" || !/^Q-[1-9]\d{0,11}$/.test(ref) || refs.has(ref) ||
        (!refused && (rejected !== undefined || !Number.isSafeInteger(cents) || cents<0 || cents>9999999999))) {
      throw Error("Incomplete or duplicate checkout result. No file created.");
    }
    refs.add(ref);
    output.push([row.prefix,new Date().toISOString(),ref,refused?"REJECTED":(cents/100).toFixed(2)].join(","));
  }
  return output.join("\r\n")+"\r\n";
}
