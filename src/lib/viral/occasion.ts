import { localThemeCandidates } from "../facility-parties/invitations/local-theme";
import { playSources } from "../social-posts/play-sources";
import { SEASONAL_OPPORTUNITY_CATALOG } from "../social-posts/seasonal-intelligence/seasonal-intelligence-calendar";
import {
  businessDateFromAsOf,
  resolveOpportunityWindow,
  daysBetweenDates,
} from "../social-posts/seasonal-intelligence/seasonal-intelligence-domain";

// Editorial schedule entries expire. Never roll a fixture forward with a holiday.
const schedules = [
  {
    season: "christmas",
    sport: "basketball",
    date: "2026-12-25",
    title: "Christmas Day basketball • five scheduled games",
    url: "https://www.nba.com/christmas/schedule",
    verified: "2026-12-16",
    domain: "JumpingJaxLLC.com",
    game: "Basketball Shootout",
    challenge: "Three shots each. High score wins.",
    hooks: [
      "Christmas halftime challenge",
      "Christmas hoops showdown?",
      "Who's got the hot hand?",
    ],
  },
];
export function gameDay(now = new Date()) {
  const today = businessDateFromAsOf(now.toISOString());
  if (!today) return;
  for (const game of schedules) {
    const entry = SEASONAL_OPPORTUNITY_CATALOG.find(
      (x) => x.key === game.season,
    );
    if (!entry) continue;
    const window = resolveOpportunityWindow({ entry, businessDate: today });
    const days = daysBetweenDates(today, game.date);
    if (
      !window ||
      days == null ||
      days < 0 ||
      days > entry.preparationLeadDays ||
      game.date < window.startDate ||
      game.date > window.endDate
    )
      continue;
    const theme = localThemeCandidates({
      query: game.sport,
      refinements: [],
      rejected: [],
    }).find((x) => x.label.toLowerCase() === game.sport);
    const source = playSources().find(
      (x) => x.category === "inflatable-games" && x.title.endsWith(game.game),
    );
    if (!source || !theme) continue;
    const occasion = {
      ...game,
      theme: entry.name + " " + theme.label,
      themeAsset: theme.imageUrl,
      photo: source.url,
      link: source.link,
    };
    return {
      title: game.title,
      url: game.url,
      platform: "sports calendar",
      published: null,
      eventAt: game.date + "T12:00:00-05:00",
      metrics: {},
      description:
        "Holiday family entertainment idea • " +
        source.title +
        ". Schedule checked " +
        game.verified +
        ". No engagement data or affiliation.",
      thumbnail: source.url,
      occasion,
    };
  }
}
export type Occasion = NonNullable<ReturnType<typeof gameDay>>["occasion"];

type Evidence = {
  title?: string;
  platform?: string;
  eventAt?: string;
  url?: string;
};
export function activeGame(profile: { cta?: string }, now = new Date()) {
  const game = gameDay(now);
  return game &&
    profile.cta
      ?.toLowerCase()
      .includes("https://" + game.occasion.domain.toLowerCase() + "/")
    ? game
    : undefined;
}
// A local calendar listing can supply a sport and date, never copy or sponsorship.
export function matchLocalGame(
  item: Evidence,
  profile: { cta?: string },
  now = new Date(),
) {
  if (
    item.platform !== "events" ||
    !item.url?.startsWith("https://discovergreenwood.com/event/") ||
    !item.eventAt ||
    !item.title ||
    !/\bbasketball\b/i.test(item.title)
  )
    return;
  const event = Date.parse(item.eventAt);
  if (
    !Number.isFinite(event) ||
    event <= now.getTime() ||
    event - now.getTime() > 21 * 86400000
  )
    return;
  const game = activeGame(profile, now);
  const date = businessDateFromAsOf(item.eventAt);
  if (!game || !date || date > game.occasion.date) return;
  return {
    ...game.occasion,
    date,
    url: item.url,
    title: item.title,
    hooks: [
      "Holiday hoops challenge",
      "Kids vs. grown-ups?",
      "Who's got the hot hand?",
    ],
    local: true,
  };
}
