import { NextResponse } from "next/server";

const SUPPORT_EMAIL = "support@thisorthat.pratyushworks.tech";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    email?: string;
    subject?: string;
    message?: string;
  } | null;

  const email = body?.email?.trim() || "";
  const subject = body?.subject?.trim() || "";
  const message = body?.message?.trim() || "";

  if (!EMAIL_RE.test(email) || email.length > 160) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (subject.length < 3 || subject.length > 120) {
    return NextResponse.json({ error: "Subject must be between 3 and 120 characters." }, { status: 400 });
  }
  if (message.length < 10 || message.length > 2000) {
    return NextResponse.json({ error: "Your concern must be between 10 and 2000 characters." }, { status: 400 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Contact service is not configured right now." }, { status: 503 });
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `This or That Support <${SUPPORT_EMAIL}>`,
        to: [SUPPORT_EMAIL],
        reply_to: email,
        subject: `[This or That] ${subject}`,
        text: `From: ${email}\nSubject: ${subject}\n\n${message}`,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("Resend contact failed:", res.status, errText);
      return NextResponse.json({ error: "Could not send your message right now." }, { status: 502 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Contact send failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not send your message right now." }, { status: 503 });
  }
}
