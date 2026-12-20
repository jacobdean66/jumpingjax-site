// Display section names only. Individual record IDs and searches stay out of tab labels.
export function stationLabel(path: string) {
  const [, root, area, tool] = path.split("/");
  if (root !== "admin") return "Website";
  if (!area) return "Front Desk";
  if (area === "facility") return "Parties";
  if (area === "check-in") return "Check-in";
  if (area === "receptionist") return "Receptionist";
  const name = area === "front-desk" ? tool : area;
  return name?.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()) || "Front Desk";
}

// Keep the in-app Back trail separate from the browser's joint frame history.
export function recordVisit(stack: string[], url: Pick<Location, "pathname" | "search" | "hash">) {
  if (!/^\/admin(?:\/|$)/.test(url.pathname)) return;
  const path = url.pathname + url.search + url.hash;
  if (stack.at(-1) !== path) stack.push(path);
  if (stack.length > 100) stack.shift();
}
