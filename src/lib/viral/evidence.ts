import { z } from "zod";
const entry = z.string().max(2000);
const count = z.number().finite().nonnegative().optional();
export const evidence = z.object({
  metrics: z
    .object({
      views: count,
      likes: count,
      comments: count,
      reactions: count,
      shares: count,
      width: count,
      height: count,
      sceneChanges: count,
      duration: count,
      contrast: count,
      brightness: count,
      openingMotion: count,
    })
    .default({}),
  analysis: z
    .object({
      evidence: entry,
      captionReview: entry,
      engagement: entry,
      jumpingJax: entry,
      tips: z.array(entry).max(8).optional(),
      transitions: z.array(z.number()).max(50).optional(),
      samples: count,
      method: entry.optional(),
      audio: entry.optional(),
      aiReview: z
        .object({
          opening: entry.optional(),
          visuals: entry.optional(),
          speech: entry.optional(),
          onScreenText: entry.optional(),
          captionReview: entry.optional(),
          jumpingJax: entry.optional(),
          issue: entry.optional(),
        })
        .optional(),
    })
    .optional(),
});
