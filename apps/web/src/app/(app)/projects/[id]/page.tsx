import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ProjectDetailScreen } from "@/features/projects/project-detail";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("projects");
  return { title: t("project.metaTitle") };
}

export default async function ProjectPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return <ProjectDetailScreen projectId={id} />;
}
