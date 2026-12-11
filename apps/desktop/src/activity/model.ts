import * as z from "zod";

/** The kinds of work apps the activity recorder turns into time-entry suggestions. */
export const ACTIVITY_CATEGORIES = ["ide", "design", "video", "other"] as const;

export const activityCategorySchema = z.enum(ACTIVITY_CATEGORIES);

export type ActivityCategory = z.infer<typeof activityCategorySchema>;

/** The frontmost application the Rust backend reports: an app name, never a window title. */
export const frontmostAppSchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  identifier: z.string().trim().min(1).max(300).optional(),
});

export type FrontmostApp = z.infer<typeof frontmostAppSchema>;

/** A stretch of time spent in one recognised work app. */
export const activitySampleSchema = z.strictObject({
  app: frontmostAppSchema,
  category: activityCategorySchema,
  startedAt: z.iso.datetime({ offset: true }),
  endedAt: z.iso.datetime({ offset: true }),
});

export type ActivitySample = z.infer<typeof activitySampleSchema>;

/** A sample range long enough to propose as a time entry. */
export interface ActivitySuggestion {
  readonly id: string;
  readonly app: FrontmostApp;
  readonly category: ActivityCategory;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly durationSeconds: number;
}

interface CategoryHint {
  readonly category: ActivityCategory;
  readonly pattern: RegExp;
}

/**
 * Known IDE, design and video apps. Matching is by app name or bundle/process identifier and is
 * deliberately conservative: an unknown app stays `other` and is never stored or suggested.
 */
const CATEGORY_HINTS: readonly CategoryHint[] = [
  {
    category: "ide",
    pattern:
      /\b(android studio|aqua|clion|code|cursor|datagrip|eclipse|emacs|fleet|goland|intellij|kiro|neovim|netbeans|nvim|phpstorm|pycharm|rider|rubymine|sublime|textmate|vim|visual studio|vscode|webstorm|windsurf|xcode|zed)\b/i,
  },
  {
    category: "design",
    pattern:
      /\b(adobe xd|affinity|autodesk|blender|canva|cinema 4d|coreldraw|figma|fusion 360|gimp|illustrator|indesign|inkscape|krita|maya|penpot|photoshop|procreate|rhino|sketch|zbrush)\b/i,
  },
  {
    category: "video",
    pattern:
      /\b(after effects|avid|capcut|davinci resolve|filmora|final cut|handbrake|kdenlive|media composer|obs|openshot|premiere|resolve|shotcut|screenflow|camtasia|motion)\b/i,
  },
];

function categoryText(app: FrontmostApp): string {
  return `${app.name} ${app.identifier ?? ""}`.trim().toLowerCase();
}

/** Classifies a frontmost app by its name and identifier; unknown apps are `other`. */
export function categorizeApp(app: FrontmostApp): ActivityCategory {
  const text = categoryText(app);
  for (const hint of CATEGORY_HINTS) {
    if (hint.pattern.test(text)) return hint.category;
  }
  return "other";
}

/** True for the app categories that are work activity worth suggesting. */
export function isSuggestableCategory(category: ActivityCategory): boolean {
  return category !== "other";
}

function appIdentity(app: FrontmostApp): string {
  return `${app.name.trim().toLowerCase()}\u0000${(app.identifier ?? "").trim().toLowerCase()}`;
}

/** Two frontmost-app records describe the same app when both name and identifier match. */
export function sameApp(left: FrontmostApp, right: FrontmostApp): boolean {
  return appIdentity(left) === appIdentity(right);
}
