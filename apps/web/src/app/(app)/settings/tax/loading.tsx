import { PageSkeleton } from "@/components/loading-skeletons";
import { getTranslations } from "next-intl/server";

export default async function TaxSettingsLoading() {
  const t = await getTranslations("taxProfile");

  return <PageSkeleton label={t("loading")} action={false} />;
}
