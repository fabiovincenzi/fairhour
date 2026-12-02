"use server";

import { UserProfiles, userProfilePatchSchema } from "@fairhour/db";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { localeCookieName, preferenceCookieMaxAge, timeZoneCookieName } from "@/i18n/config";
import { signInPath } from "@/lib/auth/paths";
import { getSignedInUser } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";

export interface AccountFormState {
  readonly status: "idle" | "saved" | "invalid";
}

const accountSchema = userProfilePatchSchema.required();

/**
 * Save the signed-in user's name, locale and time zone. The user id always comes from the session,
 * never from the form. The locale and time zone are also written to the preference cookies, so the
 * interface follows immediately.
 */
export async function updateAccount(
  _previous: AccountFormState,
  formData: FormData,
): Promise<AccountFormState> {
  const user = await getSignedInUser();
  if (user === null) redirect(signInPath);

  const parsed = accountSchema.safeParse({
    name: formData.get("name"),
    locale: formData.get("locale"),
    timeZone: formData.get("timeZone"),
  });
  if (!parsed.success) return { status: "invalid" };

  const profile = await new UserProfiles(getDatabase().db).update(user.id, parsed.data);

  const cookieStore = await cookies();
  const options = {
    path: "/",
    maxAge: preferenceCookieMaxAge,
    sameSite: "lax" as const,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  };
  cookieStore.set(localeCookieName, profile.locale, options);
  cookieStore.set(timeZoneCookieName, profile.timeZone, options);
  revalidatePath("/", "layout");
  return { status: "saved" };
}
