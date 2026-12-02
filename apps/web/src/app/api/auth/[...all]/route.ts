import { getAuth } from "@/lib/auth/server";

// Sign-in, OAuth callbacks, magic-link verification and sign-out: never cached or prerendered.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function handler(request: Request): Promise<Response> {
  return getAuth().handler(request);
}

export { handler as GET, handler as POST };
