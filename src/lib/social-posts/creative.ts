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
  // Append themes to preserve the saved numeric indices in existing projects.
  ["Friday night fan zone", "Who won halftime?", "A school pep band turns a sideline cheer into a drum solo.", "End on the tiniest conductor.", "dance", "Clap"],
  ["The principal’s whistle", "School’s out. Who called practice?", "The principal whistles and the teachers start a goofy dance.", "A student gives the final cue.", "pop", "Clap"],
  ["Popcorn playbook", "What’s the secret play?", "A coach diagrams the next play with popcorn on a picnic table.", "A fan eats the winning play.", "country", "Whistle"],
  ["Grandma’s replay booth", "Let’s go to the replay.", "Grandma mimes a replay in slow motion beside the bleachers.", "She rules it a victory.", "pop", "Clap"],
  ["Church picnic postcards", "Wish you were here?", "A postcard frame travels from the fellowship tent to the games.", "Pull back for the group wave.", "country", "Whistle"],
  ["The cornhole moonshot", "Where did the beanbag go?", "Follow a cornhole toss like a tiny lunar landing.", "The bag lands beside the hole.", "cinematic", "Whoosh"],
  ["Choir of cheers", "Can you sing a cheer?", "A picnic choir turns a single clap into a harmony of cheers.", "One deep bass note gets the last laugh.", "ambient", "Bell"],
  ["Lemonade lens", "What fits in a glass?", "The whole party appears upside down in a glass of lemonade.", "Tilt up to the real scene.", "lofi", "None"],
  ["Greenwood rain plan", "Where did the picnic go?", "A rainy window reflects a sunny party inside the playroom.", "Focus on dancing socks indoors.", "lofi", "None"],
  ["The birthday mayor", "Who runs this town?", "A child with a paper sash opens the party with a royal wave.", "The grown-ups bow in unison.", "cinematic", "Whoosh"],
  ["The cake cam", "What does the cake see?", "Shoot from cake level as the birthday crowd leans into view.", "The birthday child grins at the lens.", "pop", "Clap"],
  ["Missing party hat", "Has anyone seen my hat?", "Dad hunts for a paper crown already perched on his head.", "A child points up and Dad goes cross-eyed.", "country", "Whistle"],
  ["The candle wish", "Make a wish in three…", "A candle’s glow becomes a warm halo around the party scene.", "A delighted smile fills the frame.", "ambient", "Bell"],
  ["Grand entrance", "Who gets the royal welcome?", "Two relatives mime opening velvet ropes for the birthday child.", "The child waves to an imaginary crowd.", "cinematic", "Whoosh"],
  ["Gift wrap world", "What’s under all that paper?", "Wrapping paper peels away from the frame to reveal the rental.", "A curled ribbon bounces out of view.", "pop", "Clap"],
  ["The birthday newsroom", "We interrupt this party…", "A tiny news anchor reports live from the cake table.", "A sibling sneaks into the broadcast.", "pop", "Clap"],
  ["Sock hop showdown", "Whose socks have rhythm?", "Two families trade tiny heel taps on the clear indoor mat.", "A grandparent steals the final beat.", "dance", "Clap"],
  ["The party elevator", "Which floor is fun on?", "Pretend elevator doors open onto a bright indoor celebration.", "A paper arrow points toward the party.", "lofi", "None"],
  ["The freeze committee", "Who moved first?", "Everyone on the sidelines freezes except one waving hand.", "A second hand waves back.", "dance", "Clap"],
  ["The invisible band", "Can you hear it yet?", "Spectators play air guitar, air drums and a tiny air triangle.", "Give the triangle its own solo.", "dance", "Clap"],
  ["Splash forecast", "Is that a splash on the radar?", "A pretend forecaster opens a tiny umbrella far from the slide.", "One drop hits the umbrella.", "pop", "Clap"],
  ["Watercolor weekend", "What color is a splash?", "A blue paint stroke across paper opens onto a real water slide.", "The paintbrush finishes a blue border.", "ambient", "Bell"],
  ["The pool noodle mic", "Who’s our next guest?", "A sideline reporter interviews a towel with a foam microphone.", "The towel takes a bow.", "pop", "Clap"],
  ["The beach ball eclipse", "Where did the sun go?", "A beach ball passes close to the camera and wipes to a wide shot.", "Sunlight returns on the attraction.", "country", "Whistle"],
  ["The towel Olympics", "Who folded it best?", "Two parents race to fold towels into funny animals at a table.", "Reveal a lopsided towel duck.", "dance", "Clap"],
  ["Snow cone summit", "Is that a mountain?", "A close-up snow cone looks like a peak beside a towering slide.", "Pull back to reveal the paper cup.", "cinematic", "Whoosh"],
  ["Summer in a raindrop", "How small can summer get?", "Catch the colorful rental reflected in a single water droplet.", "Shift focus to the full attraction.", "ambient", "Bell"],
  ["The splash jury", "What’s the verdict?", "Three sideline judges lift matching hand-painted wave symbols.", "One judge holds theirs upside down.", "pop", "Clap"],
  ["Foam safari", "What’s hiding in the bubbles?", "A toy explorer peers at drifting foam from a dry picnic table.", "A bubble settles on the explorer’s hat.", "country", "Whistle"],
  ["Bubble ballet", "Who taught bubbles to dance?", "Drifting bubbles mirror the rhythm of a gentle hand dance.", "One final bubble pops on cue.", "ambient", "Bell"],
  ["The giant’s picnic", "Did the backyard shrink?", "Forced perspective makes picnic cutlery look taller than the party.", "Reveal the ordinary spoon close to the lens.", "cinematic", "Whoosh"],
  ["Treasure map trail", "Where does the dotted line end?", "A dotted path crosses a folded map to the real attraction.", "A compass needle points toward the rental.", "country", "Whistle"],
  ["Cardboard spaceport", "Greenwood, ready for liftoff?", "Frame the attraction through a homemade rocket window.", "A paper moon drifts past the glass.", "cinematic", "Whoosh"],
  ["The backyard kingdom", "Who rules Saturday?", "A cardboard castle gate frames the real backyard party.", "The cardboard king lowers a tiny drawbridge.", "cinematic", "Whoosh"],
  ["Undersea window", "What’s beyond the porthole?", "Paper fish swim around the edges of a clear view of the rental.", "A curious fish peeks back into frame.", "ambient", "Bell"],
  ["The dinosaur footprint", "Who left this track?", "A chalk footprint leads from a toy dinosaur to the party.", "Reveal the dinosaur holding the chalk.", "country", "Whistle"],
  ["The magic sketchbook", "Can a sketch come to life?", "A pencil outline on a page lines up with the real inflatable.", "Lower the page to reveal the full colors.", "lofi", "None"],
  ["Paper plane express", "Where’s this flight headed?", "A paper plane travels across a tabletop map of the event.", "The plane stops at a tiny party flag.", "pop", "Clap"],
  ["The tiny train tour", "All aboard for Saturday!", "A model train passes miniature signs for each party activity.", "Match a tiny arch to the real attraction.", "country", "Whistle"],
  ["The backyard volcano", "What’s about to erupt?", "A paper volcano on a table erupts in animated color ribbons.", "Match the ribbons to the real vinyl colors.", "cinematic", "Whoosh"],
  ["Dad’s dance tutorial", "Can Dad keep up?", "A child teaches Dad a two-step beside the play area.", "Dad confidently steps the wrong way.", "dance", "Clap"],
  ["The handshake lab", "What’s the secret greeting?", "Two cousins invent a complicated handshake on level ground.", "They settle for a simple fist bump.", "pop", "Clap"],
  ["The family pit crew", "Ready, set, picnic!", "Parents unfold spectator chairs like a synchronized racing crew.", "They sit down in perfect unison.", "dance", "Clap"],
  ["The overly serious fan", "Who brought the binoculars?", "A parent watches a nearby party through backward binoculars.", "Turn them around for the big reveal.", "country", "Whistle"],
  ["The laugh relay", "How far can a laugh travel?", "One giggle passes from face to face along the spectator row.", "The last guest tries to keep a straight face.", "pop", "Clap"],
  ["The applause meter", "How loud is a smile?", "A handmade cardboard dial swings as the crowd claps.", "The needle spins when Grandma cheers.", "dance", "Clap"],
  ["The reluctant dancer", "Just watching, right?", "A grown-up with folded arms slowly joins the sideline dance.", "Finish on a tiny shoulder shimmy.", "dance", "Clap"],
  ["The tiny director", "Who called action?", "A child directs the grown-ups with a cardboard clapperboard.", "Everyone strikes the same silly pose.", "cinematic", "Whoosh"],
  ["The party paparazzi", "Who’s behind the camera?", "A family poses for a row of toy cameras on the picnic table.", "Reveal a teddy bear taking the photo.", "lofi", "None"],
  ["Weekend wildlife cam", "What did the camera catch?", "A fixed garden camera catches a parent rehearsing a victory pose.", "The parent notices the lens and waves.", "country", "Whistle"],
  ["Field day finals", "Who gets the loudest cheer?", "Two teachers compete for the most dramatic victory pose.", "The students copy both poses.", "pop", "Clap"],
  ["The relay of colors", "Which color wins?", "A team pennant passes between spectators in matching colors.", "Finish on the matching inflatable panel.", "dance", "Clap"],
  ["The mascot audition", "Can you do the mascot walk?", "Volunteers audition with silly walks on a clear patch of grass.", "A tiny duck walk wins a round of applause.", "country", "Whistle"],
  ["School bell remix", "Did that bell just drop a beat?", "A school bell turns into the rhythm of a field day clap line.", "A teacher taps out the last beat.", "dance", "Clap"],
  ["The summer yearbook", "Remember picture day?", "A yearbook portrait frame comes alive at a school celebration.", "Freeze on a wonderfully awkward group pose.", "lofi", "None"],
  ["The coach’s clipboard", "What’s the game plan?", "A coach flips a clipboard to reveal a crayon party drawing.", "Match the drawing to the actual setup.", "pop", "Clap"],
  ["The giant scoreboard", "What are we counting here?", "A homemade scoreboard counts cheers with colored paper circles.", "A volunteer runs out of circles.", "pop", "Clap"],
  ["The slow walk anthem", "Who’s walking out today?", "A family arrives like a team entering a championship game.", "A toddler leads the final few steps with a parent.", "cinematic", "Whoosh"],
  ["The traveling high five", "Where will this high five land?", "A high five travels down a line of volunteers beside the tents.", "Two hands miss and both people laugh.", "pop", "Clap"],
  ["Saturday on vinyl", "Can you hear that color?", "A spinning record label matches the colors of the rental.", "The record stops on a perfect color match.", "lofi", "None"],
  ["Retro arcade", "Press play on the weekend.", "Pixel shapes trace a game path around the real attraction.", "A tiny pixel flag marks the finish.", "dance", "Clap"],
  ["The toy catalog", "What if the page moved?", "A glossy toy catalog spread opens into a full-size party.", "A finger turns the corner of the page.", "pop", "Clap"],
  ["Clay parade", "Who made the tiny parade?", "Little clay figures march along a table in front of the rental.", "The clay drummer takes a bow.", "country", "Whistle"],
  ["Chalk town", "Where does the sidewalk lead?", "A chalk street ends at a colorful real-world party scene.", "A chalk sun smiles in the corner.", "lofi", "None"],
  ["The comic panel", "What happens in the next panel?", "Comic borders slide aside to reveal a candid party reaction.", "Freeze on a hand-drawn burst of color.", "pop", "Clap"],
  ["Shadow puppet matinee", "Who’s behind the curtain?", "A hand shadow becomes a rabbit pointing toward the attraction.", "The hand opens into a wave.", "ambient", "Bell"],
  ["The paper snow globe", "What’s inside the globe?", "A paper snow globe frames a cozy indoor party behind glass.", "Animated snow settles outside the room.", "ambient", "Bell"],
  ["The color orchestra", "Can colors make music?", "Each real vinyl color gets its own instrument and beat.", "Bring the colors together on one chord.", "dance", "Clap"],
  ["The mirror maze", "Which view is real?", "Reflections in a row of shiny spoons reveal the same party.", "Move past the spoons to the real view.", "lofi", "None"],
  ["The weekend countdown", "What happens at zero?", "Five fingers fold down to reveal the attraction behind them.", "Finish with a quick open-handed cheer.", "pop", "Clap"],
  ["The postcard from home", "Wish you were in Greenwood?", "A handwritten postcard border frames a local family gathering.", "A tiny illustrated stamp lands in the corner.", "country", "Whistle"],
  ["A year in one pose", "How much changes in a year?", "Two generations recreate the same birthday pose side by side.", "Hold on the matching smiles.", "lofi", "None"],
  ["The family recipe", "What goes into a good Saturday?", "Recipe cards show a pinch of music and a scoop of laughter.", "Reveal the family gathered around the table.", "country", "Whistle"],
  ["The last sunset", "What do you remember at dusk?", "Golden light catches a family watching the end of the party.", "A child rests their head on a parent’s shoulder.", "ambient", "Bell"],
  ["The invitation returns", "Who kept the invitation?", "A faded invitation lines up with a present-day celebration.", "A new invitation slips beside the old one.", "lofi", "None"],
  ["The event blueprint", "Can you picture it here?", "A paper site plan aligns with the full event from the same angle.", "Lift the plan to reveal every station.", "cinematic", "Whoosh"],
  ["From gate to games", "Where should we go first?", "Follow a family past concessions and cornhole to the attraction.", "The family points in three different directions.", "pop", "Clap"],
  ["The volunteer wave", "Who made today happen?", "A wave travels from the welcome desk to the event volunteers.", "Everyone points back to the first volunteer.", "country", "Whistle"],
  ["One town, three parties", "Where’s the next celebration?", "Match a color across a school field, church lawn and backyard.", "Finish with three matching views side by side.", "cinematic", "Whoosh"],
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
