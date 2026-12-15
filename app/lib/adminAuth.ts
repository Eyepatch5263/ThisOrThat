import { currentUser } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const ADMIN_EMAIL = "pratyushpragyey@gmail.com";

/** Verify that the request is from the authorized admin Clerk user. */
export async function requireAdmin() {
  const user = await currentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "Sign in required." }, { status: 401 }) };
  }
  const hasVerifiedAdminEmail = user.emailAddresses.some(
    (entry) =>
      entry.emailAddress.toLowerCase() === ADMIN_EMAIL &&
      entry.verification?.status === "verified",
  );
  if (!hasVerifiedAdminEmail) {
    return { error: NextResponse.json({ error: "Admin access required." }, { status: 403 }) };
  }
  return { userId: user.id };
}
