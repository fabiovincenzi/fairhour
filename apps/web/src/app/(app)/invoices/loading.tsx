import { PageSkeleton } from "@/components/loading-skeletons";
import { getTranslations } from "next-intl/server";

export default async function InvoicesLoading() {
  const t = await getTranslations("invoices");

  return <PageSkeleton label={t("loading")} rows={3} />;
}
