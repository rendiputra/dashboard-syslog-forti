import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function SkeletonChart({
  className,
  heightClassName = "h-64",
}: {
  className?: string;
  heightClassName?: string;
}) {
  return (
    <Card role="status" aria-busy="true" aria-label="Loading chart" className={cn(className)}>
      <CardHeader className="space-y-2 pb-2">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-3.5 w-72 max-w-full" />
      </CardHeader>
      <CardContent className="space-y-4">
        <Skeleton className={cn("w-full", heightClassName)} />
        <div className="flex flex-wrap gap-3">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-20" />
        </div>
        <span className="sr-only">Loading chart</span>
      </CardContent>
    </Card>
  );
}
