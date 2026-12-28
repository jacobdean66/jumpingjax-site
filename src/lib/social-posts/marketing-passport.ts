// Passport for the draft open in Marketing Studio: the stations of The Line that
// this page can see. Read-only. Every stamp comes from data the page already has,
// and says so when the website runs no check for that station. It never approves,
// publishes or saves anything.
import type { Feedback, Item, Summary } from "./marketing";

export type StampState = "pass" | "needs-you" | "stopped" | "not-yet";
export type Stamp = Readonly<{ id: string; name: string; state: StampState; text: string; next: string }>;
export const stampLabel: Record<StampState, string> = { pass: "Pass", "needs-you": "Needs you", stopped: "Stopped", "not-yet": "Not yet" };

export type PassportInput = Readonly<{
  item?: Pick<Item, "kind" | "url" | "origin" | "post"> | null;
  title: string;
  direction: string;
  campaign?: string | null; // the label of a known campaign, or empty
  caption: string;
  post?: Pick<Summary, "status" | "posted_at" | "scheduled_for"> | null;
  feedback?: Pick<Feedback, "views" | "responses" | "inquiries" | "bookings"> | null;
}>;

// The same wording test Command Center's Line uses to send a piece to the Offer Bench.
export function commercialClaim(copy: string): boolean {
  const text = String(copy || "").normalize("NFKC").replace(/https?:\/\/\S+/gi, " ").replace(/[\u200b-\u200d\ufeff]/g, "");
  return /[$€£]\s*\d|\b\d+(?:[.,]\d+)?\s*(?:%\s*(?:off|discount|savings)|(?:dollars?|usd|percent off)\b)|\bsave\s+\d+\s*%|\b(?:promo code|coupon|bogo|discount(?:ed|s)?|free (?:delivery|setup|shipping|admission)|on sale|limited time|today only|ends? (?:today|tonight|tomorrow)|book by|only \d+ (?:spots?|slots?|left)|(?:slots?|spots?|dates?) (?:still )?available)\b/i.test(text);
}
const numbersIn = (copy: string) => (copy.replace(/https?:\/\/\S+/gi, " ").match(/\d+(?:[.,:/]\d+)*/g) || []).length;
const day = (value?: string | null) => (value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : "");
const stamp = (id: string, name: string, state: StampState, text: string, next: string): Stamp => ({ id, name, state, text, next });
const DONE = "Nothing needed.";

export function marketingPassport(input: PassportInput): Stamp[] {
  const caption = input.caption.trim(), claim = commercialClaim(caption), numbers = numbersIn(caption);
  const { item, post } = input, feedback = input.feedback;
  const media = item?.kind === "image" ? "Picture" : item?.kind === "video" ? "Video" : "";

  const idea = input.campaign && input.title.trim() && input.direction.trim()
    ? stamp("idea", "Idea", "pass", "Part of the " + input.campaign + " campaign, with a title and direction.", DONE)
    : stamp("idea", "Idea", "needs-you", "The title, direction or campaign is missing.", "Fill in the title, direction and campaign above.");

  const offer = !caption ? stamp("offer", "Offer", "not-yet", "No caption to look at yet.", "Write the caption first.")
    : claim ? stamp("offer", "Offer", "stopped", "The caption mentions a price, discount or availability. This page does not check those terms.",
        "Verify the terms on the Offer Bench in Command Center, or take the wording out.")
    : stamp("offer", "Offer", "pass", "No price, discount or availability wording found in the caption.", DONE);

  const words = !caption ? stamp("words", "Words", "stopped", "No caption yet.", "Write the caption.")
    : stamp("words", "Words", "needs-you", caption.length + " characters. This page runs no wording check.",
        "Read it once as a customer would. Wording checks are on the Words Desk in Command Center.");

  const picture = !item || !item.url || !media
    ? stamp("picture", "Picture", "stopped", !item || !item.url ? "No picture or video file is attached." : "This library item is not a picture or video.",
        "Choose a picture or video from the library.")
    : stamp("picture", "Picture", "needs-you", media + " from " + (item.origin || "the library") + ". Permission, safety and equipment accuracy are not checked here.",
        "Confirm you may publish it and that it shows the right equipment.");

  const facts = !caption ? stamp("facts", "Facts", "not-yet", "No caption to look at yet.", "Write the caption first.")
    : claim || numbers ? stamp("facts", "Facts", "needs-you",
        (numbers ? numbers + (numbers === 1 ? " number" : " numbers") : "Price or date wording") + " in the caption to verify. This page does not compare them with your prices or calendar.",
        "Check each price, date and number against what is true today.")
    : stamp("facts", "Facts", "pass", "No numbers, prices or dates in the caption. Names and descriptions are not checked.", DONE);

  const approval = !post ? stamp("approval", "Approval", "not-yet", "Not saved yet. Saving makes an unpublished draft. Nothing posts from this page.",
        "Save the draft, then approve it on the post page.")
    : post.status === "draft" ? stamp("approval", "Approval", "needs-you", "Saved as a draft. Not approved.", "Open the post and approve it there.")
    : post.status === "approved" ? stamp("approval", "Approval", "pass", "The post is approved.", DONE)
    : post.status === "scheduled" ? stamp("approval", "Approval", "pass", "The post is approved and scheduled" + (day(post.scheduled_for) ? " for " + day(post.scheduled_for) : "") + ".", DONE)
    : post.status === "posted" ? stamp("approval", "Approval", "pass", "The post was approved and posted" + (day(post.posted_at) ? " on " + day(post.posted_at) : "") + ".", DONE)
    : stamp("approval", "Approval", "stopped", post.status === "rejected" ? "The post was rejected." : post.status === "failed" ? "Posting failed." : "The post status is unknown.",
        "Open the post to see why before reusing this draft.");

  const recorded = feedback ? [feedback.views, feedback.responses, feedback.inquiries, feedback.bookings].some(n => Number(n) > 0) : false;
  const results = post?.status !== "posted" ? stamp("results", "Results", "not-yet", "Opens after the post is published.", "Nothing to do yet.")
    : recorded && feedback ? stamp("results", "Results", "pass",
        feedback.views + " views, " + feedback.responses + " responses, " + feedback.inquiries + " inquiries and " + feedback.bookings + " bookings recorded by hand.", DONE)
    : stamp("results", "Results", "needs-you", "Posted, with no results recorded.", "Record views, inquiries and bookings under Performance.");

  return [idea, offer, words, picture, facts, approval, results];
}
