import {
  allowed,
  restricted,
  type Control,
  type Step,
  type View,
} from "@/lib/receptionist/desk/assist";

const sensitive =
  /(?:\d[ ().-]?){7,}|[\w.+-]+@[\w.-]+\.[a-z]+|(?:bearer |sk-|ghp_)[\w-]+/gi;
const clean = (s: string) =>
  s.replace(/\s+/g, " ").trim().replace(sensitive, "[private]").slice(0, 125);
const inside = (r: DOMRect, w: Window) =>
  r.bottom > 0 &&
  r.top < w.innerHeight &&
  r.left < w.innerWidth &&
  r.right > 0 &&
  r.height > 0 &&
  r.width > 0;
type Binding = { control: Control; node: HTMLElement; fingerprint: string };
function inspect(doc: Document) {
  const w = doc.defaultView!;
  if (
    !w ||
    w.location.origin !== location.origin ||
    /^\/(?:api|admin\/(?:receptionist|agents|security|account|staff|login))(?:\/|$)/.test(
      w.location.pathname,
    )
  )
    throw Error("Choose another Jumping Jax page.");
  const found: Binding[] = [];
  const visible = (node: HTMLElement) =>
    inside(node.getBoundingClientRect(), w) &&
    w.getComputedStyle(node).visibility === "visible" &&
    !node.closest("[hidden],[inert],[aria-hidden=true]");
  if (
    [
      ...doc.querySelectorAll<HTMLElement>(
        "input[type=password],input[autocomplete^=cc-],input[autocomplete=one-time-code]",
      ),
    ].some(visible)
  )
    throw Error(
      "Private fields are visible. Finish this step yourself and switch pages.",
    );
  const nodes = doc.querySelectorAll<HTMLElement>(
    "button,a[href],input,textarea,select,summary,[role=button]",
  );
  for (const el of nodes) {
    if (
      found.length >= 90 ||
      !visible(el) ||
      el.matches(
        ":disabled,[readonly],[aria-disabled=true],input[type=file],input[type=hidden],input[type=email],input[type=tel]",
      )
    )
      continue;
    const r = el.getBoundingClientRect();
    const top = doc.elementFromPoint(
      Math.max(0, Math.min(w.innerWidth - 1, r.left + r.width / 2)),
      Math.max(0, Math.min(w.innerHeight - 1, r.top + r.height / 2)),
    );
    if (!top || !el.contains(top)) continue;
    const label = clean(
      el.getAttribute("aria-label") ||
        el.closest("label")?.innerText.split("\n")[0] ||
        el.innerText ||
        el.getAttribute("placeholder") ||
        el.getAttribute("name") ||
        "",
    );
    if (
      !label ||
      restricted.test(label + " " + el.getAttribute("name")) ||
      label.includes("[private]")
    )
      continue;
    if (el.tagName === "A") {
      const url = new URL((el as HTMLAnchorElement).href);
      if (
        url.origin !== location.origin ||
        url.pathname.startsWith("/api/") ||
        el.hasAttribute("download") ||
        el.getAttribute("target") === "_blank"
      )
        continue;
    }
    let control: Control = { label, verb: "click" };
    if (el.tagName === "SELECT") {
      const choices = Array.from((el as HTMLSelectElement).options)
        .filter((o) => !o.disabled)
        .map((o) => clean(o.text))
        .filter((t) => t && !t.includes("[private]"))
        .slice(0, 35);
      control = { label, verb: "select", choices };
    } else if (
      el.tagName === "TEXTAREA" ||
      (el.tagName === "INPUT" &&
        /^(search|text|number|date|time)$/.test((el as HTMLInputElement).type))
    )
      control = { label, verb: "fill" };
    const row = el.closest("article,tr,li")?.textContent?.trim().slice(0, 80);
    if (row) control.label = clean(label + " · " + row);
    if (control.label.includes("[private]") || restricted.test(control.label))
      continue;
    const fingerprint = JSON.stringify([
      control,
      el.getAttribute("href"),
      el.getAttribute("formaction"),
      el.getAttribute("aria-pressed"),
      (el as HTMLInputElement).value,
      (el as HTMLInputElement).checked,
      el.closest("form")?.action,
    ]);
    found.push({ control, node: el, fingerprint });
  }
  const root = doc.documentElement;
  for (const verb of ["scroll up", "scroll down"] as const)
    if (
      verb === "scroll up"
        ? w.scrollY > 5
        : w.scrollY + w.innerHeight < root.scrollHeight - 4
    )
      found.push({
        node: root,
        control: { verb, label: "Page" },
        fingerprint: String(w.scrollY),
      });
  const lines: string[] = [];
  for (const node of doc.querySelectorAll<HTMLElement>(
    "h1,h2,h3,h4,p,legend,button[aria-pressed=true],[aria-current],summary,[role=alert],input[type=search]",
  )) {
    if (!visible(node)) continue;
    const text = clean(
      node.tagName === "INPUT"
        ? "Search " + (node as HTMLInputElement).value
        : node.innerText,
    );
    if (text && !restricted.test(text) && !text.includes("[private]"))
      lines.push(
        (node.matches("[aria-current],[aria-pressed=true]") ? "Active: " : "") +
          text,
      );
  }
  return {
    found,
    context: [w.location.pathname, ...lines].join("\n").slice(0, 2400),
  };
}
export function pageView(frame: HTMLIFrameElement): {
  view: View;
  apply: (step: Step) => void;
} {
  const doc = frame.contentDocument;
  if (!doc || !doc.body) throw Error("Wait for a Jumping Jax page to load.");
  const { found, context } = inspect(doc);
  const href = doc.location.href;
  return {
    view: { context, controls: found.map((x) => x.control) },
    apply: (step) => {
      const stale = "The page changed. Ask Jax to look again.";
      if (frame.contentDocument !== doc || doc.location.href !== href)
        throw Error(stale);
      const old = found[step.index - 1];
      const fresh = inspect(doc);
      if (
        !old ||
        !allowed(old.control, step.value) ||
        context !== fresh.context ||
        !fresh.found.some(
          (b) => b.node === old.node && b.fingerprint === old.fingerprint,
        )
      )
        throw Error(stale);
      const {
        node,
        control: { verb },
      } = old;
      if (verb.startsWith("scroll")) {
        doc.defaultView!.scrollBy({
          top:
            doc.defaultView!.innerHeight *
            (verb === "scroll up" ? -0.72 : 0.72),
          behavior: "instant",
        });
        return;
      }
      if (verb === "click") {
        node.click();
        return;
      }
      let value = step.value;
      if (verb === "select") {
        const choices = [...(node as HTMLSelectElement).options].filter(
          (o) => !o.disabled && clean(o.text) === value,
        );
        if (choices.length !== 1) throw Error(stale);
        value = choices[0].value;
      }
      const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(node),
        "value",
      )?.set;
      if (!setter) throw Error(stale);
      node.focus();
      setter.call(node, value);
      const event = doc.createEvent("Event");
      event.initEvent(verb === "select" ? "change" : "input", true, false);
      node.dispatchEvent(event);
    },
  };
}
