import ViralBrief from "../ViralBrief";
import { sceneCorrection, samePostFrame } from "@/lib/social-posts/scene-correction";
import {ModalStatus} from "../ModalWorkspace";
import PlaySceneRender from "../PlaySceneRender";
import { buildPlayScene, scenePrefix } from "@/lib/social-posts/play-scene";
import { playSources } from "@/lib/social-posts/play-sources";
import { listSocialPostAssets } from "@/lib/social-posts/social-post-assets";
import { evaluateEditedPromptCompliance } from "@/lib/social-posts/agents/agent-compliance-gate";
import Link from "next/link";
import { notFound } from "next/navigation";
import SocialPostsPageHeader from "@/app/admin/social-posts/SocialPostsPageHeader";
import SocialPostsAdminClient from "@/app/admin/social-posts/SocialPostsAdminClient";
import { AdminAuthError } from "@/app/admin/auth-gate";
import { verifyAdminAccess } from "@/lib/admin/session";
import { getAgentUiProtectionStatus } from "@/lib/social-posts/agents/agent-ui-protection";
import { SOCIAL_CAMPAIGNS } from "@/lib/social-posts/social-campaigns";
import { getSocialPostById, listSocialPosts } from "@/lib/social-posts/social-post-data";
import { replayMarketingMemory } from "@/lib/social-posts/marketing-memory/marketing-memory-replay";
import { SOCIAL_SOURCE_IMAGES } from "@/lib/social-posts/social-source-images";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }>; searchParams?: Promise<{ token?: string; engine?:string }> };

export default async function SocialPostEditorPage({ params, searchParams }: Props) {
  const [{ id }, resolved] = await Promise.all([params, searchParams]);
  const token = resolved?.token ?? "";
  const auth = await verifyAdminAccess(token);
  if (!auth.ok) return <AdminAuthError reason={auth.reason} />;

  const [post, posts, agentUiProtection] = await Promise.all([getSocialPostById(id), listSocialPosts(), getAgentUiProtectionStatus()]);
  if (!post) notFound();
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  const sceneSource = post.media_type === "video" && post.status === "draft" && post.goal?.startsWith(scenePrefix)
    ? playSources().find(s => s.url === post.source_image_url) : null;
  const scene = sceneSource ? buildPlayScene(sceneSource, post.goal!.slice(scenePrefix.length), "", sceneCorrection(post.prompt)) : null;
  const cards = post.post_placement === "carousel" && post.goal?.startsWith("Studio · ")
    ? (await listSocialPostAssets(id)).filter(a => a.provider === "creative-studio" && a.url)
      .sort((a,b) => Number(a.metadata.position) - Number(b.metadata.position)) : [];
  const lastVideo = scene && !post.media_url
    ? (await listSocialPostAssets(id)).find(a => a.asset_type === "video" && a.prediction_id) : null;
  const pendingVideo = lastVideo && !["failed", "canceled"].includes(lastVideo.generation_status ?? "") ? lastVideo.prediction_id : null;
  const checks = scene ? [post.prompt ?? "", scene.motion].map(prompt => evaluateEditedPromptCompliance({
    prompt, posts, caption: post.caption, title: post.title, campaignId: post.campaign_id,
  })) : [];
  const blocked = agentUiProtection.modelActionsDisabled ? agentUiProtection.reason || "Rendering unavailable." :
    checks.find(c => c.decision !== "allow")?.summary ?? null;
  const marketingMemory = replayMarketingMemory({ posts, campaigns: SOCIAL_CAMPAIGNS });

  const header = <SocialPostsPageHeader title={post.title ?? "Untitled Social Post"} query={query.slice(1)} singleLineTitle />;
  const editor = <SocialPostsAdminClient sceneMode={!!scene} posts={[post]} token={token} sourceImages={SOCIAL_SOURCE_IMAGES} marketingMemory={marketingMemory} agentUiProtection={agentUiProtection} ownerMode={auth.role === "owner"} detailMode />;
  const modal=resolved?.engine==="modal"&&auth.role==="owner"&&!auth.identity.readOnly;
  const brief=auth.role==="owner"&&!auth.identity.readOnly&&post.status==="draft"&&post.media_type==="video"?<ViralBrief postId={id}/>:null;
  const back = modal?<Link href="/admin/social-posts?view=modal" className="inline-flex min-h-11 items-center font-bold">← Modal video</Link>: <Link href={auth.role==="owner"&&!token?"/admin/social-posts?view=drafts":`/admin/social-posts${query}`} className="inline-flex min-h-11 items-center font-bold text-sky-300">← Drafts</Link>;
  return (
    <main className={scene ? "sp-page sp-scene" : "sp-page"}><section className="sp-container">
      {scene ? <>
        <div className="flex min-w-0 items-center gap-3 text-sm">
          {back}
          <h1 className="min-w-0 flex-1 truncate font-bold" title={post.title ?? ""}>{post.title}</h1>
        </div>
        {brief}
        {modal&&<ModalStatus/>}
        {auth.role === "owner" && !auth.identity.readOnly && <Link className="block py-3 font-bold text-teal-300" href={"/admin/social-posts/studio?item="+encodeURIComponent(sceneSource!.title)}>Direct a new ad in Creative Studio →</Link>}
        <PlaySceneRender category={sceneSource!.category} product={sceneSource!.title} preferModal={modal} videoFailed={lastVideo?.generation_status === "failed"} month={Number(new Intl.DateTimeFormat("en-US", { month: "numeric", timeZone: "America/New_York" }).format(new Date()))} key={post.updated_at + pendingVideo + lastVideo?.generation_status} lastVideoId={lastVideo?.id ?? null} post={post} token={token} motion={scene.motion}
        canEditFrame={samePostFrame(post.generated_image_url, id, process.env.NEXT_PUBLIC_SUPABASE_URL)} owner={auth.role === "owner"} blocked={blocked} pendingVideo={pendingVideo} />
        <details className="border-b border-slate-700">
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">Caption, scheduling and post settings</summary>
          {editor}
        </details>
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">Dashboard navigation</summary>
          {header}
        </details>
      </> : <>{header}{back}{brief}
        {!!cards.length && <section className="my-4"><h2>Carousel · {cards.length} cards</h2>
          <p>Download each card in order for manual posting. The main preview shows the first card.</p>
          <div className="flex gap-3">{cards.map((a,i)=><a key={a.id} href={a.url!} target="_blank" rel="noopener noreferrer" className="min-w-0 text-sky-300">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="max-w-28 rounded-lg" src={a.url!} alt={"Card "+(i+1)}/>Open {i+1}
          </a>)}</div></section>}
        {editor}</>}
    </section></main>
  );
}
