import test from "node:test";
import assert from "node:assert/strict";
import { revealInvitationControl } from "./reveal-invitation-control.ts";

test("the agent suggestion opens both collapsed panels before focusing and scrolling", () => {
  const outer = { open: false, parentElement: null };
  const inner = { open: false, parentElement: { closest: () => outer } };
  const actions: string[] = [];
  const control = {
    closest: () => inner,
    focus() {
      assert.ok(inner.open && outer.open);
      actions.push("focus");
    },
    scrollIntoView() { actions.push("scroll"); },
  };
  revealInvitationControl(control as unknown as HTMLElement);
  assert.deepEqual(actions, ["focus", "scroll"]);
});
