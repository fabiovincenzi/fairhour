import { PageSkeleton } from "@/components/loading-skeletons";
import { getTranslations } from "next-intl/server";

export default async function SettingsLoading() {
  const t = await getTranslations("navigation");

  return <PageSkeleton label={t("loading")} action={false} rows={1} />;
}
