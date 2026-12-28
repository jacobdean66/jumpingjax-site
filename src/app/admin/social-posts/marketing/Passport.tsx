import { marketingPassport, stampLabel, type PassportInput } from "@/lib/social-posts/marketing-passport";

// Read-only. Shows what this page can see about the open draft. No buttons, no requests.
export default function Passport(props: PassportInput) {
  const stamps = marketingPassport(props);
  const open = stamps.filter((s) => s.state === "needs-you" || s.state === "stopped").length;
  return (
    <section className="passport" aria-labelledby="jjx-passport">
      <h2 id="jjx-passport">Passport</h2>
      <p>
        {open ? open + (open === 1 ? " station needs" : " stations need") + " you." : "Nothing needs you on this page."}{" "}
        This only reads the draft above. It does not approve or publish, and the full checks are in Command Center.
      </p>
      <ol>
        {stamps.map((s) => (
          <li key={s.id} data-state={s.state}>
            <strong>{s.name}</strong>
            <span className="stamp">{stampLabel[s.state]}</span>
            <span className="what">{s.text}</span>
            <span className="next">Next: {s.next}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
