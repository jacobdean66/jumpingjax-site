import {briefSchema,direction} from "@/lib/social-posts/creative";
import { createHash, createHmac } from "node:crypto";
import {
  storySchema,
  scenePrompt,
  plan,
} from "@/lib/social-posts/auto-journey";
import { motionPrompt } from "@/lib/social-posts/directed-journey";
import sharp from "sharp";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { paidGenerationProtectionBlock } from "@/lib/social-posts/agents/agent-protection-mode";
import { socialPostAdminRateLimitResponse } from "@/lib/social-posts/social-post-admin-rate-limit";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { buildAgentIdempotencyStoreKey } from "@/lib/social-posts/agents/agent-durable-store";
import {
  beginAgentIdempotentActionAsync,
  completeAgentIdempotentActionAsync,
} from "@/lib/social-posts/agents/agent-idempotency";
import { evaluateEditedPromptCompliance } from "@/lib/social-posts/agents/agent-compliance-gate";
import { complianceAllowsPaidGeneration } from "@/lib/social-posts/agents/generation-gate";
import { listSocialPosts } from "@/lib/social-posts/social-post-data";

export const maxDuration = 60;
const stillModel = "google/nano-banana";
const videoModel = "bytedance/seedance-1-pro";
const standardPrompt =
  "Create one continuous cinematic transition from the exact first photograph to the exact final photograph. Preserve identity, facial features, clothing and natural proportions. Use subtle natural movement and soft changing light as time passes. Keep the subject centered. No cuts, added people, lettering or logos.";
const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });
async function frame(file: FormDataEntryValue | null, reference=false) {
  if (
    !(file instanceof File) ||
    file.type !== "image/jpeg" ||
    file.size > 900000
  )
    return null;
  const image = sharp(Buffer.from(await file.arrayBuffer()), {
    limitInputPixels: reference ? 1440000 : 1000000,
  });
  const meta = await image.metadata();
  if (meta.format !== "jpeg" || (!reference && (meta.width !== 720 || meta.height !== 1280)))
    return null;
  const data = await image.jpeg({ quality: 86 }).toBuffer();
  return "data:image/jpeg;base64," + data.toString("base64");
}
export async function POST(req: Request) {
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok || auth.identity.readOnly)
    return fail("Owner login required.", 403);
  const origin = req.headers.get("origin"),
    host = req.headers.get("host");
  if (
    !host ||
    !(
      origin === "https://" + host ||
      (process.env.NODE_ENV === "development" && origin === "http://" + host)
    )
  )
    return fail("Use the Social Posts editor.", 403);
  const token = process.env.REPLICATE_API_TOKEN?.trim();
  if (!token) return fail("Replicate is not configured.", 503);
  const headers = {
    Authorization: "Bearer " + token,
    "Content-Type": "application/json",
  };
  const still = req.headers.get("x-journey-scene") === "still";
  const model = still ? stillModel : videoModel;
  const sign = (id: string) =>
    createHmac("sha256", token)
      .update("journey:" + model + ":" + id)
      .digest("hex");
  // Stable across mobile network changes, scoped to the signed-in owner.
  const clientKey =
    "journey-owner-" +
    createHash("sha256").update(String(auth.identity.id)).digest("hex");
  const action = still ? "generate-image" : "generate-media";
  let job = req.headers.get("x-journey-job");
  const recent = req.headers.get("x-journey-scene") === "recent";
  const limited = await socialPostAdminRateLimitResponse(req, {
    route: "/api/social-posts/photo-journey/transition",
    category: job || recent ? "polling" : "generation",
  });
  if (limited) return limited;
  try {
    if (recent) {
      // Only offer completed Photo Journey action shots. Never return account
      // history, raw prompts, provider URLs or images to the client.
      const res = await fetch("https://api.replicate.com/v1/predictions", {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return fail("Could not check recent renders.", 502);
      const { results } = await res.json();
      const takes = [];
      for (const row of results) {
        if (
          row.model !== videoModel ||
          row.status !== "succeeded" ||
          typeof row.output !== "string" ||
          typeof row.input?.prompt !== "string" ||
          !row.input.prompt.startsWith(
            "Animate the supplied opening frame as a continuous shot. Start the action immediately.",
          ) ||
          !/^[a-z0-9]{8,64}$/i.test(row.id) ||
          !Number.isFinite(Date.parse(row.created_at))
        )
          continue;
        takes.push({
          job: row.id + "." + sign(row.id),
          created: row.created_at,
        });
        if (takes.length === 10) break;
      }
      return Response.json(
        { takes },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    if (job?.startsWith("journey-")) {
      // The submission response may have been lost. Only read an existing
      // receipt here. Never call begin or submit from the recovery path.
      if (!/^journey-[a-f0-9-]{36}$/.test(job))
        return fail("Invalid request reference.", 400);
      const storeKey = buildAgentIdempotencyStoreKey({
        action,
        clientKey,
        idempotencyKey: job,
        fingerprint: "",
      });
      const { data, error } = await createServiceRoleClient()
        .from("social_agent_idempotency_records")
        .select("response_body")
        .eq("store_key", storeKey)
        .eq("state", "completed")
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (error) return fail("Could not check the render receipt.", 503);
      const receipt = data?.response_body?.job;
      if (typeof receipt !== "string" || !receipt)
        return fail("No completed submission receipt yet.", 425);
      job = receipt;
    }
    if (job) {
      const [id, mac] = job.split(".");
      if (!/^[a-z0-9]{8,64}$/i.test(id) || mac !== sign(id))
        return fail("Invalid job.", 403);
      const res = await fetch(
        "https://api.replicate.com/v1/predictions/" + id,
        { headers, cache: "no-store", signal: AbortSignal.timeout(15000) },
      );
      if (!res.ok) return fail("Could not retrieve the transition.", 502);
      const data = await res.json();
      if (data.model !== model) return fail("Invalid model.", 403);
      if (["starting", "processing"].includes(data.status))
        return Response.json({ pending: true });
      if(process.env.VERCEL_ENV==="production"){
        try{
          await createServiceRoleClient().from("marketing_jobs").update({state:data.status==="succeeded"?"ready":"failed",updated_at:new Date().toISOString()}).eq("prediction",id).eq("owner_id",auth.identity.id).like("source_id","journey:%");
        } catch { /* The editor can still retrieve its result. */ }
      }
      if (data.status !== "succeeded" || typeof data.output !== "string")
        return fail(
          "No media returned. Check the job in Replicate before retrying.",
          422,
        );
      const url = new URL(data.output);
      if (
        url.protocol !== "https:" ||
        !(
          url.hostname === "replicate.delivery" ||
          url.hostname.endsWith(".replicate.delivery")
        )
      )
        return fail("Unexpected video host.", 502);
      const video = await fetch(url, {
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(40000),
      });
      if (
        !video.ok ||
        !video.body ||
        Number(video.headers.get("content-length")) > 50000000
      )
        return fail("Could not load the generated media.", 502);
      return new Response(video.body, {
        headers: {
          "Content-Type": still ? "image/jpeg" : "video/mp4",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const directed = !still && req.headers.get("x-journey-scene") === "action";
    const size = Number(req.headers.get("content-length"));
    if (!size || size > 2900000) return fail("Image upload too large.", 413);
    const form = await req.formData();
    const key = String(form.get("requestId"));
    if (
      form.get("consent") !==
        (still
          ? "approve-paid-story"
          : directed
            ? "approve-paid-action"
            : "approve-paid-pair") ||
      !/^journey-[a-f0-9-]{36}$/.test(key)
    )
      return fail("Approve this request and its cost first.");
    const block = await paidGenerationProtectionBlock();
    if (block) return fail("Paid generation protection unavailable.", 503);
    let input, prompt;
    let editor="journey";
    if(form.has("studio")&&(still||directed)){
      const parsed=briefSchema.safeParse(JSON.parse(String(form.get("studio"))));
      if(!parsed.success)return fail("Review the shot details.");
      const image=await frame(form.get("start"));
      if(!image)return fail("Missing studio frame.");
      const event=parsed.data.event;
      editor=event?"event":"studio";
      const refs=form.getAll("reference");
      const expected=event&&still?Number(!!event.locationRef)+Number(event.extras.some(x=>x.reference)):0;
      if(refs.length!==expected)return fail("Review event reference photos.");
      const references=await Promise.all(refs.map(ref=>frame(ref,true)));
      if(references.some(ref=>!ref))return fail("Invalid event reference.");
      prompt=direction(parsed.data,!still);
      input=still?{image_input:[image,...references],prompt,aspect_ratio:"9:16",output_format:"jpg"}:{image,prompt,duration:5,resolution:"720p",camera_fixed:parsed.data.beat.camera==="Locked"};
    } else if (still) {
      const parsed = storySchema.safeParse(
        JSON.parse(String(form.get("story"))),
      );
      const index = Number(form.get("step"));
      if (
        !parsed.success ||
        !Number.isInteger(index) ||
        !plan(parsed.data).steps[index]
      )
        return fail("Invalid story or step.");
      const refs = form.getAll("reference");
      if (refs.length !== plan(parsed.data).steps[index].people)
        return fail("Missing portrait reference.");
      const image_input = await Promise.all(refs.map(ref=>frame(ref)));
      if (image_input.some((x) => !x)) return fail("Invalid portrait.");
      prompt = scenePrompt(parsed.data, index);
      input = {
        image_input,
        prompt,
        aspect_ratio: "9:16",
        output_format: "jpg",
      };
    } else if (directed) {
      const story = storySchema.safeParse(
        JSON.parse(String(form.get("story"))),
      );
      const i = Number(form.get("step") ?? -1);
      if (
        !story.success ||
        !story.data.director ||
        !Number.isInteger(i) ||
        !story.data.director.scenes[i]
      )
        return fail("Invalid scene.");
      const image = await frame(form.get("start"));
      if (!image) return fail("Missing opening frame.");
      const d = story.data.director;
      prompt = motionPrompt(d, i, story.data.destination);
      input = {
        image,
        prompt,
        duration: 5,
        resolution: "720p",
        camera_fixed: d.scenes[i].camera === "Locked",
      };
    } else {
      const [image, last_frame_image] = await Promise.all([
        frame(form.get("start")),
        frame(form.get("end")),
      ]);
      if (!image || !last_frame_image)
        return fail("Select two valid portraits.");
      prompt =
        form.get("storyMotion") === "yes"
          ? "Create a smooth time lapse between these exact photos. Preserve each identity while appearance, hair, age, clothing and scenery evolve naturally to match the final frame. Let new people enter naturally from the side. Never merge faces or add people beyond the references. Subtle lifelike movement, no text, no cuts."
          : standardPrompt;
      input = {
        image,
        last_frame_image,
        prompt,
        duration: 5,
        resolution: "720p",
        camera_fixed: true,
      };
    }
    const compliance = evaluateEditedPromptCompliance({
      prompt,
      title: "Birthday Photo Journey",
      caption: "A look back through the years at Jumping Jax.",
      campaignId: "birthday-parties",
      posts: await listSocialPosts(),
    });
    if (!complianceAllowsPaidGeneration(compliance))
      return fail(
        "The transition prompt did not pass Social Posts review.",
        422,
      );
    const fingerprint = createHash("sha256")
      .update(JSON.stringify(input))
      .digest("hex");
    const idem = await beginAgentIdempotentActionAsync({
      clientKey,
      action,
      idempotencyKey: key,
      fingerprint,
    });
    if (idem.kind === "replay")
      return Response.json(idem.body, { status: idem.status });
    if (idem.kind !== "proceed")
      return fail("Already rendering this pair.", 409);
    const response = await fetch(
      "https://api.replicate.com/v1/models/" + model + "/predictions",
      {
        method: "POST",
        headers,
        body: JSON.stringify({ input }),
        signal: AbortSignal.timeout(25000),
      },
    );
    if (!response.ok)
      return fail(
        "Replicate declined the request. Check the model and account.",
        502,
      );
    const { id } = await response.json();
    if (!id) return fail("Missing job reference.", 502);
    const body = { job: id + "." + sign(id) };
    await completeAgentIdempotentActionAsync({
      storeKey: idem.storeKey,
      fingerprint,
      status: 202,
      receiptTtlMs: 60 * 60 * 1000,
      body,
    }).catch(() => undefined);
    // Keep an owner-scoped receipt, without copying private portraits or prompts.
    if(process.env.VERCEL_ENV==="production"){
      try {
        await createServiceRoleClient().from("marketing_jobs").insert({
          id:key.slice("journey-".length),owner_id:auth.identity.id,source_id:"journey:"+editor,
          title:editor==="event"?"Event Journey":editor==="studio"?"Creative Studio":"Photo Journey",
          prompt:"",engine:still?"Nano Banana":"Seedance 720p",duration:5,
          estimate:still?.039:.30,prediction:id,state:"processing"
        });
      } catch { /* The original signed receipt remains authoritative. */ }
    }
    return Response.json(body, { status: 202 });
  } catch {
    return fail(
      "Could not confirm the provider result. Check Replicate before starting another paid render.",
      502,
    );
  }
}
