import OpenAI from "openai";
import { z } from "zod";
import { resolveOpenAIClientOptions, resolveProtectedOpenAIConfig } from "@/lib/security/protected-openai-config";

type Request = OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming;
type Options = { signal?: AbortSignal; timeout?: number };

type Completion = (body: Request, opts?: Options) => Promise<{
  choices: Array<{
    finish_reason: string;
    message: { content: string | null; refusal?: string | null; annotations?: unknown[] };
  }>;
}>;

const model = "jjx-invitation-qwen";
export function qwenInvitationsEnabled() {
  return process.env.INVITATION_CHAT_PROVIDER === "qwen-modal";
}

function endpoint() {
  const origin = process.env.INVITATION_MODAL_ORIGIN?.trim();
  const key = process.env.INVITATION_MODAL_KEY?.trim();
  const secret = process.env.INVITATION_MODAL_SECRET?.trim();
  if (!origin || origin !== "https://jacobdean1166--jjx-invitation-qwen-serve.us-east.modal.run" || !key || !secret)
    return null;
  return { origin, headers: { "X-JJX-Key": key, "X-JJX-Secret": secret } };
}

// One staff-triggered request, never a polling loop. No party fields go to /health.
export async function warmInvitationModel(transport: typeof fetch = fetch) {
  const target = qwenInvitationsEnabled() && endpoint();
  if (!target) return false;
  const response = await transport(target.origin + "/health", {
    headers: target.headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(60000),
  });
  await response.body?.cancel();
  return response.ok;
}

const responseSchema = z.object({
  model: z.literal(model),
  choices: z.array(z.object({
    finish_reason: z.literal("stop"),
    message: z.object({
      content: z.string().trim().min(1),
      tool_calls: z.array(z.unknown()).max(0).nullish(),
      refusal: z.null().optional(),
    }),
  })).length(1),
});

export function invitationChat(timeout: number, transport?: typeof fetch, protectedOnly = false): Completion | null {
  const qwen = qwenInvitationsEnabled();
  const config = protectedOnly ? resolveProtectedOpenAIConfig() : resolveOpenAIClientOptions();
  const target = qwen && endpoint();
  if (qwen ? !target : !config) return null;
  return async (body, opts = {}) => {
    // Qwen has no web index. Only the existing search service supplies citations.
    if (!qwen || body.web_search_options) {
      if (!config) throw Error("Missing search provider");
      if (qwen && (body.messages.length !== 2 || body.messages.some(m => typeof m.content !== "string")))
        throw Error("Search requires text only");
      const client = new OpenAI({ ...config, timeout, maxRetries: 0, ...(transport ? {fetch: transport} : {}) });
      return client.chat.completions.create(body, opts);
    }
    if (!target) throw Error("Missing invitation worker");
    for (const message of body.messages) {
      if (typeof message.content === "string") continue;
      if (message.role !== "user" || !Array.isArray(message.content)) throw Error("Unsupported message");
      for (const part of message.content) {
        if (part.type === "text") continue;
        if (part.type !== "image_url" || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(part.image_url.url))
          throw Error("Only embedded invitation pictures are allowed");
      }
    }
    const deadline = AbortSignal.timeout(Math.max(opts.timeout ?? timeout, 90000));
    const signal = opts.signal ? AbortSignal.any([opts.signal, deadline]) : deadline;
    signal.throwIfAborted();
    const res = await (transport ?? fetch)(target.origin + "/v1/chat/completions", {
      method: "POST", redirect: "error", cache: "no-store", signal,
      headers: { ...target.headers, "content-type": "application/json" },
      body: JSON.stringify({
        model, messages: body.messages, stream: false, temperature: 0,
        chat_template_kwargs: {enable_thinking: false},
        max_tokens: body.max_completion_tokens ?? 1800, response_format: body.response_format,
      }),
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw Object.assign(Error("Invitation worker unavailable"), { status: res.status });
    }
    const result = responseSchema.safeParse(await res.json());
    if (!result.success) throw Error("Incomplete invitation response");
    return result.data;
  };
}
