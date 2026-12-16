export const cartoonTag = "Cartoon animation.";
export const locationTag = "Rental setting:";

export function styleNotes(notes: string, cartoon: boolean) {
  return [cartoon ? cartoonTag : "", notes.trim()].filter(Boolean).join(" ");
}

export function readStyle(value: string) {
  const cartoon = value === cartoonTag || value.startsWith(cartoonTag + " ");
  return { cartoon, notes: cartoon ? value.slice(cartoonTag.length).trim() : value };
}

// Month is supplied by the server in Greenwood time. These are editorial prompts,
// rotated by sports season, without team marks, licensed characters or event claims.
export function sceneIdeas(room: boolean, month: number) {
  const sport = month === 12 || month <= 2 ? [
    "Game day", "Kids in red and blue shirts do a touchdown dance, then freeze with arms raised.",
    "a school tailgate lawn with yard lines and a distant scoreboard",
  ] : month <= 4 ? [
    "Hoops", "Kids in orange shirts mime a jump shot, land and celebrate together.",
    "a grassy park beside an outdoor basketball court",
  ] : month <= 8 ? [
    "Goal!", "Kids in striped shirts cheer a goal and do a short victory shuffle.",
    "a level lawn beside a summer soccer tournament",
  ] : [
    "Kickoff", "Two kids clap a beat while the others do a team cheer in matching shirts.",
    "the grassy fan area outside a football stadium at sunset",
  ];
  return [
    sport,
    ["Movie magic", "Kids in purple and gold strike superhero poses, then jump and land together.", "a backyard movie night with string lights and a distant blank screen"],
    ["Freeze dance", "Everyone dances for two beats, freezes in a funny pose, then laughs.", "a sunny neighborhood block party on a wide grassy lawn"],
    ["Space crew", "Kids in silver shirts count down on their fingers and launch into one small hop.", "a science fair lawn with a distant cardboard rocket and planet decorations"],
    ["Party wave", "The birthday child starts a wave. Each friend raises both arms in turn, ending in a group cheer.", "a shaded backyard birthday picnic with rainbow flags beyond the play zone"],
  ].map(([label, action, place]) => ({
    label,
    prompt: room ? "Five kids in socks. " + action :
      locationTag + " " + place + ". Keep the exact inflatable on level grass. Beside it, clear of entrances and landings, " +
      action[0].toLowerCase() + action.slice(1),
  }));
}

export const gameDayProvider = "game-day-v1";
export const gameDayGroup = "/marketing/game-day-group.webp";
export function isGameDay(notes: string) {
  return notes.trim() === sceneIdeas(true,12)[0].prompt;
}
