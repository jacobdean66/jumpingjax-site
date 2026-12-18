import { redirect } from "next/navigation";
// Preserve old bookmarks. The destination independently verifies owner access.
export default function AiAdsPage(){
 redirect("/admin/social-posts?view=library");
}
