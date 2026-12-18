export type Fields = Record<string, string | number>;
export type Saved = Record<string, { fields: Fields; revision: number }>;
export type Month = {
  month_start: string;
  visits: number;
  kids: number;
  returning_kids: number;
  weekdays: number;
  linked_parties: number;
};
export const sections = [
  ["Plans", "Compare monthly benefits against regular admission."],
  ["Rewards", "Give kids a reason to return and a prize to work toward."],
  ["More passes", "Reach families with different schedules and group sizes."],
  [
    "Birthday Bank",
    "Save for a celebration and build a custom birthday adventure.",
  ],
  ["Revenue", "Compare actual visits with possible membership income."],
  ["Dashboard", "Plan the tools families, staff and owners will need."],
  ["Launch", "Test two offers with the first group of families."],
];
function card(tab: number, id: string, Name: string, fields: Fields) {
  return { tab, id, fields: { Name, ...fields } as Fields };
}
function plan(
  id: string,
  name: string,
  price: number,
  children: number,
  play: string,
  snacks: number,
  party: number,
  rental: number,
  friends: number,
  extras: string,
) {
  return card(0, id, name, {
    "Monthly price ($)": price,
    Children: children,
    "Open play": play,
    "Concessions (%)": snacks,
    "Party discount ($)": party,
    "Rental discount (%)": rental,
    "Guest passes per month": friends,
    "Birthday perk": "Birthday surprise",
    Events: extras,
  });
}
const events = "Members-only events and early registration";
const pass = (
  id: string,
  name: string,
  price: number,
  term: string,
  Details: string,
) => card(2, id, name, { "Price ($)": price, Term: term, Details });
const idea = (tab: number, id: string, name: string, Details: string) =>
  card(tab, id, name, { Details });
export const cards = [
  plan(
    "little",
    "Little Jax",
    14.99,
    1,
    "2 visits per month",
    5,
    10,
    0,
    0,
    "Standard registration",
  ),
  plan("plus", "Jax Plus", 24.99, 1, "Unlimited", 10, 25, 5, 1, events),
  plan("vip", "Jax VIP", 39.99, 2, "Unlimited", 15, 50, 10, 2, events),
  card(0, "terms", "Family add-ons & limits", {
    "Extra child per month ($)": 9.99,
    "Months before discounts": 3,
    Rules:
      "One party discount and one rental discount per membership year. Regular open play only. Exclude private parties and separately ticketed events.",
  }),
  card(0, "door", "Regular admission", {
    "Age 2 and under ($)": 7,
    "Age 3 and up ($)": 10,
    "Sibling discount (%)": 0,
  }),
  card(0, "goals", "Program goals", {
    "Recurring income": "Track monthly fees and renewals.",
    "Quiet hours": "Grow weekday check-ins.",
    Bookings: "Track member party bookings and rentals.",
    Loyalty: "Increase the number of kids returning on a second day.",
  }),
  card(1, "points", "Earn Jax Points", {
    "Open play visit": 25,
    "Bring a new friend": 50,
    "Special event": 50,
    "Membership anniversary": 100,
    "Birthday party booking": 250,
  }),
  card(1, "prizes", "Prize counter", {
    "Slushie (points)": 100,
    "Candy or snack (points)": 75,
    "Small toy (points)": 150,
    "Guest pass (points)": 300,
    "Jax merchandise (points)": 500,
    "Special prize (points)": 750,
    Display: "Display prizes at check-in with point labels kids can read.",
  }),
  ...[
    "Rookie Jumper",
    "Super Jumper",
    "Jumping Champion",
    "Jax Legend",
    "Hall of Fame",
  ].map((n, i) =>
    card(1, "level" + i, n, {
      Visits: [5, 15, 30, 50, 100][i],
      Perk: [
        "First badge",
        "Sticker pack",
        "Prize counter pick",
        "Exclusive shirt",
        "Hall of Fame recognition with permission",
      ][i],
    }),
  ),
  pass(
    "weekday",
    "Weekday Warriors",
    19.99,
    "Month",
    "Unlimited weekday open play.",
  ),
  pass(
    "toddler",
    "Toddler Club",
    14.99,
    "Month",
    "Designated morning play sessions.",
  ),
  pass(
    "school",
    "Homeschool Club",
    19.99,
    "Month",
    "Weekday play with organized social events.",
  ),
  pass(
    "summer",
    "Summer Pass",
    69.99,
    "3 months",
    "Open play throughout summer.",
  ),
  pass(
    "grand",
    "Grandparent Pass",
    29.99,
    "Month",
    "Bring up to two grandchildren per visit.",
  ),
  pass(
    "flex",
    "Jax Flex Pass",
    79.99,
    "10 admissions",
    "Prepaid visits. Review value for younger kids before launch.",
  ),
  pass(
    "yard",
    "Backyard Club",
    99,
    "Year",
    "Rental discounts, upgrades and early booking access.",
  ),
  card(3, "bank", "Birthday Bank", {
    "Monthly deposit ($)": 25,
    "Saving months": 12,
    "Completion bonus ($)": 25,
    Benefits:
      "Discounted open play and early reservations. Apply credit to a facility party or eligible inflatable rental.",
    Terms:
      "Decide cancellation, refunds and unused credit before enrollment. Record deposits separately from membership revenue.",
  }),
  card(3, "quest", "The Secret Slide Society", {
    "The invitation":
      "Give each saver a folded treasure map with three locked doors. Each milestone adds a clue to a secret birthday mission.",
    "Month 3 • Pick a world":
      "Choose a jungle, galaxy or underwater kingdom. The desk stamps a matching symbol on the map.",
    "Month 6 • Recruit the crew":
      "Choose a team name and a secret handshake. Print the symbol on the invitations.",
    "Month 9 • Hide the treasure":
      "Choose a riddle and a prize box. Staff assemble a sealed mission kit for the venue or backyard.",
    "Party day":
      "Guests solve the clues together. The birthday child uses the finished map to open the box and reveal a custom team pennant.",
    "Kit budget ($)": 12,
  }),
  card(4, "forecast", "Membership scenarios", {
    "Average monthly fee ($)": 25,
    "Pilot members": 50,
    "Founding members": 100,
    "Growth members": 200,
    "Expansion members": 300,
    "Stretch members": 500,
  }),
  idea(
    5,
    "family",
    "Family account",
    "QR membership card, Apple Wallet and Google Wallet, automatic payments, family profiles, rewards and visits, guest passes, birthday countdown and membership management.",
  ),
  idea(
    5,
    "staff",
    "Front desk",
    "Scan cards, verify active status and waivers, apply discounts, redeem points and guest passes, and see attendance history.",
  ),
  idea(
    5,
    "owner",
    "Owner reports",
    "Monthly recurring revenue, active and canceled accounts, failed payments, frequent visitors, revenue and profit per member, upcoming birthdays and booking leads.",
  ),
  idea(
    5,
    "phone",
    "AI receptionist",
    "Explain approved memberships and compare options by age, visit frequency and family size.",
  ),
  card(6, "founders", "Founding 100", {
    "Member limit": 100,
    "Discount duration (months)": 12,
    "Founding discount (%)": 10,
    "Welcome guest passes": 2,
    Merchandise: "Exclusive founding member shirt and digital badge",
    Event: "Members-only launch party",
  }),
  ...["Jax Club", "Jax Family"].map((n, i) =>
    card(6, "launch" + i, n, {
      "Monthly price ($)": i ? 39.99 : 24.99,
      Children: i + 1,
      "Open play": "Unlimited regular visits",
      "Concessions (%)": 10,
      "Monthly guest passes": i + 1,
      "Annual party discount ($)": i ? 50 : 25,
      Rewards: "Jax Points and milestones",
    }),
  ),
  idea(
    6,
    "rollout",
    "Launch checklist",
    "Confirm terms and capacity. Exclude private parties and ticketed events. Invite repeat visitors first, then open a waitlist at the desk. Host the kickoff and review Saturday attendance, weekday visits, renewals and booking conversions after 30 days.",
  ),
];
export function valid(id: string, value: unknown): value is Fields {
  const template = cards.find((c) => c.id === id)?.fields;
  if (
    !template ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(template).length !== Object.keys(value).length
  )
    return false;
  return Object.entries(template).every(([k, v]) => {
    const x = (value as Fields)[k];
    if (typeof v === "string")
      return (
        typeof x === "string" &&
        x.trim().length > 0 &&
        x.length <= (k === "Name" ? 80 : 1500)
      );
    return (
      typeof x === "number" &&
      Number.isFinite(x) &&
      x >= (k === "Children" || k === "Saving months" ? 1 : 0) &&
      x <= (k.includes("%") ? 100 : 1000000) &&
      (k.includes("$") ? Number(x.toFixed(2)) === x : Number.isInteger(x))
    );
  });
}
