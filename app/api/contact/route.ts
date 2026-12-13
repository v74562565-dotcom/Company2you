import { NextResponse } from "next/server";
import { Resend } from "resend";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Invalid enquiry data." },
        { status: 400 }
      );
    }

    const limits = {
      name: 100,
      phone: 40,
      email: 254,
      area: 150,
      service: 100,
      frequency: 100,
      message: 3000,
    };

    for (const [field, limit] of Object.entries(limits)) {
      const value = body[field];

      if (value !== undefined &&
          (typeof value !== "string" || value.length > limit)) {
        return NextResponse.json(
          { error: `Invalid ${field} field.` },
          { status: 400 }
        );
      }
    }

    const clean = (value: unknown) =>
      typeof value === "string" ? value.trim() : "";

    const name = clean(body.name);
    const phone = clean(body.phone);
    const email = clean(body.email);
    const area = clean(body.area);
    const service = clean(body.service);
    const frequency = clean(body.frequency);
    const message = clean(body.message);

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please provide a valid email address." },
        { status: 400 }
      );
    }

    if (phone && (!/^[+0-9().\s-]+$/.test(phone) ||
        phone.replace(/\D/g, "").length < 7)) {
      return NextResponse.json(
        { error: "Please provide a valid phone number." },
        { status: 400 }
      );
    }

    if (!name || !phone || !email) {
      return NextResponse.json(
        { error: "Name, phone number and email address are required." },
        { status: 400 }
      );
    }

    // Verify Cloudflare Turnstile before sending an enquiry.
    const token = body.turnstileToken;

    if (typeof token !== "string" ||
        !token.trim() || token.length > 2048) {
      return NextResponse.json(
        { error: "Please complete the security verification." },
        { status: 400 }
      );
    }

    const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;

    if (!turnstileSecret) {
      console.error("TURNSTILE_SECRET_KEY is not set.");
      return NextResponse.json(
        { error: "Security verification is unavailable." },
        { status: 503 }
      );
    }

    try {
      const verificationResponse = await fetch(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            secret: turnstileSecret,
            response: token,
          }),
          signal: AbortSignal.timeout(10000),
        }
      );

      if (!verificationResponse.ok) {
        throw new Error("Turnstile verification unavailable");
      }

      const verificationResult = await verificationResponse.json();

      if (
        verificationResult.success !== true ||
        verificationResult.hostname !==
          "company2you-staging.nicolawilson.workers.dev" ||
        verificationResult.action !== "contact"
      ) {
        return NextResponse.json(
          { error: "Security verification failed. Please try again." },
          { status: 403 }
        );
      }
    } catch {
      console.error("Turnstile verification service unavailable.");
      return NextResponse.json(
        { error: "Security verification is temporarily unavailable." },
        { status: 503 }
      );
    }

    if (!process.env.RESEND_API_KEY) {
      console.error("RESEND_API_KEY is not set.");
      return NextResponse.json(
        { error: "Email service is not configured." },
        { status: 500 }
      );
    }

    const resend = new Resend(process.env.RESEND_API_KEY);

    const { data, error: sendError } = await resend.emails.send({
      from: "Company2You Website <onboarding@resend.dev>",
      to: ["company2you.uk@gmail.com"],
      replyTo: email,
      subject: `New Enquiry from ${name.replace(/[\r\n]+/g, " ")} — Company2You`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff;">
          <div style="background: #1B3878; padding: 28px 32px; border-radius: 8px 8px 0 0;">
            <h1 style="color: white; margin: 0; font-size: 20px; font-weight: 700;">
              New Enquiry — Company2You
            </h1>
            <p style="color: rgba(255,255,255,0.6); margin: 6px 0 0; font-size: 13px;">
              Received from company2you.co.uk
            </p>
          </div>

          <div style="padding: 28px 32px; background: #f9fafb; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 8px 8px;">
            <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
              <tr>
                <td style="padding: 10px 0; color: #6b7280; font-weight: 600; width: 140px; vertical-align: top;">Full Name</td>
                <td style="padding: 10px 0; color: #111827; font-weight: 500;">${escapeHtml(name)}</td>
              </tr>
              <tr style="border-top: 1px solid #e5e7eb;">
                <td style="padding: 10px 0; color: #6b7280; font-weight: 600; vertical-align: top;">Phone</td>
                <td style="padding: 10px 0; color: #111827; font-weight: 500;">
                  <a href="tel:${escapeHtml(phone.replace(/[^+0-9]/g, ""))}" style="color: #1B3878;">${escapeHtml(phone)}</a>
                </td>
              </tr>
              <tr style="border-top: 1px solid #e5e7eb;">
                <td style="padding: 10px 0; color: #6b7280; font-weight: 600; vertical-align: top;">Email</td>
                <td style="padding: 10px 0; color: #111827; font-weight: 500;">
                  <a href="mailto:${escapeHtml(encodeURIComponent(email))}" style="color: #1B3878;">${escapeHtml(email)}</a>
                </td>
              </tr>
              <tr style="border-top: 1px solid #e5e7eb;">
                <td style="padding: 10px 0; color: #6b7280; font-weight: 600; vertical-align: top;">Area</td>
                <td style="padding: 10px 0; color: #111827;">${escapeHtml(area || "Not specified")}</td>
              </tr>
              <tr style="border-top: 1px solid #e5e7eb;">
                <td style="padding: 10px 0; color: #6b7280; font-weight: 600; vertical-align: top;">Service</td>
                <td style="padding: 10px 0; color: #111827;">${escapeHtml(service || "Not specified")}</td>
              </tr>
              <tr style="border-top: 1px solid #e5e7eb;">
                <td style="padding: 10px 0; color: #6b7280; font-weight: 600; vertical-align: top;">Frequency</td>
                <td style="padding: 10px 0; color: #111827;">${escapeHtml(frequency || "Not specified")}</td>
              </tr>
            </table>

            ${
              message
                ? `
            <div style="margin-top: 20px; padding: 16px; background: white; border-left: 4px solid #F47920; border-radius: 4px;">
              <p style="margin: 0 0 8px; color: #6b7280; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">Additional Message</p>
              <p style="margin: 0; color: #111827; font-size: 14px; line-height: 1.6;">${escapeHtml(message)}</p>
            </div>`
                : ""
            }

            <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e5e7eb; text-align: center; color: #9ca3af; font-size: 12px;">
              Sent from Company2You website &mdash; company2you.co.uk
            </div>
          </div>
        </div>
      `,
    });

    if (sendError || !data?.id) {
      console.error("Resend email send failed:", sendError?.name || "Missing email ID");
      return NextResponse.json(
        { error: "Failed to send your enquiry. Please try again." },
        { status: 502 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Email send error:", error);
    return NextResponse.json(
      { error: "Failed to send your enquiry. Please try again." },
      { status: 500 }
    );
  }
}
