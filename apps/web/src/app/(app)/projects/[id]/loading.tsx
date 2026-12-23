import { PageSkeleton } from "@/components/loading-skeletons";
import { getTranslations } from "next-intl/server";

export default async function ProjectDetailLoading() {
  const t = await getTranslations("projects");

  return <PageSkeleton label={t("project.loading")} action={false} rows={3} />;
}
