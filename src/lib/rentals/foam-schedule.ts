export function foamMinutes(label?: string | null) {
  return label === "30 minutes" ? 30 : label === "1 hour" ? 60 : label === "2 hours" ? 120 : null;
}

export function validFoamStart(time: string) {
  return /^(?:(?:0[89]|1\d):(?:00|30)|20:00)(?::00)?$/.test(time);
}

export function foamCalendarDateTimes(day: string, time: string | null | undefined, label: string) {
  const minutes = foamMinutes(label);
  if (!time || !validFoamStart(time) || !minutes) return null;
  const [hours, mins] = time.split(":").map(Number);
  const end = hours * 60 + mins + minutes;
  return { start: day + "T" + time.slice(0,5) + ":00",
    end: day + "T" + String(Math.floor(end/60)).padStart(2,"0") + (end%60 ? ":30:00" : ":00:00") };
}

export function readFoamSlots(rows: unknown) {
  if (!Array.isArray(rows) || rows.length !== 25) throw Error("Incomplete foam calendar");
  return rows.map(({slot,remaining}, i) => {
    const time = String(8 + Math.floor(i/2)).padStart(2,"0") + (i%2 ? ":30" : ":00");
    if (slot !== time + ":00" || !Number.isInteger(remaining) || remaining < 0 || remaining > 2)
      throw Error("Invalid foam calendar");
    return { time, remaining: Number(remaining) };
  });
}
