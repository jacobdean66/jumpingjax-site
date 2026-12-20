import { codeRepairDraftSchema } from "./action-drafts";

export function navigationFault(question: string, previous = ""): boolean {
  const q = question.toLowerCase();
  if (/\b(?:how (?:do|can) i|show me how|no longer|fixed now|working now|do not fix)\b/.test(q)) return false;
  const tabs = /\b(?:tabs?|windows?|re[- ]?open\w*|re[- ]?enter\w*|switch\w*|focus|resum\w*)\b/.test(q);
  const print = /\bprint\w*\b/.test(q);
  const home = /\b(?:front desk|home(?: ?page)?|dashboard)\b|\/admin\b/.test(q);
  const redirect = /\b(?:redirect\w*|reset\w*|return\w*|jump\w*|back|sends?|tak\w*|goes|loads?|opens?)\b/.test(q);
  const blocked = /\b(?:cannot|can['’]?t|can not|not open|unable|won['’]?t|not working|fail\w*|broken)\b/.test(q);
  if (tabs && blocked && /\b(?:multiple|two|more than one|second|another|several)\b/.test(q)) return true;
  if (home && redirect && (tabs || print) && /\b(?:back|automatically|always|keeps?|continuously|every|why|instead|redirect\w*|again|print\w*|unexpectedly)\b/.test(q)) return true;
  return !!previous && navigationFault(previous) &&
    (/^(?:please )?(?:fix|repair|debug) (?:it|this|that)[.!]?$/i.test(q.trim()) ||
      (tabs && /\b(?:any|every|already|switching|clicking)\b/.test(q) && (home || redirect)));
}

type Lookup = (name: string, input: unknown) => Promise<unknown>;
export async function inspectNavigation(execute: Lookup) {
  async function read(path: string) {
    const result = await execute("repository_read", { path, startLine: 1, lineCount: 120 }) as { text?: string };
    return result.text ?? "";
  }
  const layout = await read("src/app/admin/layout.tsx");
  const manifest = await read("src/app/manifest.ts");
  const panel = await execute("repository_search", {
    prefix: "src/app/admin/facility/", query: "agreement/print", offset: 0,
  }) as { matches?: { snippets: {text: string}[] }[] };
  const noReferrer = panel.matches?.some(file => file.snippets.some(s => s.text.includes("noreferrer")));
  const findings: string[] = [];
  const paths = ["src/app/admin/layout.tsx", "src/app/manifest.ts"];
  // Follow local components actually mounted by the shared layout, including renamed launch handlers.
  for (const [, name, file] of Array.from(layout.matchAll(/import\s+\{?\s*(\w+)\s*\}?\s+from\s+["']\.\/([\w-]+)["']/g)).slice(0, 5)) {
    if (!layout.includes("<" + name)) continue;
    const path = "src/app/admin/" + file + ".tsx";
    paths.push(path);
    const code = await read(path);
    if (code.includes("visibilitychange") && code.includes("showModal") && code.includes("show(true)"))
      findings.push("A visibility change can cover the current screen with a dashboard dialog.");
    if (code.includes("!document.referrer") && /replace\(["']\/admin["']\)/.test(code))
      findings.push("A new tab without a referrer can be redirected to Front Desk." + (noReferrer ? " The agreement print link omits its referrer." : ""));
  }
  if (manifest.includes("navigate-existing")) findings.push("Launching the app can navigate an existing window.");
  const diagnosis = findings.length ? findings.join(" ") :
    layout && manifest.includes("focus-existing") && manifest.includes('start_url: "/admin"')
      ? "The deployed app starts at Front Desk and requests focus for an existing window. I could not confirm a reset in the shared layout. Save your work, close all app windows and reopen once to load the latest version."
      : "I could not confirm the cause from the available source.";
  const repair = codeRepairDraftSchema.parse({
    pagePath: "/admin",
    description: ("Investigate reported admin tab or print navigation failures. " + findings.join(" ") +
      " Check " + paths.join(", ") + ". Reproduce before editing. Start at Front Desk only on a fresh app launch. Preserve two open tabs and unsaved input on focus, resume and app icon clicks. Open the party agreement and receipt in a new tab without redirecting. Verify with a synthetic booking and a print dialog. Preserve authentication.").slice(0,800),
    expectedText: "Print agreement & receipt",
  });
  return { diagnosis, repair };
}
