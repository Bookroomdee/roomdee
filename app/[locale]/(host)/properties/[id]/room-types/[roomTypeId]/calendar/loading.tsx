export default function CalendarLoading() {
  return (
    <div className="max-w-md animate-pulse">
      <div className="h-7 bg-gray-200 rounded w-56 mb-6" />
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-4">
        <div className="h-6 bg-gray-200 rounded w-40 mx-auto mb-4" />
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 35 }).map((_, i) => (
            <div key={i} className="w-9 h-9 bg-gray-100 rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}
