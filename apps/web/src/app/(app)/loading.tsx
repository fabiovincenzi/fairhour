import { PageSkeleton } from "@/components/loading-skeletons";
import { getTranslations } from "next-intl/server";

export default async function AppGroupLoading() {
  const t = await getTranslations("dashboard");

  return <PageSkeleton label={t("loading")} action={false} rows={2} />;
}
