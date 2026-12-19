import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ProjectListScreen } from "@/features/projects/project-list";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("projects");
  return { title: t("title") };
}

export default function ProjectsPage() {
  return <ProjectListScreen />;
}
