import { Skeleton } from "@/components/ui/skeleton"

/** Placeholder for the release timeline while data loads. */
export function TimelineSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden>
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-full" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-56" />
        </div>
      </div>
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="animate-fade rounded-4xl bg-card p-6 shadow-md ring-1 ring-foreground/5"
          style={{ animationDelay: `${index * 120}ms` }}
        >
          <div className="flex flex-col gap-3">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-3 w-64" />
            <div className="mt-2 flex flex-col gap-2">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-[85%]" />
              <Skeleton className="h-3 w-[60%]" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
