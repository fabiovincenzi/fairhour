import { PageSkeleton } from "@/components/loading-skeletons";
import { Skeleton } from "@fairhour/ui";
import { getTranslations } from "next-intl/server";

export default async function AccountLoading() {
  const t = await getTranslations("account");

  return (
    <PageSkeleton label={t("loading")} action={false}>
      <div className="max-w-md space-y-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-10 w-full" />
          </div>
        ))}
        <Skeleton className="h-10 w-24" />
      </div>
    </PageSkeleton>
  );
}
