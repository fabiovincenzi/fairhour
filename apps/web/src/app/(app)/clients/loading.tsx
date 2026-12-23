import { PageSkeleton } from "@/components/loading-skeletons";
import { getTranslations } from "next-intl/server";

export default async function ClientsLoading() {
  const t = await getTranslations("clients");

  return <PageSkeleton label={t("loading")} />;
}
