// Source titles are evidence only. Only our own directions can enter an editor.
const school = "schools-daycares",
  party = "birthday-parties",
  yard = "backyard-fun",
  church = "church-events",
  water = "summer-water-slides";
const plays: Record<string, [RegExp, string, string, string, string]> = {
  festival: [
    /street fair|craft fair|festival/i,
    church,
    "Meet us at the fair",
    "A colorful ticket becomes an invitation to family night.",
    "Start close on a parent taking a paper ticket. Track the ticket toward a row of outdoor booths, then pull wide to show the inflatable and a waving volunteer.",
  ],
  tabletop: [
    /tabletop|game night/i,
    church,
    "Roll for a party",
    "A giant foam die picks the next family game.",
    "Follow a foam die rolling across the lawn. When it stops, a host points to the matching numbered game station beside the inflatable.",
  ],
  cinema: [
    /box office|movie night|cinema/i,
    party,
    "Birthday premiere",
    "The birthday guest gets a red carpet entrance.",
    "Glide along a short red carpet on the grass as a family arrives. A parent lifts a homemade clapperboard to reveal the birthday setup.",
  ],
  story: [
    /storytime|storybook|read aloud/i,
    yard,
    "Turn the page",
    "A pop-up book opens onto the real backyard party.",
    "An adult opens a handmade pop-up book showing a small paper party tent. Match cut to the same tent beside the real attraction as guests arrive.",
  ],
  rhythm: [
    /dance|rhythm|jazz|piano|band\b|music|beat\b|tiles 3/i,
    party,
    "Birthday beat drop",
    "Clap twice, freeze, then reveal the birthday crowd.",
    "Track two claps from a parent, hold a freeze pose for a beat, then pull wide as the party crowd mirrors the pose beside the attraction.",
  ],
  sort: [
    /sort|tidy|clean room|organize/i,
    party,
    "Color match",
    "A rainbow of party cups clicks into the colors of the inflatable.",
    "Slide across a row of party cups as a host places the missing color. Tilt up to match the colors on the real inflatable.",
  ],
  gifts: [
    /gift|christmas|present|unbox/i,
    party,
    "Too big to wrap",
    "Open a tiny gift box to reveal a party too big to wrap.",
    "A parent lifts a tiny gift box lid toward the lens. As it clears, reveal the whole party behind it, guests applauding beside the attraction.",
  ],
  blocks: [
    /block|tetris|brick|stack|tower/i,
    school,
    "One piece left",
    "Fit the last block into a tiny model, then reveal the real field day.",
    "A hand places one last foam block in a tabletop field day model. Match the shape to the full-size attraction as the camera rises.",
  ],
  speed: [
    /race|racing|racer|kart|speed|sprint|track meet|formula 1/i,
    school,
    "Photo finish",
    "A stopwatch clicks and the crowd erupts at the finish line.",
    "Start on a coach stopping a timer. Rack focus to a student crossing a chalk finish line on the grass beside the attraction. Friends cheer.",
  ],
  egg: [
    /egg|hatch/i,
    yard,
    "What just hatched?",
    "A toy egg opens on a picnic table and frames the backyard party.",
    "An adult opens a bright toy egg on a picnic table. Push between the two halves to reveal a backyard party in full swing.",
  ],
  puzzle: [
    /puzzle|sudoku|doku|mahjong|jigsaw|match 3/i,
    church,
    "The missing piece",
    "One puzzle piece completes a picture of family night.",
    "A volunteer fits a final piece into a photo puzzle. Match cut to the same angle of the real inflatable as families arrive.",
  ],
  sports: [
    /football|touchdown|super bowl|quarterback|nfl\b|college playoff/i,
    school,
    "Tiny tailgate",
    "Follow a foam football from the bleachers to a family fan zone.",
    "Follow a foam football carried by a fan past the bleachers. Pan toward families waving beside the attraction under stadium lights.",
  ],
  hoops: [
    /basketball|nba\b|dunk|hoops/i,
    school,
    "Nothing but net",
    "A swish cuts to a perfect cornhole toss at the school carnival.",
    "Match a basketball dropping through a net to a beanbag landing on a cornhole board, then reveal the school carnival behind it.",
  ],
  build: [
    /build|township|city|tycoon|sandbox|craft\b/i,
    yard,
    "Build a party",
    "A backyard blueprint folds away to reveal the finished setup.",
    "A parent aligns a simple hand-drawn party plan with the yard, then folds it down to reveal the matching inflatable and picnic tables.",
  ],
  snow: [
    /sled|skiing|snowboard|snowball|snow day/i,
    party,
    "Snow day switch",
    "A snowy window gives way to a warm indoor bounce party.",
    "Focus on a paper snowflake on a frosty window, then glide past it to reveal a bright indoor birthday party with families waving.",
  ],
  fishing: [
    /fish|ocean|aquarium|fisch|dive\b/i,
    water,
    "Big catch",
    "A toy fish swims across the lens to reveal the water slide.",
    "Follow a toy fish past the lens at a picnic table. Tilt toward the real water slide and catch sunlight sparkling on the spray.",
  ],
  pets: [
    /pet\b|adopt|puppy|kitten|animal|cat simulator/i,
    yard,
    "Party scout",
    "Follow paw prints to a backyard birthday surprise.",
    "Track colorful chalk paw prints down a garden path to a parent holding a plush puppy. Lift to reveal the inflatable behind them.",
  ],
  light: [
    /laser tag|neon|glow/i,
    party,
    "Glow relay",
    "A glow bracelet passes the party colors down the line.",
    "Follow a ripple of glowing bracelets as friends raise their hands one by one on the sidelines. End wide on the attraction.",
  ],
  chess: [
    /chess|checkers|board game/i,
    church,
    "Your move",
    "A chess piece lands and family game night comes into focus.",
    "An adult sets a giant chess piece on an outdoor board. Rack focus to a busy family night with lawn games beside the inflatable.",
  ],
  plants: [
    /garden|farm|harvest|grow a|bee swarm/i,
    church,
    "Party in bloom",
    "A sunflower opens the view onto a church lawn full of families.",
    "Glide through a close foreground of sunflowers to reveal families arriving on the church lawn. A volunteer waves beside the inflatable.",
  ],
  team: [
    /1v1|minigame|mini game|versus|duel|rivals|relay/i,
    school,
    "Pick a team",
    "Two school colors compete for the loudest cheer.",
    "Pan between two school spirit groups beside the attraction. Each raises a different color of pom-pom in turn before everyone cheers together.",
  ],
  soccer: [
    /soccer|world cup|goalkeeper|futsal/i,
    school,
    "Goal celebration",
    "A team celebration ripples all the way to the inflatable.",
    "Follow a sideline wave along a row of soccer fans, ending on a wide shot of the school fun zone beside the field.",
  ],
  mystery: [
    /hide and seek|hideout|find the|scavenger|hidden object/i,
    yard,
    "Spot the star",
    "Hide three gold stars around the party for viewers to spot.",
    "Pan past three gold paper stars tucked among the decorations on a picnic table, finishing on the full backyard inflatable.",
  ],
  travel: [
    /bus |train simulator|road trip|airport|truck simulator/i,
    school,
    "Next stop, field day",
    "A toy bus rolls across a map to the real school carnival.",
    "Follow a toy bus across a paper map. Tip the camera up as it stops at a little flag to reveal the real school carnival.",
  ],
  flip: [
    /flip for|thrift|fashion|dress up|outfit/i,
    party,
    "Party makeover",
    "A hat swap turns a regular afternoon into birthday mode.",
    "A parent swaps a baseball cap for a paper party crown. Follow the brim to reveal the whole birthday party behind them.",
  ],
  splash: [
    /water slide|waterslide|water park|waterpark|splash|surfing/i,
    water,
    "Splash replay",
    "One splash gets a slow-motion replay in a pair of sunglasses.",
    "Catch spray from the water slide in a parent's sunglasses. Pull back as the droplets fall to reveal the entire slide.",
  ],
  snack: [
    /cook|food|pizza|popcorn|restaurant|bakery|feed a/i,
    church,
    "Concession cam",
    "Follow the first popcorn of the night to the family festival.",
    "Start on popcorn tumbling into a bag. Follow the volunteer handing it to a parent and reveal the attraction across the lawn.",
  ],
  freeze: [
    /freeze|stop motion|mannequin|statue|red light green light/i,
    party,
    "Pause the party",
    "Everyone by the cake freezes except one dancing grandpa.",
    "Orbit a frozen group posing by a cake table. One grandparent does a tiny dance, then everyone breaks into laughter.",
  ],
};
export function playFor(title: string, fallback?: string) {
  if (
    /horror|snipe|defense|ragdoll|fps\b|death|kill|murder|gun|shooter|blood|fight|war\b|crash|casino|cash|betting|gambl|poker|prison|steal|sex|robbery|traged|injur|fatal|attack|scandal|shooting|dies\b|abuse|politic|election/i.test(
      title,
    )
  )
    return;
  return Object.keys(plays).find((k) => plays[k][0].test(title)) ?? fallback;
}
export function trendBrief(key?: string) {
  if (!key || !Object.hasOwn(plays, key)) return;
  const [, campaign, name, hook, action] = plays[key];
  return {
    campaign,
    name,
    hook,
    action,
    text:
      action +
      " Keep the real Jumping Jax equipment, colors and layout unchanged. Photorealistic five-second video with natural motion and adult supervision. Keep activities off the landing area. No added logos or text.",
  };
}
export type Signal = {
  title: string;
  source: string;
  url: string;
  metric: string;
  key: string;
  category?: string;
};
export type Snapshot = {
  checked: string;
  signals: Signal[];
  unavailable: string[];
};

export function categoryOf(row: Signal) {
  if (row.category) return row.category;
  if (["sports", "hoops", "soccer", "team", "speed"].includes(row.key))
    return "Sports";
  if (row.source === "App Store" || row.source === "Roblox")
    return "Games & play";
  if (row.source === "YouTube") return "Movies & video";
  if (row.key === "rhythm") return "Music & dance";
  return "Popular searches";
}
export function filterTrends(
  signals: Signal[],
  category: string,
  source: string,
  query: string,
) {
  const words = query.toLowerCase().trim().split(/\s+/);
  return signals.filter((row) => {
    if (
      (category && categoryOf(row) !== category) ||
      (source && source !== row.source)
    )
      return false;
    const brief = trendBrief(row.key);
    const haystack = [
      row.title,
      row.metric,
      row.source,
      categoryOf(row),
      brief?.name,
      brief?.hook,
    ]
      .join(" ")
      .toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}
