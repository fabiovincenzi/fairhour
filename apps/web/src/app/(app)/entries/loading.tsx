import { PageSkeleton } from "@/components/loading-skeletons";
import { getTranslations } from "next-intl/server";

export default async function EntriesLoading() {
  const t = await getTranslations("entries");

  return <PageSkeleton label={t("loading")} />;
}
