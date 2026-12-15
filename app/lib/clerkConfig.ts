export function getClerkKeys() {
  if (process.env.NODE_ENV === "production") {
    return {
      publishableKey: process.env.CLERK_PUBLISHABLE_KEY,
      secretKey: process.env.CLERK_SECRET_KEY,
    };
  }

  return {
    publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    secretKey: process.env.NEXT_PUBLIC_CLERK_SECRET_KEY,
  };
}
