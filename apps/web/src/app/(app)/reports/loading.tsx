import { PageSkeleton } from "@/components/loading-skeletons";
import { getTranslations } from "next-intl/server";

export default async function ReportsLoading() {
  const t = await getTranslations("reports");

  return <PageSkeleton label={t("loading")} rows={3} />;
}
