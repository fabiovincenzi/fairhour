import { PageSkeleton } from "@/components/loading-skeletons";
import { getTranslations } from "next-intl/server";

export default async function TokensLoading() {
  const t = await getTranslations("tokens");

  return <PageSkeleton label={t("loading")} action={false} rows={3} />;
}
