import { clerkMiddleware } from '@clerk/nextjs/server';
import { getClerkKeys } from './app/lib/clerkConfig';

const { publishableKey, secretKey } = getClerkKeys();

export default clerkMiddleware(
  () => {},
  process.env.CLERK_ENCRYPTION_KEY ? { publishableKey, secretKey } : { publishableKey },
);

export const config = {
    matcher: [
        // Skip Next.js internals and all static files, unless found in search params
        '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
        // Always run for Clerk's auto-proxy path
        '/__clerk/:path*',
        // Always run for API routes
        '/(api|trpc)(.*)',
    ],
};