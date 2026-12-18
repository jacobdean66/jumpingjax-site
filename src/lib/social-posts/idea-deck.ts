import { SOCIAL_CAMPAIGNS } from "./social-campaigns";
import { actionsFor, worlds } from "./creative";

// Each story has a distinct visual premise, a payoff, a hook and a way to frame it.
export const stories = [
  [
    "The tiny commissioner",
    "A child in an oversized headset signals the start from the sideline.",
    "A parent salutes like a rookie.",
    "Who put the kids in charge?",
    "Use a low sports broadcast angle.",
  ],
  [
    "The giggle investigation",
    "A detective follows a trail of laughter with a toy magnifying glass in the foreground.",
    "The detective breaks character and laughs.",
    "Where did that laugh come from?",
    "Frame the attraction through a circular foreground blur.",
  ],
  [
    "Greenwood weather desk",
    "A parent uses a paper fan as a microphone and points out the party forecast.",
    "A tiny reporter takes over with a deadpan nod.",
    "Greenwood, expect scattered giggles.",
    "Compose it like a local weather segment.",
  ],
  [
    "The last serious grown-up",
    "One adult folds both arms while everyone nearby does a shoulder shimmy.",
    "One shoulder quietly joins in.",
    "I’m just here to watch.",
    "Keep a deadpan, symmetrical composition.",
  ],
  [
    "Saturday in miniature",
    "A child holds a small paper viewfinder so the whole scene appears to fit inside it.",
    "The little hands open wide in disbelief.",
    "Can you fit Saturday in your pocket?",
    "Use forced perspective with the real attraction beyond the hands.",
  ],
  [
    "The applause relay",
    "Three guests pass a clap along the sidelines in a ripple.",
    "The last guest conducts an imaginary orchestra.",
    "Pass the cheer down the line.",
    "Frame a diagonal row with the attraction behind it.",
  ],
  [
    "Wildlife of the weekend",
    "A mock nature guide spots a rare species of dancing parent from the edge of the crowd.",
    "The parent spots the camera and freezes.",
    "A rare sighting in Greenwood.",
    "Use a candid documentary angle past soft foreground shapes.",
  ],
  [
    "The invisible remote",
    "A child pantomimes pressing pause from a clear spectator area.",
    "The adults freeze mid-cheer except for one slowly waving hand.",
    "Who paused the parents?",
    "Use a locked wide shot with precise comic timing.",
  ],
  [
    "The sock parade",
    "A family on the sidelines shows off wildly mismatched socks with tiny heel taps.",
    "A grandparent wins the pose-off.",
    "The unofficial sock championships.",
    "Compose from ankle height with the play area in the distance.",
  ],
  [
    "Color detectives",
    "A guest holds a color swatch up to match the brightest detail in the photo.",
    "Three matching sleeves pop into the edge of frame.",
    "Which color gives it away?",
    "Use clean blocks of color and true vinyl texture.",
  ],
  [
    "The family time capsule",
    "A parent recreates a goofy childhood pose with a child beside them.",
    "Both point at each other as if looking in a mirror.",
    "Same grin, next generation.",
    "Use warm home movie grain and a candid off-center crop.",
  ],
  [
    "The imaginary red carpet",
    "Two adults mime opening velvet ropes beside a clear spectator path.",
    "A child gives a tiny royal wave from level ground.",
    "The guest of honor has arrived.",
    "Frame like a film premiere with natural highlights.",
  ],
  [
    "The one-person pep band",
    "A spectator drums an imaginary beat with two fingers on a knee.",
    "Nearby parents answer with a perfectly timed double clap.",
    "Who needs a halftime band?",
    "Frame hands in the foreground and the real setup beyond.",
  ],
  [
    "The secret handshake",
    "A child teaches a grown-up a two-beat handshake well away from play.",
    "They miss the high five and turn it into matching jazz hands.",
    "Our club has one rule.",
    "Use a close two-shot with the featured rental clearly visible.",
  ],
  [
    "The postcard trick",
    "A hand holds an empty postcard frame around the real scene.",
    "A friend peeks around the edge with a huge grin.",
    "Wish you were right here.",
    "Compose a frame within a frame.",
  ],
  [
    "The silent movie",
    "An adult spectator mimes an exaggerated gasp and clutches an imaginary pearl necklace.",
    "A child copies the expression with perfect comic timing.",
    "No words needed.",
    "Use expressive silent-film staging while keeping the original colors.",
  ],
  [
    "The party pit crew",
    "Two relatives in the spectator area synchronize their folding chair setup like a racing team.",
    "They sit and exchange a solemn thumbs-up.",
    "The fastest seats in town.",
    "Use a low, centered pit-lane perspective.",
  ],
  [
    "The family jury",
    "Three spectators consider the scene with mock courtroom seriousness.",
    "All three give a simultaneous thumbs-up.",
    "Has the jury reached a verdict?",
    "Use a straight-on portrait of the spectators with the attraction visible.",
  ],
  [
    "The encore button",
    "A child points at an imaginary button on a grandparent’s palm.",
    "The grandparent repeats the same silly dance step.",
    "One more time?",
    "Frame the tiny gesture against the full celebration.",
  ],
  [
    "The unofficial mascot",
    "A parent works a plain sock puppet from behind a spectator bench.",
    "A child teaches the puppet to wave.",
    "Meet the smallest member of the team.",
    "Use a puppet-eye view with the real attraction in focus.",
  ],
] as const;
const settings: Record<string, [string, string, string]> = {
  "birthday-parties": [
    "birthday party",
    "a cake table at the edge of the celebration",
    "the birthday crew",
  ],
  "summer-water-slides": [
    "summer splash day",
    "a row of bright towels beyond the splash area",
    "the splash squad",
  ],
  "backyard-fun": [
    "backyard get-together",
    "a picnic blanket under a shade tree",
    "the neighborhood crew",
  ],
  "church-events": [
    "church family night",
    "a volunteer welcome table beside the fellowship hall",
    "the family night volunteers",
  ],
  "schools-daycares": [
    "school field day",
    "school pennants and distant bleachers",
    "the field day team",
  ],
  "comedy-kids-acting-like-adults": [
    "kids running the show",
    "a pretend planning desk beside the play area",
    "the junior bosses",
  ],
  "beat-the-heat": [
    "summer cool-down",
    "a shaded lemonade table away from play",
    "the cool-down crew",
  ],
  "toddler-fun": [
    "little ones’ playdate",
    "a quiet parent seating area",
    "the little explorers and their parents",
  ],
  "last-minute-availability": [
    "spontaneous weekend party",
    "a hand-drawn party plan on a picnic table",
    "the weekend crew",
  ],
  "customer-testimonials": [
    "candid party documentary",
    "a family photo corner with no quotes or endorsements",
    "the camera crew",
  ],
  "new-inventory": [
    "attraction spotlight",
    "a spectator area facing the featured attraction",
    "the first-look crew",
  ],
  "private-parties": [
    "private celebration",
    "a welcome table with folded place cards",
    "the guest list",
  ],
};
const angles = [
  "family scrapbook",
  "mock sports special",
  "miniature theater",
  "local news parody",
  "silent comedy",
  "one-take documentary",
  "retro variety show",
  "storybook",
  "mystery trailer",
  "behind the camera",
];
const details = [
  "soft background chatter and candid smiles",
  "a foreground detail echoing the main color",
  "subtle reflections on the real surfaces",
  "natural shadows grounding every object",
  "a soft foreground silhouette for depth",
  "a bright accent in the far background",
  "a crisp center and softly blurred edges",
  "small handmade decorations away from play",
  "a foreground ribbon in the rental colors",
  "a clean view of the full setup",
];
const calls = [
  "Who would you bring?",
  "Tag your party planner.",
  "Which moment would you replay?",
  "Plan your party with Jumping Jax.",
  "What would your crew do?",
  "Check your date at jumpingjaxllc.com.",
  "Send this to your favorite teammate.",
  "Who gets the first cheer?",
  "What’s your party tradition?",
  "Save this for your next celebration.",
  "Who would steal the show?",
  "Pick your party soundtrack.",
  "Who’s on your guest list?",
  "Name your dream party theme.",
  "Which friend would be first in line?",
];
const effects = [
  "Trace a passing highlight along one visible seam.",
  "Let a soft shadow move across the surface.",
  "Show a subtle natural vinyl ripple.",
  "Reflect the dominant color onto the nearby ground.",
  "Follow a real stitched panel with a glint.",
  "Catch a small change in light on a curved edge.",
  "Show gentle movement in an existing loose decorative detail.",
  "Keep the structure still while its shadow shifts.",
  "Emphasize a realistic soft surface response.",
  "Reveal the texture of the original material in side light.",
];
const journey = [
  [
    "The same wave",
    "Repeat a familiar little wave toward the camera.",
    "The wave becomes a warm salute.",
    "Some things never change.",
  ],
  [
    "A year in a step",
    "Take a single step toward the same patch of light.",
    "Pause in the light and smile.",
    "Look how far we’ve come.",
  ],
  [
    "The handoff",
    "Pass a folded paper star toward the edge of frame.",
    "A second hand gently accepts it.",
    "Your turn to shine.",
  ],
  [
    "Back to the beginning",
    "Look over one shoulder with a knowing grin.",
    "Recreate the expression in the first photo.",
    "Remember this look?",
  ],
  [
    "The door opens",
    "Open a door just enough to reveal the destination.",
    "Turn back to invite the viewer along.",
    "What’s on the other side?",
  ],
  [
    "A wish in the wind",
    "Blow a dandelion toward the lens.",
    "Follow the seeds with an upward glance.",
    "One wish, many years.",
  ],
  [
    "Mirror of memories",
    "Hold a photo beside the same face today.",
    "Lower the photo to reveal a matching smile.",
    "Two moments, one smile.",
  ],
  [
    "The last page",
    "Turn the final page of a scrapbook.",
    "Close the book with a gentle nod.",
    "Our story keeps going.",
  ],
  [
    "The big reveal",
    "Step aside to show the view behind you.",
    "Open both arms to welcome the crowd.",
    "And here we are.",
  ],
  [
    "The old dance",
    "Repeat two beats of a favorite dance.",
    "Finish with the original pose.",
    "Still got the moves.",
  ],
  [
    "Following the light",
    "Reach toward a patch of sunlight on the wall.",
    "Follow its outline with a fingertip.",
    "Every year a little brighter.",
  ],
  [
    "The arrival",
    "Set down a small travel bag and look around.",
    "Exhale and smile at the destination.",
    "Home at last.",
  ],
  [
    "Paper airplane",
    "Send a paper airplane across the frame.",
    "Watch it coast gently out of sight.",
    "Where will we land?",
  ],
  [
    "The countdown",
    "Count down on three fingers.",
    "Look straight into the lens and grin.",
    "Three, two, one…",
  ],
  [
    "A small tradition",
    "Tie a familiar ribbon around a keepsake.",
    "Hold it up to catch the light.",
    "This one stays with us.",
  ],
] as const;
const journeys = [
  "a window seat with soft morning light",
  "a tree-lined path",
  "a family kitchen at dusk",
  "a sunlit porch",
  "a quiet station platform",
  "a school courtyard",
  "a scrapbook table",
  "a lakeside overlook",
  "a doorway framed by flowers",
  "a park bench beneath autumn leaves",
];
const destinations: Record<string, string[]> = {
  Person: [
    "a grandparent holding a childhood photograph",
    "a future version of the traveler",
    "a friend waiting with a homemade sign",
    "a mentor holding a familiar keepsake",
    "three generations posing together",
  ],
  Place: [
    "a lantern-lit town square",
    "a lakeside cabin",
    "the school football stands",
    "a garden of giant paper flowers",
    "the original family porch",
  ],
  Theme: [
    "a childhood wish coming true",
    "one party through four seasons",
    "a scrapbook coming to life",
    "a reunion across generations",
    "a backyard turning into a tiny planet",
  ],
  Movie: [
    "a silent comedy premiere",
    "an original train station mystery",
    "a sweeping musical finale",
    "a tiny backyard adventure film",
    "a festival of floating memories",
  ],
  Event: [
    "a Friday night fan zone",
    "a church family picnic",
    "a class reunion",
    "a birthday dance circle",
    "a school field day finale",
  ],
  Game: [
    "an original pixel-art finish line",
    "a giant tabletop game board",
    "a hand-painted treasure island",
    "a carnival ring toss finale",
    "an imaginary garden racing podium",
  ],
  "TV show": [
    "a family game show podium",
    "a local weather desk",
    "a nature documentary set",
    "a tiny sports commentary booth",
    "a home movie talk show",
  ],
  Animation: [
    "a folded paper town",
    "a clay miniature birthday party",
    "a pastel chalk world",
    "a watercolor forest",
    "a stop-motion family album",
  ],
};
export type Context = {
  destination?: string;
  campaign?: string;
  product?: string;
  category?: string;
  theme?: string;
  venue?: string;
  image?: boolean;
  seconds?: number;
  empty?: boolean;
  journey?: boolean;
};
const props = [
  "A pair of cornhole boards in a separate games area",
  "A striped popcorn cart in the concession area",
  "A lemonade stand with clear cups",
  "A shaded family check-in table",
  "A school spirit pennant arch beside the path",
  "A family photo booth with a blank backdrop",
  "A sno-cone counter beside the picnic area",
  "A covered spectator bench",
  "A volunteer welcome tent",
  "A hand-painted ring toss station",
  "A party favor table",
  "A shaded water station",
  "A picnic table with checkered cloth",
  "A sideline scoreboard with blank panels",
  "A little prize booth with ribbons",
];
// Keep evidence-dependent campaigns available only through the manual selector.
const suggestedCampaigns = SOCIAL_CAMPAIGNS.filter(
  (x) => !["last-minute-availability", "customer-testimonials"].includes(x.id),
);
export type Kind =
  | "Prop"
  | "World"
  | "Campaign"
  | "Destination"
  | "Title"
  | "Direction"
  | "Theme"
  | "Caption"
  | "Action"
  | "Reaction"
  | "Setting"
  | "Motion"
  | "Hook"
  | "Ending"
  | "Narration"
  | "Scene";
// Each group contributes a different visual cue to each shot, even for custom themes.
const treatments: [RegExp, string[]][] = [
  [
    /football|sports|stadium|pep rally|fan zone|halftime/i,
    [
      "Use the bleachers as a distant backdrop.",
      "Frame the action between two team pennants.",
      "Catch the sideline cheer in the same frame.",
      "Use a low angle like a game-day replay.",
      "Show the marching band in soft focus.",
    ],
  ],
  [
    /church|fellowship|festival|carnival/i,
    [
      "Use a volunteer tent as a backdrop.",
      "Show neighbors greeting each other beyond the play area.",
      "Frame a row of concession tents in the distance.",
      "Show a cornhole game well away from the entrance.",
      "Catch a volunteer waving to an arriving family.",
    ],
  ],
  [
    /pirate|treasure|island|ocean/i,
    [
      "Show a folded treasure map in the foreground.",
      "Frame the view like a spyglass.",
      "Use a distant striped sail as an accent.",
      "Show a tiny paper ship near the lens.",
      "Catch a brass compass glint in the foreground.",
    ],
  ],
  [
    /space|galaxy|planet|astronaut|cosmic/i,
    [
      "Frame the scene through a cardboard porthole.",
      "Catch a soft star-shaped reflection.",
      "Float a paper planet in the foreground.",
      "Use a mission-control camera angle.",
      "Frame the action between miniature moons.",
    ],
  ],
  [
    /mystery|detective|investigation/i,
    [
      "Focus on a tiny clue before the reveal.",
      "Frame a curious shadow.",
      "Hide a clue in the color palette.",
      "Use a detective’s point of view.",
      "Echo the first clue in the last detail.",
    ],
  ],
  [
    /school|field day|classroom/i,
    [
      "Use a class pennant in the foreground.",
      "Set the school buildings softly out of focus.",
      "Frame two teachers cheering in the distance.",
      "Catch the color of a team shirt in the foreground.",
      "Show the spectator line from a child’s eye level.",
    ],
  ],
];
function themeCue(style: string, turn: number, index: number) {
  const group = treatments.find(([match]) => match.test(style));
  if (group) return group[1][(turn + index) % 5];
  const concept = style.slice(0, 65);
  return (
    [
      "Use the color palette of ",
      "Frame this as the opening of ",
      "Pick one background detail inspired by ",
      "Borrow the mood of ",
      "Build the composition around ",
    ][(turn + index) % 5] +
    concept +
    "."
  );
}
export function five(kind: Kind, c: Context, turn: number) {
  const [event, place, crew] =
    settings[c.campaign || ""] || settings["birthday-parties"];
  const indoor = c.category === "facility";
  const venue = c.venue || (indoor ? "the original indoor party room" : place);
  const subject = c.product?.slice(0, 70) || "the featured attraction";
  const actions = actionsFor({ title: subject, category: c.category || "" });
  const style = c.theme?.trim();
  const motifs =
    kind === "Theme" || c.journey || c.empty
      ? []
      : stories.filter((x) => style?.includes(x[0]));
  const preset = worlds.find((x) => x[0] === style);
  const productOnly = c.empty && !c.journey;
  const palette = c.journey ? journey : stories;
  return Array.from({ length: 5 }, (_, i) => {
    const n = turn * 5 + i,
      index = (n * 7) % palette.length,
      round = Math.floor(n / palette.length);
    const [name, act, reaction, hook] = palette[index];
    const motif = motifs.length ? motifs[i % motifs.length] : undefined;
    const lens = productOnly
      ? [
          "Use a low corner angle.",
          "Frame the full silhouette.",
          "Show a close detail of the material.",
          "Use a centered catalog composition.",
          "Show scale against the setting.",
        ][i]
      : stories[(index + round * 3) % stories.length][4];
    const angle = angles[(n + round * 3) % angles.length],
      detail = details[(n * 3) % details.length];
    const theme = productOnly ? "Color study · " + angle : name + " · " + angle;
    const location = c.journey
      ? c.venue || journeys[n % journeys.length]
      : venue;
    const setting = location + " with " + detail + ".";
    const productAction =
      actions[(turn * 2 + (i === 4 ? 1 : 0)) % actions.length] + ".";
    const motion = effects[n % effects.length];
    const physical =
      !c.journey &&
      c.category &&
      !c.empty &&
      (i === 2 || i === 4) &&
      !motif &&
      kind !== "Theme";
    const action = productOnly ? motion : physical ? productAction : act;
    const visual = productOnly ? "Focus on " + detail + "." : action;
    const finish = productOnly
      ? "Hold on " + detail + "."
      : physical
        ? [
            "A spectator cheers from a clear sideline.",
            "Two friends share a high five away from play.",
            "A parent mimes an instant replay from the sideline.",
            "A volunteer leads a wave beside the crowd.",
            "A friend claps twice from the spectator area.",
            "A parent punches the air in mock triumph.",
          ][(turn * 2 + (i === 4 ? 1 : 0)) % 6]
        : reaction;
    const title =
      round % 3 === 0 ? name : round % 3 === 1 ? name + " · " + crew : hook;
    const intro = c.journey
      ? ""
      : (indoor
          ? "Keep the actual indoor room, mats and equipment. "
          : c.venue
            ? "Keep the selected venue. "
            : "At the " + event + " near " + place + ". ") +
        (c.product
          ? "Feature " + subject + ". "
          : "Keep the attraction in the source photo. ");
    const treatment = style
      ? preset
        ? preset[2] + " "
        : kind === "Direction" && c.product && !c.campaign
          ? "Style the scene as " + style + ". "
          : ""
      : "Style it like a " + angle + ". ";
    const frame =
      motif && motif[0] !== name
        ? i % 2 === 0
          ? motif[4] + " "
          : motif[1] + " "
        : "";
    const shot = c.image
      ? "One still photo. " + visual + " " + lens + " Show " + detail + "."
      : (c.seconds === 10 ? "Open on " + detail + ". " : "") +
        action +
        " " +
        finish +
        " " +
        lens;
    const cue =
      style &&
      !motif &&
      !preset &&
      !c.journey &&
      !c.empty &&
      kind !== "Theme" &&
      !indoor && !c.venue
        ? themeCue(style, turn, i) + " "
        : "";
    const preview = cue + frame + shot;
    const direction = intro + treatment + preview;
    const call = calls[n % calls.length];
    const caption =
      (physical ? "Let’s hear it for " + crew + "!" : hook) +
      " " +
      (motif ? motif[3] : "Meet " + crew + ".") +
      " " +
      call;
    const headline = c.journey
      ? name
      : productOnly
        ? "A closer look · " + angles[n % angles.length]
        : motif
          ? motif[0] + " · " + name
          : style && !c.venue && kind === "Title"
            ? name + " · " + style.slice(0, 55)
            : physical
              ? crew + " · " + angles[n % angles.length]
              : title;
    const world = worlds[n % worlds.length];
    const campaign = suggestedCampaigns[n % suggestedCampaigns.length];
    const destination =
      (destinations[c.destination || "Place"] || destinations.Place)[
        (i + turn) % 5
      ] +
      ", " +
      detail +
      ".";
    const content: Record<Kind, string> = {
      Prop: props[n % props.length],
      World: world[0],
      Campaign: campaign.id,
      Destination: destination,
      Title: headline,
      Theme: theme,
      Direction: direction,
      Scene: direction,
      Caption: caption,
      Action: action,
      Reaction: finish,
      Setting: setting,
      Motion: motion,
      Hook: hook,
      Ending: c.journey ? hook : call,
      Narration: hook + " Here comes " + crew + ". " + call,
    };
    return {
      title: headline,
      theme,
      text: content[kind],
      direction,
      caption,
      hook,
      action,
      finish,
      lens,
      preview,
      option: kind === "Campaign" ? campaign.label : content[kind],
      example:
        kind === "Campaign"
          ? campaign.description
          : kind === "World"
            ? world[1] + " " + world[2]
            : "",
    };
  });
}
