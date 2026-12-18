import Link from "next/link";
import { Clapperboard, Files, Radar, Sparkles } from "lucide-react";

export default function WorkspaceNav({ view }: { view?: string }) {
  return (
    <nav
      aria-label="Social Posts workspace"
      className="my-4 grid grid-cols-4 gap-1 rounded-2xl border border-slate-700 bg-slate-950 p-1"
    >
      {(
        [
          ["drafts", "Drafts", Files],
          ["studio","Studio",Sparkles],
          ["viral", "Viral intelligence", Radar],
          ["modal", "Modal video", Clapperboard],
        ] as const
      ).map(([id, label, Icon]) => {
        const selected =
          id === (view === "viral" || view === "modal" ? view : "drafts");
        return (
          <Link
            key={id}
            prefetch={false}
            aria-current={selected ? "page" : undefined}
            href={
              id==="studio"?"/admin/social-posts/studio":"/admin/social-posts" + (id === "drafts" ? "" : "?view=" + id)
            }
            style={{
              background: selected ? "#67e8cb" : "transparent",
              color: selected ? "#071b26" : "#c8dcf5",
            }}
            className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl p-1 text-center text-xs font-bold leading-tight sm:flex-row sm:gap-2 sm:text-sm"
          >
            <Icon size={17} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
