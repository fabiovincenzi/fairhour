import { PageSkeleton } from "@/components/loading-skeletons";
import { Skeleton } from "@fairhour/ui";
import { getTranslations } from "next-intl/server";

export default async function HealthLoading() {
  const t = await getTranslations("health");

  return (
    <PageSkeleton label={t("loading")} action={false}>
      <div className="space-y-4">
        {Array.from({ length: 2 }, (_, index) => (
          <div key={index} className="space-y-3 rounded-lg border border-border bg-card p-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-64 max-w-full" />
            <Skeleton className="h-4 w-48 max-w-full" />
          </div>
        ))}
      </div>
    </PageSkeleton>
  );
}
