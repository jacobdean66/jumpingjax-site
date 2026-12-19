import {
  invitationThemeForSnapshot,
  type InvitationSnapshot,
} from "./snapshot";

export type EnvelopeParty = {
  childName: string;
  childAge: string;
  dateLabel: string;
  accents: [string, string];
};

export function envelopeAccents(
  snapshot: InvitationSnapshot,
): [string, string] {
  const theme = snapshot.sourceText;
  if (/princess|royal|fairy tale/i.test(theme)) return ["#c02870", "#e6a31c"];
  if (/dino|jurassic|t-rex/i.test(theme)) return ["#19714d", "#f98023"];
  if (/racing|race car|nascar|hot wheels|formula 1/i.test(theme))
    return ["#c61e2f", "#172033"];
  if (/ocean|mermaid|under the sea|shark|beach/i.test(theme))
    return ["#055fac", "#0ebbad"];
  const { accent, accent2 } = invitationThemeForSnapshot(snapshot).palette;
  const front = snapshot.studio?.layers.find(
    (layer) =>
      !layer.hidden &&
      layer.kind === "text" &&
      /\{greeting\}|\{birthday\}/.test(layer.text),
  );
  return [front?.fill ?? accent, accent2];
}

export function envelopeParty(
  snapshot: InvitationSnapshot,
  facts: Pick<EnvelopeParty, "childName" | "childAge" | "dateLabel">,
): EnvelopeParty {
  const { childName, childAge, dateLabel } = { ...facts, ...snapshot.details };
  return { childName, childAge, dateLabel, accents: envelopeAccents(snapshot) };
}

export function stampText(party: EnvelopeParty) {
  const first = party.childName.trim().split(/\s+/)[0];
  const name =
    !first || party.childName === "Birthday Star"
      ? "Birthday Star"
      : first + "’s";
  const age = party.childAge
    .trim()
    .match(/^(\d{1,3})(?:st|nd|rd|th|\s*years?\s*old)?$/i);
  const number = Number(age?.[1]);
  const suffix =
    number % 100 >= 11 && number % 100 <= 13
      ? "th"
      : (({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[
          number % 10
        ] ?? "th");
  const date = party.dateLabel.trim();
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(date + "T12:00:00Z")
    : null;
  return {
    name,
    birthday: number ? number + suffix + " Birthday" : "Birthday Party",
    date:
      iso && Number.isFinite(iso.getTime())
        ? iso.toLocaleDateString("en-US", {
            timeZone: "UTC",
            month: "long",
            day: "numeric",
            year: "numeric",
          })
        : date,
  };
}
