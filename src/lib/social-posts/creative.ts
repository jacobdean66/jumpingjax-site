import { eventSchema, eventDirection } from "./event-scene";
import { z } from "zod";

export type Product = {
  title: string;
  category: string;
  url: string;
  link: string;
  slug: string;
  age: string;
  description: string;
};
export type Angle = {
  label: string;
  file: Blob;
  features: string;
  approved: boolean;
};
export const goals = [
  "Bookings",
  "Laughs",
  "Comments",
  "Imagination",
  "Family memories",
  "No people",
  "Low cost",
];
export const people = [
  "Children",
  "Teens",
  "Adults",
  "Parents & children",
  "Grandparents & grandchildren",
  "School group",
  "Church group",
  "Corporate team",
  "Original cartoon characters",
  "Nobody",
];
export const roles = [
  "Participant",
  "Challenger",
  "Spectator",
  "Cheerleader",
  "Announcer",
  "Reacting parent",
  "Referee",
  "Birthday guest",
  "Supervisor",
];
export const moods = [
  "Excited",
  "Competitive",
  "Silly",
  "Dramatic",
  "Surprised",
  "Confident",
  "Curious",
  "Overly serious",
  "Exaggerated",
];
export const styles = ["Realistic", "Enhanced", "Fantasy"] as const;
export const cameras = [
  "Locked",
  "Push in",
  "Pull back",
  "Pan left",
  "Pan right",
  "Follow the action",
  "Low wide angle",
];
export const effects = [
  "None",
  "Wink",
  "Swing",
  "Flutter",
  "Sparkle",
  "Glow",
  "Ripple",
  "Paw prints",
  "Comic burst",
  "Snow",
  "Bubbles",
  "Confetti",
  "Mist",
  "Sunbeams",
  "Lightning",
  "Orbiting stars",
  "Color bands",
  "Waveform",
];
export const materials = [
  "Original",
  "Cartoon",
  "Chrome",
  "Ice",
  "Neon",
  "Sketch",
  "Pastel",
];
export const settings = [
  "Original",
  "Backyard",
  "Beach",
  "Galaxy",
  "Night game",
  "Snow day",
  "Jungle",
  "Sunset",
  "Custom photo",
];
export const sounds = [
  "None",
  "Clap",
  "Splash",
  "Bell",
  "Boing",
  "Crowd",
  "Whistle",
  "Purr",
  "Whoosh",
  "Sound quiz",
];
export const music = [
  "pop",
  "dance",
  "country",
  "cinematic",
  "lofi",
  "ambient",
];
export const categoryNames: Record<string, string> = {
  "bounce-houses": "Bounce houses",
  combos: "Combos",
  slides: "Dry slides",
  "water-slides": "Water slides",
  "obstacle-courses": "Courses",
  "inflatable-games": "Games",
  facility: "Indoor",
  "yard-games": "Yard games",
  "foam-parties": "Foam parties",
  accessories: "Extras",
};
// Each world defines a hook, visual device, finish and soundtrack.
export const worlds = [
  [
    "Comedy",
    "Dad called it easy.",
    "Play the moment with mock-serious sports commentary.",
    "Cut to a handmade scorecard. Ten for confidence.",
    "pop",
    "Clap",
  ],
  [
    "Cinematic",
    "One backyard is about to change forever.",
    "Start on a dramatic detail. Reveal the entire attraction on a drum hit.",
    "Hold the real wide view as the music resolves.",
    "cinematic",
    "Whoosh",
  ],
  [
    "Surreal",
    "What if the yard had its own planet?",
    "Surround the photo with miniature orbiting party props.",
    "The last orbit becomes a circle around the real attraction.",
    "ambient",
    "Bell",
  ],
  [
    "Nostalgia",
    "Remember when weekends felt this big?",
    "Use warm home-movie light and a match cut from a paper invitation.",
    "Return to the same invitation in a parent's hand.",
    "lofi",
    "Bell",
  ],
  [
    "Documentary",
    "Here we observe the birthday parent.",
    "Use the hushed tone of a wildlife documentary and a patient wide shot.",
    "The parent joins the celebration with a tiny victory dance.",
    "lofi",
    "Clap",
  ],
  [
    "Sports",
    "Who gets bragging rights?",
    "Give a small achievement a championship broadcast treatment.",
    "Freeze on the reaction, then replay the deciding moment.",
    "dance",
    "Whistle",
  ],
  [
    "Fantasy",
    "The invitation just came alive.",
    "Open a storybook border and reveal the attraction as an illustrated kingdom.",
    "The book closes on a real photograph of the rental.",
    "cinematic",
    "Sparkle",
  ],
  [
    "Science fiction",
    "Signal detected in Greenwood.",
    "A scanning light traces the silhouette like a spacecraft landing report.",
    "The scanner resolves into an ordinary sunny backyard.",
    "dance",
    "Whoosh",
  ],
  [
    "Animation",
    "Did that just move?",
    "Hand-drawn accents react in time with the action.",
    "One last illustrated detail moves after everything else stops.",
    "pop",
    "Boing",
  ],
  [
    "Emotional",
    "Who took the picture last year?",
    "A parent watches the party, then steps into the family moment.",
    "Hold the group together. This time everyone made the picture.",
    "ambient",
    "Clap",
  ],
  [
    "Interactive",
    "Can you guess the attraction?",
    "Reveal a texture, a color and a silhouette, one clue at a time.",
    "Show the whole unit and invite a guess in the comments.",
    "pop",
    "Bell",
  ],
  [
    "Luxury",
    "Make the whole afternoon feel special.",
    "Editorial sunlight, slow framing and a restrained palette.",
    "Finish on a clean, uncluttered product portrait.",
    "ambient",
    "Whoosh",
  ],
  [
    "Local",
    "Greenwood, what’s your weekend forecast?",
    "A playful mock forecast with an illustrated dial frames the photo.",
    "The dial stops at party weather. Clearly a joke, no weather claim.",
    "country",
    "Whistle",
  ],
  [
    "Abstract",
    "What color is a Saturday?",
    "Echo the actual vinyl colors as moving bands and circles.",
    "The colors resolve into the real rental photo.",
    "lofi",
    "Whoosh",
  ],
  [
    "Behind the scenes",
    "Same spot. Different Saturday.",
    "Match the same viewpoint before and after the setup reveal.",
    "Hold on the complete, real setup without people.",
    "country",
    "Bell",
  ],
  ["The junior broadcast booth","Who gave the kids the microphone?","Frame a tiny sideline press table with a toy microphone.","The youngest commentator gives a solemn nod.","pop","Whistle"],
  ["The missing giggle","Greenwood, we have a mystery.","Use a circular foreground blur like a detective lens.","The detective tries to stay serious and starts laughing.","lofi","Bell"],
  ["The family time capsule","Same grin, next generation.","Warm home movie texture and a candid off-center composition.","Match the opening pose with a new generation.","country","Whoosh"],
  ["Pocket-sized Saturday","Can Saturday fit in your hand?","Use forced perspective through a paper viewfinder in front of the real attraction.","Pull the paper away to reveal the full setup.","ambient","Bell"],
  ["The silent movie","Who paused the parents?","Shoot a silent comedy with exaggerated sideline expressions.","Everyone freezes except one hand finishing a wave.","cinematic","Clap"],
  ["Party field guide","A rare sighting in Greenwood.","Film from behind a soft foreground leaf like a nature documentary.","A dancing parent spots the camera and stands perfectly still.","lofi","Whistle"],
];
const standard = [
  "Wave to the next player from outside the play lane",
  "Copy a two-clap rhythm beside the unit",
  "Strike a victory pose on level ground",
  "Introduce the attraction like a sportscaster",
  "Lead a sideline countdown",
  "Mime a slow-motion replay well clear of play",
];
const bounce = [
  "Make two small upright bounces behind the mesh, landing on both feet",
  "Bounce on a clap, then freeze on the silent beat",
  "Make one balanced hop and finish with a superhero pose",
  "Take turns bouncing behind the mesh while a friend counts outside",
  "Land with bent knees, pause and clap back",
];
const slide = [
  "Slide seated feet first down the visible lower chute to a clear landing",
  "Show one seated rider slowing to a stop, then giving a thumbs-up",
  "Follow a single seated feet-first glide in gentle slow motion",
  "Show a rider finishing a seated descent as a friend cheers from outside the runout",
];
const games = [
  [
    /4-in-1|sports star/i,
    [
      "Shoot once at the visible basketball hoop",
      "Toss a football at the visible target",
      "Kick toward the pictured soccer goal",
      "Take one controlled swing in the clear baseball station",
    ],
  ],
  [
    /basketball/i,
    [
      "Aim one chest-height shot at the visible hoop",
      "Take a set shot and follow the ball into the return",
      "Take turns shooting while a sideline referee signals a point",
    ],
  ],
  [
    /football/i,
    [
      "Throw one spiral at the target opening",
      "Make a short controlled pass at the pictured target",
      "Aim, release, then watch the ball hit the target",
    ],
  ],
  [
    /baseball/i,
    [
      "Take a controlled swing at the floating ball in a clear batting zone",
      "Watch the ball hover, then swing once toward the backstop",
    ],
  ],
  [
    /hippo/i,
    [
      "Reach from the correct lane and pick up a single ball",
      "Show one player returning with a ball in the pictured lane",
    ],
  ],
  [
    /whac/i,
    [
      "Pop up in a visible opening and wave, no striking",
      "Two players take turns peeking out of separate openings",
    ],
  ],
] as const;
export function actionsFor(p: Pick<Product, "title" | "category">) {
  const specific: Record<string, readonly string[]> = {
    "bounce-houses": bounce,
    combos: [...bounce, ...slide],
    "water-slides": [
      ...slide,
      "Start with a seated feet-first landing and follow the splash into ripples",
      "Show a parent reacting to a small splash from well outside the runout",
    ],
    slides: slide,
    "obstacle-courses": [
      "Step around a visible soft post and wave at the exit",
      "Navigate a visible passage one step at a time",
      "Walk out of the clear exit, then celebrate away from the lane",
      "Turn sideways through the visible gap and straighten on the far side",
    ],
    "inflatable-games": games.find(([re]) => re.test(p.title))?.[1] ?? [
      "Take one turn at the visible target",
    ],
    facility: [
      "Lead a sock-footed dance on the open mat",
      "Pass a cheer down a line of three kids",
      "Freeze in a birthday pose after two heel taps",
      "Mirror a friend's shoulder shimmy",
      "Gather for a birthday photo",
      "Play rock paper scissors on the open mat",
    ],
    "foam-parties": [
      "Dance on clear footing beside the foam",
      "Catch floating bubbles from the edge",
    ],
    "yard-games": ["Take turns with the visible game from the marked position"],
  };
  return [...(specific[p.category] ?? []), ...standard];
}
export function signature(title: string) {
  const match = (
    [
      [
        /tiger/i,
        "Wink",
        "A tiger blinks, then a trail of illustrated paw prints crosses the edge.",
      ],
      [
        /pirate/i,
        "Swing",
        "A tiny anchor swings. A dotted treasure map leads to the real ship.",
      ],
      [
        /castle|princess/i,
        "Flutter",
        "Paper flags flutter above the towers as a royal invitation opens.",
      ],
      [
        /tropical|tiki|island/i,
        "Flutter",
        "Palm leaves flutter and the yard becomes a tropical island.",
      ],
      [
        /dalmatian/i,
        "Paw prints",
        "A trail of spots becomes a playful paw-print path.",
      ],
      [
        /water|hurricane|plunge|splash/i,
        "Ripple",
        "A splash becomes a summer weather dial.",
      ],
      [
        /game|sports|basketball|football/i,
        "Comic burst",
        "A comic score burst marks the final point.",
      ],
      [
        /course/i,
        "Glow",
        "A graphic trail lights the route through the visible obstacles.",
      ],
    ] as const
  ).find(([re]) => re.test(title));
  return {
    effect: match?.[1] ?? "Sparkle",
    idea:
      match?.[2] ??
      "A spark follows the silhouette before the real product reveal.",
  };
}
export const beatSchema = z.object({
  name: z.string().max(85),
  action: z.string().max(350),
  reaction: z.string().max(220),
  camera: z.string().max(65),
  cast: z.string().max(65),
  role: z.string().max(65),
  mood: z.string().max(65),
  effect: z.string().max(60),
  environment: z.string().max(160),
  equipment: z.string().max(220),
  text: z.string().max(100),
  seconds: z.number().int().min(2).max(10),
});
export type Beat = z.infer<typeof beatSchema>;
export const briefSchema = z.object({
  event: eventSchema.optional(),
  product: z.string().max(160),
  category: z.string().max(55),
  features: z.string().max(400),
  theme: z.string().max(150),
  style: z.enum(styles),
  adultOK: z.boolean(),
  beat: beatSchema,
});
export type Brief = z.infer<typeof briefSchema>;
export function direction(b: Brief, motion: boolean) {
  if (b.event)
    return eventDirection(
      b.event,
      b.product,
      b.beat,
      motion,
      b.adultOK,
      b.features,
    );
  const s = b.beat,
    empty = s.cast === "Nobody";
  return [
    motion
      ? "Animate this approved opening as one continuous five-second vertical shot. Start moving immediately."
      : "Create a vertical opening still from the reference photograph. Stage the instant BEFORE the main action. Keep hands, feet and contact points visible.",
    "Exact Jumping Jax product: " +
      b.product +
      ". Preserve its real colors, scale, shape, openings, safety mesh, labels and play lanes. Do not invent features or add text. " +
      b.features,
    "Visual direction: " +
      b.theme +
      ". " +
      s.environment +
      ". " +
      (b.style === "Realistic"
        ? "Natural commercial photography."
        : b.style === "Enhanced"
          ? "Realistic product with separate illustrated accents."
          : "Clearly illustrated original fantasy scene. Keep the product identifiable."),
    empty
      ? "No people. Show equipment and surroundings only."
      : "Fictional, fully clothed " +
        s.cast +
        ". Role: " +
        s.role +
        ". Attitude: " +
        s.mood +
        ". Wide view without identifiable faces. Separate active adult supervision. " +
        (b.adultOK
          ? "Adult participants on permitted equipment in separate turns only."
          : "Adults remain on the sidelines, never on the equipment.") +
        " Use similar-sized participants, one seated feet-first rider and a clear landing for slides. No flips, collisions, unsafe stunts or blocked exits.",
    "Action: " +
      s.action +
      ". Reaction: " +
      s.reaction +
      ". " +
      (motion
        ? "Follow through naturally. No morphs, cuts or additional people."
        : "Show only the starting pose."),
    "Camera: " +
      s.camera +
      ". Equipment: " +
      s.equipment +
      ". " +
      (b.style === "Realistic"
        ? "Physical motion only, fixed structure."
        : "Graphic effect: " + s.effect + ". Never move load-bearing parts."),
    "Use original characters only. No public figures, recognizable fictional characters or added logos.",
  ].join(" ");
}
export type Idea = {
  name: string;
  why: string;
  hook: string;
  theme: string;
  style: Brief["style"];
  voice: string;
  cta: string;
  sound: string;
  music: string;
  beats: Beat[];
};
export type Learning = {
  title: string;
  theme: string;
  goal: string;
  vote: number;
  success: number;
  failure: number;
  spend: number;
  views: number;
  responses: number;
  inquiries: number;
  used: number;
};
export function rank(item: Learning) {
  return (
    item.vote * 3 +
    item.success -
    item.failure * 2 +
    Math.min(3, (item.responses / Math.max(1, item.views)) * 20) +
    Math.min(5, item.inquiries * 2) -
    Math.min(2, item.spend / Math.max(1, item.success + item.inquiries)) -
    Math.min(3, item.used)
  );
}
export function suggest(
  p: Product,
  goal: string,
  world: number,
  variant: number,
  history: Learning[],
  recent: string[],
  adultOK = false,
) {
  const affinity = (theme: string) =>
    history
      .filter((e) => e.theme === theme && e.goal === goal)
      .reduce((n, e) => n + rank(e) * (e.title === p.title ? 1 : 0.25), 0);
  const index = goals.indexOf(goal),
    base = [1, 0, 10, 6, 9, 13, 8][index] ?? 0;
  const order =
    world >= 0
      ? [world]
      : worlds
          .map((_, i) => i)
          .sort((a, b) => {
            const weight = (i: number) =>
              (i === base ? 4 : 0) +
              affinity(worlds[i][0]) -
              (recent.some((t) => t.includes(worlds[i][0])) ? 3 : 0);
            return weight(b) - weight(a);
          });
  const w = worlds[order[variant % order.length]],
    sig = signature(p.title),
    actions = actionsFor(p);
  const empty =
    index >= 5 || w[0] === "Abstract" || w[0] === "Behind the scenes";
  const action = empty
    ? [
        sig.idea,
        "Track a moving reflection along the product edge.",
        "Build a silhouette from the vinyl colors and reveal the real attraction.",
      ][variant % 3]
    : actions[variant % actions.length];
  const style: Brief["style"] =
    w[0] === "Fantasy" || w[0] === "Surreal"
      ? "Fantasy"
      : w[0] === "Documentary" || w[0] === "Nostalgia"
        ? "Realistic"
        : "Enhanced";
  const cast = empty
    ? "Nobody"
    : w[0] === "Comedy"
      ? "Parents & children"
      : w[0] === "Sports"
        ? "School group"
        : "Children";
  const cta =
    index === 2
      ? "Which would you pick?"
      : index === 1
        ? "Tag your teammate"
        : "Check your date with Jumping Jax";
  const hook =
    variant % 3 === 0
      ? w[1]
      : variant % 3 === 1
        ? "Watch the " + p.title.slice(0, 38) + " closely."
        : "Wait for the last second.";
  const beat: Beat = {
    name: "The action",
    cast,
    role: empty ? "Spectator" : "Participant",
    mood: index === 1 ? "Silly" : index === 2 ? "Competitive" : "Excited",
    action,
    reaction: empty
      ? "Hold on the real product."
      : w[0] === "Comedy"
        ? "A parent gives an absurdly serious score from the sideline."
        : "A spectator answers with a matching gesture from outside the play area.",
    camera: "Pull back",
    effect: style === "Realistic" ? "None" : sig.effect,
    environment: w[2],
    equipment:
      style === "Realistic"
        ? "Show natural contact and gentle vinyl response."
        : sig.idea,
    text: "",
    seconds: 5,
  };
  const beats: Beat[] = [
    {
      ...beat,
      name: "The hook",
      seconds: 2,
      action: empty
        ? "Reveal a detail of the product."
        : "A bystander gestures toward the attraction from the side.",
      reaction: "Pause in anticipation.",
      camera: "Push in",
      text: hook,
    },
    beat,
    {
      ...beat,
      name: "The finish",
      seconds: 3,
      action: empty
        ? "Reveal the full product."
        : "Celebrate from clear ground beside the attraction.",
      reaction: empty ? "Hold on the real photo." : w[3],
      camera: "Locked",
      effect: "None",
      text: cta,
    },
  ];
  return {
    name: w[0] + " · " + goal,
    theme: w[0],
    hook,
    cta,
    voice: hook + " " + cta,
    style,
    why:
      (empty ? "Product-only reveal. " : "Built around " + p.title + ". ") +
      w[2] +
      (affinity(w[0]) > 0 ? " Favored by your results." : "") +
      (adultOK ? " Adult turns enabled." : ""),
    music: w[4],
    sound: w[5] === "Sparkle" ? "Bell" : w[5],
    beats,
  } satisfies Idea;
}
