export const cartoonTag = "Cartoon animation.";
export const locationTag = "Rental setting:";

export function styleNotes(notes: string, cartoon: boolean) {
  return [cartoon ? cartoonTag : "", notes.trim()].filter(Boolean).join(" ");
}

export function readStyle(value: string) {
  const cartoon = value === cartoonTag || value.startsWith(cartoonTag + " ");
  return {
    cartoon,
    notes: cartoon ? value.slice(cartoonTag.length).trim() : value,
  };
}

// Month is supplied by the server in Greenwood time. These are editorial prompts,
// rotated by sports season, without team marks, licensed characters or event claims.
export function sceneIdeas(room: boolean, month: number) {
  const sport =
    month === 12 || month <= 2
      ? [
          "Game day",
          "Kids in red and blue shirts do a touchdown dance, then freeze with arms raised.",
          "a school tailgate lawn with yard lines and a distant scoreboard",
        ]
      : month <= 4
        ? [
            "Hoops",
            "Kids in orange shirts mime a jump shot, land and celebrate together.",
            "a grassy park beside an outdoor basketball court",
          ]
        : month <= 8
          ? [
              "Goal!",
              "Kids in striped shirts cheer a goal and do a short victory shuffle.",
              "a level lawn beside a summer soccer tournament",
            ]
          : [
              "Kickoff",
              "Two kids clap a beat while the others do a team cheer in matching shirts.",
              "the grassy fan area outside a football stadium at sunset",
            ];
  return [
    sport,
    [
      "Movie magic",
      "Kids in purple and gold strike superhero poses, then jump and land together.",
      "a backyard movie night with string lights and a distant blank screen",
    ],
    [
      "Freeze dance",
      "Everyone dances for two beats, freezes in a funny pose, then laughs.",
      "a sunny neighborhood block party on a wide grassy lawn",
    ],
    [
      "Space crew",
      "Kids in silver shirts count down on their fingers and launch into one small hop.",
      "a science fair lawn with a distant cardboard rocket and planet decorations",
    ],
    [
      "Party wave",
      "The birthday child starts a wave. Each friend raises both arms in turn, ending in a group cheer.",
      "a shaded backyard birthday picnic with rainbow flags beyond the play zone",
    ],
  ].map(([label, action, place]) => ({
    label,
    prompt: room
      ? "Five kids in socks. " + action
      : locationTag +
        " " +
        place +
        ". Keep the exact inflatable on level grass. Beside it, clear of entrances and landings, " +
        action[0].toLowerCase() +
        action.slice(1),
  }));
}

export const gameDayProvider = "game-day-v1";
export const gameDayGroup = "/marketing/game-day-group.webp";
export function isGameDay(notes: string) {
  return notes.trim() === sceneIdeas(true, 12)[0].prompt;
}

type Beat = [
  label: string,
  hook: string,
  opening: string,
  action: string,
  payoff: string,
];

function productBeats(category: string, title: string): Beat[] {
  if (category === "facility")
    return [
      [
        "Echo dance",
        "Can the birthday crew copy that move?",
        "Three kids in socks stand apart. The middle dancer taps a heel twice.",
        "The others copy the heel taps and add a shoulder shimmy.",
        "The leader copies their shimmy and all freeze together.",
      ],
      [
        "Pass the cheer",
        "How fast can a cheer cross the room?",
        "Four kids in socks in a row. The first raises both arms.",
        "The wave travels down the line then reverses direction.",
        "All lift their arms together and cheer.",
      ],
    ];
  if (category === "obstacle-courses")
    return [
      [
        "Find the gap",
        "Which way through?",
        "One child turns sideways at a gap between the pictured soft obstacles.",
        "Take two deliberate steps through the gap, keeping both feet on the course floor between steps.",
        "Straighten up on the far side and wave back.",
      ],
      [
        "Cheer squad",
        "Listen for the loudest teammate.",
        "One player enters the first visible passage. A friend claps from outside the course.",
        "The player steps past the first obstacle as the friend claps faster.",
        "The player stops on clear footing and mirrors the claps.",
      ],
    ];
  if (category === "slides" || category === "water-slides") {
    const wet = category === "water-slides";
    const motion =
      "Slide seated feet first along the existing chute, slowing naturally in the clear landing area.";
    return [
      [
        wet ? "Splash watch" : "The glide",
        wet
          ? "How big will the splash be?"
          : "The best part is the last three feet.",
        "A single rider is already sliding seated feet first on the lower chute. Keep the entire runout clear.",
        motion,
        wet
          ? "A small splash fans out from the rider's feet and settles into ripples."
          : "Once stopped, the rider gives a thumbs-up.",
      ],
      [
        "Sideline replay",
        "Watch the friend on the sidelines.",
        "A friend stands well outside the runout with arms raised. One seated rider starts on the lower chute.",
        motion,
        "After the rider stops, the friend mimics the descent with a sweeping hand gesture and cheers.",
      ],
    ];
  }
  if (category === "bounce-houses" || category === "combos")
    return [
      [
        "Beat the clap",
        "Can you bounce on the beat?",
        "One child bends knees on the jumping floor behind the mesh. A friend outside starts clapping.",
        "Two low upright bounces in time with the claps. The floor dips beneath each landing.",
        "Land balanced, stop and clap back.",
      ],
      [
        "Statue round",
        "Who can land like a statue?",
        "One child inside the jumping area behind the mesh makes a low bounce.",
        "Land on both feet with bent knees, straighten and freeze with hands on hips.",
        "A friend beside the unit copies the pose and both laugh.",
      ],
    ];
  const shot: Beat = /basketball|4-in-1/i.test(title)
    ? [
        "Final shot",
        "One shot. Who gets bragging rights?",
        "A child holds a basketball at chest height facing the visible hoop.",
        "Bend knees, straighten and release the ball in a single arc toward the rim.",
        "The ball drops into the return area. A friend claps from the side.",
      ]
    : /football/i.test(title)
      ? [
          "Spiral",
          "Who’s got the steadiest aim?",
          "A child faces the football target with one ball beside the throwing shoulder.",
          "Step forward and throw once at the visible opening. Follow the ball with the eyes.",
          "Relax the throwing arm as a friend cheers from behind the player.",
        ]
      : /baseball/i.test(title)
        ? [
            "Floating pitch",
            "Could you hit a floating ball?",
            "One player in a clear batting space faces the ball hovering above the air jet.",
            "Make one controlled swing toward the backstop. Everyone else stays clear.",
            "Lower the bat and turn toward the supervising adult.",
          ]
        : /whac/i.test(title)
          ? [
              "Peekaboo",
              "Which spot will pop up next?",
              "One player peeks through a visible opening, hands empty.",
              "Duck down as a second player peeks through another opening. No striking.",
              "Both pop up and wave together.",
            ]
          : /hippo/i.test(title)
            ? [
                "Ball grab",
                "Who gets the last ball?",
                "A single player reaches toward a ball in the center while staying in the pictured lane.",
                "Grasp one ball, then step back along the same lane.",
                "Hold the ball up for the cheering spectators.",
              ]
            : [
                "First turn",
                "Who’s up first?",
                "Two kids beside the game play rock paper scissors.",
                "Both reveal their hand signs together.",
                "One steps up to the pictured game as the other cheers from the side.",
              ];
  return [
    shot,
    [
      "Victory ritual",
      "What’s your family’s victory dance?",
      shot[2],
      shot[3],
      "After the play stops, a friend beside the game does a two-step victory dance. The player laughs.",
    ],
  ];
}

// Hooks belong in the caption or edit. Only visual direction enters the image model.
export function directorIdeas(
  category: string,
  title: string,
  month: number,
  seconds: number,
) {
  const room = category === "facility";
  const length = seconds === 6 ? 6 : 10;
  const [first, last] = length === 6 ? [1, 4] : [2, 7];
  const season: Beat =
    month === 12 || month <= 2
      ? [
          "Snow globe",
          "Can the whole crew freeze at once?",
          "Three kids in blue and silver shirts dance in place.",
          "Each freezes in turn as if caught in a snow globe.",
          "The smallest dancer breaks the spell with a shoulder wiggle.",
        ]
      : month <= 5
        ? [
            "Spring relay",
            "Pass the first sign of spring.",
            "Three kids curl their arms like flower buds.",
            "Each stretches upward in turn like a flower opening.",
            "All sway gently together and wave.",
          ]
        : month <= 8
          ? [
              "Surf school",
              "Who can ride an imaginary wave?",
              "Three kids bend their knees and spread their arms.",
              "Shift weight from one foot to the other in matching surfer poses.",
              "Everyone stands tall and gives a thumbs-up.",
            ]
          : [
              "Marching band",
              "Can you keep the halftime beat?",
              "Three kids clap a beat.",
              "March in place, alternating knees and swinging elbows.",
              "Stop together with hands raised overhead.",
            ];
  const sport =
    month === 12 || month <= 2
      ? ["Touchdown", "They do a touchdown dance and freeze with arms raised."]
      : month <= 4
        ? ["Hoops", "They mimic a jump shot and land together on bent knees."]
        : month <= 8
          ? [
              "Goal",
              "They celebrate an imaginary goal with a short victory shuffle.",
            ]
          : ["Kickoff", "Each takes a turn leading a short team cheer."];
  const ideas: [string, Beat[]][] = [
    [room ? "Indoor play" : "Product play", productBeats(category, title)],
    [
      "Family challenges",
      [
        [
          "Mirror match",
          "Which kid is leading?",
          "Two kids face each other, palms up, a step apart.",
          "One taps a knee and raises an elbow. The other mirrors both moves.",
          "They switch leaders and strike matching poses.",
        ],
        [
          "Clap code",
          "Can you copy this rhythm?",
          "Three kids stand apart. The first claps twice.",
          "The others answer with two claps and a knee tap.",
          "All repeat the rhythm together and cheer.",
        ],
      ],
    ],
    [
      "Story worlds",
      [
        [
          "Robot reboot",
          "Who hit the dance button?",
          "Two kids in cobalt and orange shirts stand stiffly like toy robots.",
          "They dance with precise elbow hinges and tiny heel pivots.",
          "One powers down, then wakes up as the other claps.",
        ],
        [
          "Moon landing",
          "What does a moon landing look like at a party?",
          "Two kids in silver shirts bend their knees together.",
          "Both do a small hop and land softly on two feet.",
          "Stand tall and slowly salute like explorers.",
        ],
      ],
    ],
    [
      "Seasonal",
      [
        season,
        [
          sport[0] + " remix",
          "What’s your team’s signature move?",
          "Three kids line up and clap twice.",
          sport[1],
          "Hold the final pose for a beat, then cheer.",
        ],
      ],
    ],
  ];
  return ideas.flatMap(([group, beats]) =>
    beats.map(([label, hook, opening, action, payoff]) => {
      const location = room
        ? "Socks on, spaced apart on the open mat."
        : locationTag +
          " A level grassy party lawn. Preserve the exact inflatable. Keep exits clear." +
          (group === "Product play"
            ? ""
            : " Perform beside the unit outside all play lanes.");
      const prompt =
        location +
        " 0–" +
        first +
        "s. " +
        opening +
        " " +
        first +
        "–" +
        last +
        "s. " +
        action +
        " " +
        last +
        "–" +
        length +
        "s. " +
        payoff +
        " No added text or logos.";
      return { group, label, hook, prompt };
    }),
  );
}
