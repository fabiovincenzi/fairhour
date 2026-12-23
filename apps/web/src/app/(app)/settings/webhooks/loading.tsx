import { PageSkeleton } from "@/components/loading-skeletons";
import { getTranslations } from "next-intl/server";

export default async function WebhooksLoading() {
  const t = await getTranslations("webhooks");

  return <PageSkeleton label={t("loading")} action={false} rows={3} />;
}
