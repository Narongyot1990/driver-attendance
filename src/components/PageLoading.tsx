export default function PageLoading({ label = "Loading page" }: { label?: string }) {
  return (
    <div className="flex min-h-[min(22rem,70dvh)] flex-1 items-center justify-center bg-[radial-gradient(ellipse_at_center,#e9f3fe_0%,#f5f8fc_52%,#f8fafc_100%)] px-3 py-8">
      <div role="status" className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-[#dbe8f5] bg-white/95 px-5 py-9 text-center shadow-[0_12px_45px_-25px_#4474a9] sm:px-8">
        <svg aria-hidden="true" viewBox="0 0 56 56" className="mx-auto mb-4 block size-14" fill="none" strokeWidth="4">
          <circle cx="28" cy="28" r="24" stroke="#d4e8fb" />
          <path d="M28 4a24 24 0 0 1 24 24" stroke="#1467b1" strokeLinecap="round">
            <animateTransform attributeName="transform" type="rotate" from="0 28 28" to="360 28 28" dur="0.7s" repeatCount="indefinite" />
          </path>
        </svg>
        <p className="text-base font-semibold tracking-tight text-slate-900">{label}</p>
      </div>
    </div>
  );
}
