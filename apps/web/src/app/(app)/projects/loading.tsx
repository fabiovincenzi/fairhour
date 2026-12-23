import { PageSkeleton } from "@/components/loading-skeletons";
import { getTranslations } from "next-intl/server";

export default async function ProjectsLoading() {
  const t = await getTranslations("projects");

  return <PageSkeleton label={t("loading")} />;
}
