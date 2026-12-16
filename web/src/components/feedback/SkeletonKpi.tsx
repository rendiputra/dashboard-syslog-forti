import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function SkeletonKpi({ className }: { className?: string }) {
  return (
    <Card role="status" aria-busy="true" aria-label="Loading metric" className={cn(className)}>
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-4 w-4" />
      </CardHeader>
      <CardContent className="space-y-3">
        <Skeleton className="h-9 w-32" />
        <Skeleton className="h-3.5 w-full max-w-56" />
        <span className="sr-only">Loading metric</span>
      </CardContent>
    </Card>
  );
}
