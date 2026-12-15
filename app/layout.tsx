import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { getClerkKeys } from "./lib/clerkConfig";
import "./globals.css";

export const metadata: Metadata = {
  title: "This or That — What’s your take?",
  description: "Four questions. Two sides. Endless conversations. Vote, debate, settle.",
  applicationName: "This or That",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
  keywords: ["polls", "debates", "opinions", "community"],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { publishableKey } = getClerkKeys();
  return (
    <ClerkProvider publishableKey={publishableKey}>
      <html lang="en"><body>{children}</body></html>
    </ClerkProvider>
  );
}
