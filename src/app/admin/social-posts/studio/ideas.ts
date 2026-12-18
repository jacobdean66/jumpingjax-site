import {
  type Product,
  type Idea,
  type Learning,
  worlds,
  actionsFor,
  suggest,
  goals,
  people,
  sounds,
  music,
  roles,
  effects,
  cameras,
} from "@/lib/social-posts/creative";
export function interpret(message: string, products: Product[], p: Product) {
  const m = message.toLowerCase();
  const found =
    products.find((x) => m.includes(x.title.toLowerCase())) ??
    products.find(
      (x) => /hoop|basketball|dunk/.test(m) && /basketball/i.test(x.title),
    ) ??
    products.find(
      (x) =>
        /sport|game/.test(m) &&
        x.category === "inflatable-games" &&
        /sports/i.test(x.title),
    ) ??
    products.find(
      (x) => /slide|splash/.test(m) && x.category === "water-slides",
    ) ??
    products.find((x) => /bounc/.test(m) && x.category === "bounce-houses") ??
    p;
  const world = worlds.findIndex((w) => m.includes(w[0].toLowerCase()));
  return {
    found,
    world:
      world >= 0
        ? world
        : /funny|humor|dad/.test(m)
          ? 0
          : /memory|childhood/.test(m)
            ? 3
            : /interview/.test(m)
              ? 0
              : -1,
    goal: /no people|empty/.test(m)
      ? goals[5]
      : /funny|humor|dad/.test(m)
        ? goals[1]
        : /dream|magic/.test(m)
          ? goals[3]
          : /vote|comment/.test(m)
            ? goals[2]
            : goals[0],
  };
}
export function options(
  p: Product,
  goal: string,
  w: number,
  n: number,
  h: Learning[],
  recent: string[],
  adult: boolean,
  brief: string,
  features: string,
) {
  const key = brief.toLowerCase();
  return [0, 1, 2, 3, 4].map((i) => {
    const v = n * 5 + i;
    const idea: Idea = suggest(p, goal, w, v, h, recent, adult);
    const main = idea.beats[1];
    if (n > 0 || i > 2) {
      const hooks = [
        "Guess the last move.",
        "Who saw that coming?",
        "A Saturday in five seconds.",
        "Look along the sidelines.",
        "Can you spot the surprise?",
        "Let’s rewind the weekend.",
        "What would you do next?",
        "A little Greenwood magic.",
        "Look twice.",
        "Listen for the cheer.",
        "Somebody call the replay booth.",
        "What color is joy?",
        "Picture your crew here.",
        "What happens on the next beat?",
        "Keep an eye on the corner.",
      ];
      idea.hook = hooks[v % hooks.length];
      idea.beats[0].text = idea.hook;
      idea.voice = idea.hook + " " + idea.cta;
    }
    if (/no people|nobody/.test(key))
      idea.beats.forEach((b) => (b.cast = "Nobody"));
    if (/adult|dad|mom|parent/.test(key) && main.cast !== "Nobody") {
      idea.beats.forEach((b) => {
        b.cast = "Parents & children";
        b.role = "Reacting parent";
      });
    }
    const special = /interview/.test(key)
      ? [
          "What’s your greatest strength?",
          "An illustrated microphone tilts toward the product. Hold for the reply.",
          "I work well under pressure.",
        ]
      : /floor|boring/.test(key)
        ? [
            "The floor is boring.",
            "Illustrated blueprint lines assemble around the real unit.",
            "Reveal the real backyard party.",
          ]
        : /remember|childhood/.test(key)
          ? [
              "Remember when?",
              "Match an old invitation to a new one in a parent's hand.",
              "Some traditions are worth passing down.",
            ]
          : /dad|father/.test(key) && goal === "Laughs"
            ? [
                "Dad said he was just watching.",
                "Dad watches from the sideline with folded arms while a child takes a turn.",
                "Dad celebrates like he won the championship.",
              ]
            : null;
    if (special && i === 0 && !n) {
      idea.hook = special[0];
      idea.beats[0].text = special[0];
      main.action = special[1];
      main.reaction = special[2];
      idea.voice = special[0] + " " + special[2];
      idea.name = special[0];
    }
    if (brief) {
      main.environment = (main.environment + " " + brief).slice(0, 160);
    }
    if (
      /hidden|obscured|not visible|blocked/.test(features.toLowerCase()) &&
      main.cast !== "Nobody"
    ) {
      main.action = actionsFor(p).slice(-6)[i];
      idea.why =
        "The angle hides part of the attraction, so use a sideline moment.";
    }
    return idea;
  });
}
export function refine(
  idea: Idea,
  p: Product,
  kind: string,
  index: number,
): Idea {
  const main = idea.beats[index],
    pool = actionsFor(p),
    next = (list: readonly string[], v: string) =>
      list[(list.indexOf(v) + 1) % list.length];
  const result = structuredClone(idea),
    s = result.beats[index];
  if (kind === "People only") s.cast = next(people, main.cast);
  if (kind === "Action only") s.action = next(pool, main.action);
  if (kind === "Setting only")
    s.environment = next(
      [
        "A neighborhood lawn at golden hour",
        "A school field with distant cheering spectators",
        "A party under a canopy of paper lanterns",
        "A sunny fairground",
      ],
      main.environment,
    );
  if (kind === "Funnier") {
    s.mood = "Overly serious";
    s.reaction =
      "A sideline judge awards ten points for enthusiasm and zero for keeping a straight face.";
    result.sound = "Boing";
  }
  if (kind === "More emotional") {
    s.mood = "Surprised";
    s.reaction = "Hold the moment a parent joins the family picture.";
    result.music = "ambient";
    result.voice = "Sometimes the best part is being in the picture.";
  }
  if (kind === "More realistic") {
    result.style = "Realistic";
    s.effect = "None";
    s.equipment =
      "Keep the actual product fixed. Only realistic contact and shadows.";
    s.environment = "Natural daylight in the actual setting.";
  }
  if (kind === "More outrageous") {
    result.style = "Fantasy";
    s.effect = "Orbiting stars";
    s.environment = "A surreal illustrated planet made of miniature party hats";
    s.equipment =
      "A trail of comets traces the edge of the original attraction.";
  }
  return result;
}
export function fromAI(raw: Record<string, string>, fallback: Idea): Idea {
  const pick = (k: string, values: readonly string[], v: string) =>
    values.includes(raw[k]) ? raw[k] : v;
  const theme = pick(
    "theme",
    worlds.map((w) => w[0]),
    fallback.theme,
  );
  const beats = fallback.beats.map((b, i) => ({
    ...b,
    cast: pick("cast", people, b.cast),
    role: pick("role", roles, b.role),
    action: i === 1 ? raw.action.slice(0, 350) : b.action,
    reaction: raw.reaction.slice(0, 220),
    environment: raw.setting.slice(0, 160),
    equipment: raw.equipment.slice(0, 220),
    camera: i === 1 ? pick("camera", cameras, b.camera) : b.camera,
    effect: i === 2 ? "None" : pick("effect", effects, b.effect),
    text:
      i === 0 ? raw.hook.slice(0, 100) : i === 2 ? raw.cta.slice(0, 100) : "",
  }));
  return {
    ...fallback,
    theme,
    name: raw.name,
    why: raw.why,
    voice: raw.voice,
    hook: beats[0].text,
    cta: beats[2].text,
    music: pick("music", music, fallback.music),
    sound: pick("sound", sounds, fallback.sound),
    beats,
  };
}
