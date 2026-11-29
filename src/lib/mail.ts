import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import nodemailer from "nodemailer";
import { getEnv } from "./env";

type Email = {
  to: string;
  subject: string;
  text: string;
  link?: string;
};

type QueuedDelivery = {
  fileId: string;
  dedupeKey: string;
};

async function saveLocalEmail(message: Email, delivery?: QueuedDelivery) {
  const directory = process.env.PITCHMATE_MAIL_DIR || ".pitchmate-mail";
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const filename = delivery ? `notification-${delivery.fileId}` : randomUUID();
  const target = join(directory, `${filename}.json`);
  const temporary = join(directory, `.${randomUUID()}.pending`);
  await writeFile(temporary, JSON.stringify(message), {
    flag: "wx",
    mode: 0o600,
  });
  try {
    await link(temporary, target);
  } catch (error) {
    if (
      !delivery ||
      !(error instanceof Error && "code" in error && error.code === "EEXIST")
    )
      throw error;
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

export async function sendEmail(message: Email, delivery?: QueuedDelivery) {
  const {
    SMTP_FROM: from,
    SMTP_HOST: host,
    SMTP_PORT: port = 587,
    SMTP_USER: user,
    SMTP_PASS: pass,
  } = getEnv();
  if (!host || !from || !user || !pass) {
    await saveLocalEmail(message, delivery);
    return;
  }

  const secure = port === 465;
  const transport = nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure,
    auth: { user, pass },
  });
  const messageId = delivery
    ? `<${createHash("sha256").update(delivery.dedupeKey).digest("hex")}@${from.split("@")[1]}>`
    : undefined;
  await transport.sendMail({
    from,
    to: message.to,
    subject: message.subject,
    text: message.text,
    messageId,
    signal: AbortSignal.timeout(6000),
  });
}
