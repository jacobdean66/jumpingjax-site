import { createServiceRoleClient } from "../supabase/admin";
import { tenant } from "./store";

export async function previewUrl(id: string, path: unknown) {
  const prefix = tenant() + "/" + id + "/";
  if (
    typeof path !== "string" ||
    !path.startsWith(prefix) ||
    !/^[-a-f0-9]+\.mp4$/.test(path.slice(prefix.length))
  )
    return;
  const { data } = await createServiceRoleClient()
    .storage.from("viral-previews")
    .createSignedUrl(path, 1800);
  return data?.signedUrl;
}
