"use client";

export default function DashboardError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <p className="text-gray-500 mb-4">Failed to load dashboard. Please try again.</p>
      <button onClick={reset} className="text-sm text-blue-600 underline hover:text-blue-800">
        Retry
      </button>
    </div>
  );
}
