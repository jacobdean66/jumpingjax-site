import { read } from "@/lib/viral/store";
import { previewUrl } from "@/lib/viral/preview";

export default async function ViralBrief({ postId }: { postId: string }) {
  const { data } = await read("result")
    .eq("payload->>postId", postId)
    .limit(1)
    .maybeSingle();
  const draft = data?.payload?.draft;
  if (!data || !draft) return null;
  const url = await previewUrl(data.id, data.payload.preview);
  return (
    <section className="my-4 rounded-xl border border-sky-800 p-4">
      <h2 className="font-bold">Viral intelligence · {draft.title}</h2>
      {url && (
        <>
          <p className="text-sm">
            Private 12-second ad preview · music and motion graphics · owner
            review required
          </p>
          <video
            aria-label="Seasonal ad preview"
            controls
            playsInline
            preload="metadata"
            className="mx-auto my-2 max-h-[55svh] max-w-full"
            src={url}
          />
          <a
            target="_blank"
            rel="noreferrer"
            className="text-sky-300 underline"
            href={url}
          >
            Open full video
          </a>
        </>
      )}
      <details open={!url}>
        <summary className="cursor-pointer py-3">Script and research</summary>
        <p className="whitespace-pre-line">{draft.script}</p>
        <p>{draft.rationale}</p>
        {/^https:\/\//.test(draft.source) && (
          <a
            rel="noreferrer"
            target="_blank"
            className="text-sky-300 underline"
            href={draft.source}
          >
            Research source
          </a>
        )}
        <p>{draft.status}</p>
      </details>
      {url && (
        <p className="text-sm">
          This private cut is separate from the optional five-second scene
          generator below. Starting a new scene uses your rendering allowance.
        </p>
      )}
    </section>
  );
}
