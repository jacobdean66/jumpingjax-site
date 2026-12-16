// A control inside a nested disclosure has no focus target or scroll box until
// every enclosing disclosure is open. Keep focus in the user's tap gesture.
export function revealInvitationControl(control: HTMLElement) {
  let panel = control.closest("details");
  while (panel) {
    panel.open = true;
    panel = panel.parentElement?.closest("details") ?? null;
  }
  control.focus({ preventScroll: true });
  control.scrollIntoView({ block: "center", behavior: "instant" });
}
