import { playSources } from "@/lib/social-posts/play-sources";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { AdminAuthError } from "@/app/admin/auth-gate";
import WorkspaceNav from "../WorkspaceNav";
import Header from "../SocialPostsPageHeader";
import Panel from "./Panel";
export const dynamic = "force-dynamic";
export default async function Page() {
  const auth = await verifyAdminOwnerAccess();
  if (auth.ok && auth.identity.readOnly) return null;
  if (!auth.ok) return <AdminAuthError reason={auth.reason} />;
  return (
    <main className="sp-page">
      <section className="sp-container">
        <Header title="Viral intelligence" />
        <WorkspaceNav view="viral"/>
        <Panel
          sources={playSources().map(({ title, url }) => ({ title, url }))}
        />
      </section>
    </main>
  );
}
