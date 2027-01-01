interface LoadingSpinnerProps {
  message?: string;
  compact?: boolean;
}

// Spinner neutro fase B (antes una pokeball): estado anunciado a
// lectores de pantalla y sin arte oficial.
export default function LoadingSpinner({
  message,
  compact = false,
}: LoadingSpinnerProps) {
  return (
    <div
      className="my-4 flex w-full justify-center"
      role="status"
      aria-live="polite"
    >
      <div
        className={`flex flex-col items-center gap-4 rounded-2xl border border-slate-200 bg-white shadow-sm ${
          compact ? "p-4" : "p-6"
        }`}
      >
        <div
          className="h-12 w-12 animate-spin rounded-full border-4 border-slate-200 border-t-blue-900"
          aria-hidden="true"
        />
        {message ? (
          <p className="text-lg font-semibold text-slate-900">{message}</p>
        ) : (
          <span className="sr-only">Cargando…</span>
        )}
      </div>
    </div>
  );
}
