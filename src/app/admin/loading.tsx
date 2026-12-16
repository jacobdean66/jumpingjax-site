export default function DashboardLoading() {
  return (
    <main className="min-h-screen bg-slate-100 px-4 py-8 text-slate-900 print:hidden" aria-busy="true">
      <div className="mx-auto max-w-7xl">
        <p className="text-xs font-black uppercase tracking-widest text-sky-800">Jumping Jax</p>
        <p role="status" className="mt-2 text-xl font-bold">Loading dashboard…</p>
        <div aria-hidden className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="h-24 rounded-2xl bg-white" />
          <div className="h-24 rounded-2xl bg-white" />
        </div>
      </div>
    </main>
  );
}
