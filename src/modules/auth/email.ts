import { getEnv } from "@/lib/env";
import { sendEmail } from "@/lib/mail";
import { after } from "next/server";

export type AccountEmail = {
  email: string;
  raw: string;
  kind: "reset" | "verify";
};

export function accountEmailLink({ raw, kind }: AccountEmail) {
  return new URL(
    `/${kind === "reset" ? "reset-password" : "verify-email"}#token=${raw}`,
    getEnv().APP_URL,
  ).href;
}

async function sendAccountEmail(message: AccountEmail) {
  const link = accountEmailLink(message);
  const subject =
    message.kind === "reset"
      ? "Reset your PitchMate password"
      : "Verify your PitchMate email";
  const text = `${subject}\n\n${link}\n\nIf you did not request this, you can ignore this message.`;
  await sendEmail({ to: message.email, subject, link, text });
}

export function deliverAfterResponse(message: AccountEmail | undefined) {
  if (!message) return;
  after(async () => {
    try {
      await sendAccountEmail(message);
    } catch {
      console.error("PitchMate account email delivery failed", {
        kind: message.kind,
      });
    }
  });
}
