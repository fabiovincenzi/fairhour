import { getTranslations } from "next-intl/server";

import { AboutDialog } from "./about-dialog";
import { getSourceCodeUrl, sourceCodeVersion } from "./source-code-url";
import { SourceLink } from "./source-link";

/**
 * The global footer. It lives in the root layout so that the "Source code" link is visible on
 * every page, signed in or not, as AGPL-3.0 section 13 requires.
 */
export async function SiteFooter() {
  const t = await getTranslations("sourceLink");
  const sourceUrl = getSourceCodeUrl();

  return (
    <footer className="border-t border-border bg-card px-4 pb-20 pt-4 text-sm text-muted-foreground lg:pb-4">
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-2 sm:flex-row">
        <SourceLink href={sourceUrl} label={t("label")} />
        <AboutDialog
          sourceUrl={sourceUrl}
          sourceLabel={t("label")}
          triggerLabel={t("about")}
          title={t("aboutTitle")}
          description={t("aboutDescription")}
          versionLabel={t("version", { version: sourceCodeVersion })}
          closeLabel={t("close")}
        />
      </div>
    </footer>
  );
}
