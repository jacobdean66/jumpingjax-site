import Link from "next/link";

export function ArtworkLinks({ id }: { id: string }) {
  const path = `/admin/facility/${encodeURIComponent(id)}/invitations`;
  return <div className="flex flex-wrap gap-2 text-sm font-bold print:hidden">
    <Link href={path + "?edit=artwork#create-invitation"} prefetch={false}
      className="inline-flex min-h-11 grow items-center justify-center rounded-xl bg-indigo-700 px-3 text-white hover:bg-indigo-800">
      Change artwork
    </Link>
    <Link href={path + "?edit=new#create-invitation"} prefetch={false}
      className="inline-flex min-h-11 grow items-center justify-center rounded-xl border border-indigo-700 bg-white px-3 text-indigo-900">
      New version
    </Link>
  </div>;
}
