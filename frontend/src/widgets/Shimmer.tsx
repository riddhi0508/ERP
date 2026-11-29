export function ShimmerCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card-base p-5">
      <div className="shimmer h-10 w-10 rounded-xl" />
      <div className="shimmer h-4 w-24 rounded-md mt-4" />
      <div className="shimmer h-7 w-32 rounded-md mt-3" />
      {lines > 2 && <div className="shimmer h-3 w-20 rounded-md mt-4" />}
    </div>
  );
}

export function ShimmerRow() {
  return (
    <div className="card-base p-4 flex items-center gap-4">
      <div className="shimmer h-10 w-10 rounded-xl shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="shimmer h-4 w-1/3 rounded-md" />
        <div className="shimmer h-3 w-1/2 rounded-md" />
      </div>
      <div className="shimmer h-8 w-20 rounded-xl" />
    </div>
  );
}

export function ShimmerGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
      {Array.from({ length: count }).map((_, i) => (
        <ShimmerCard key={i} />
      ))}
    </div>
  );
}
