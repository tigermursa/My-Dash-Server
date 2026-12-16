/**
 * Discord webhook notifications for the public portfolio.
 * URL comes from env PORTFOLIO_DISCORD_WEBHOOK_URL (server-only, never
 * logged or returned). Unset/invalid -> silently skip (warn once).
 *
 * Delivery model: callers AWAIT these helpers (inside try/catch) BEFORE
 * sending their HTTP response. Vercel serverless freezes the instance as
 * soon as the handler resolves, so any unawaited ("fire-and-forget")
 * fetch can be killed mid-flight (real prod bug, 2026-12-16: webhook set,
 * API returned 200, no Discord message). A ~0.3–0.8s contact latency is
 * acceptable; reliability wins. Errors are caught here and logged
 * without the URL, so a Discord failure never breaks the API.
 */

let warnedMissing = false;
let loggedPresence = false;

/** Discord embed limits (https://discord.com/developers/docs/resources/message) */
const LIMITS = {
  title: 256,
  fieldName: 256,
  fieldValue: 1024,
  footer: 2048,
  description: 4096,
} as const;

const clip = (value: string, max: number): string =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

const getWebhookUrl = (): string | null => {
  if (!loggedPresence) {
    loggedPresence = true;
    console.info(
      `[portfolio-webhook] PORTFOLIO_DISCORD_WEBHOOK_URL is ${
        process.env.PORTFOLIO_DISCORD_WEBHOOK_URL?.trim() ? 'SET' : 'MISSING'
      }`,
    );
  }
  // Strip whitespace and accidental wrapping quotes from the env value.
  const raw = process.env.PORTFOLIO_DISCORD_WEBHOOK_URL?.trim().replace(
    /^["']|["']$/g,
    '',
  );
  if (!raw) {
    if (!warnedMissing) {
      warnedMissing = true;
      console.warn(
        '[portfolio-webhook] PORTFOLIO_DISCORD_WEBHOOK_URL not set — skipping Discord notifications',
      );
    }
    return null;
  }
  return raw;
};

const WEBHOOK_TIMEOUT_MS = 3000;

const postEmbed = async (embed: Record<string, unknown>): Promise<void> => {
  const url = getWebhookUrl();
  if (!url) return;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        // Plain-text fallback so notification previews always show content.
        content: String(embed.title ?? 'MY DASH portfolio'),
        embeds: [embed],
      }),
      // Hard 3s cap: the request is awaited, so it must never hang.
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      console.error(
        `[portfolio-webhook] Discord responded ${response.status}: ${text.slice(0, 300)}`,
      );
    }
  } catch (err) {
    console.error('[portfolio-webhook] failed:', (err as Error)?.message);
  }
};

/** Field values must be non-empty strings within Discord's limit. */
const field = (name: string, value: string) => ({
  name: clip(name, LIMITS.fieldName),
  value: clip(value.trim(), LIMITS.fieldValue) || '—',
  inline: false,
});

/** Optional field: omitted entirely when the value is empty/whitespace. */
const optionalField = (name: string, value: string | undefined | null) => {
  const trimmed = (value ?? '').trim();
  return trimmed ? [field(name, trimmed)] : [];
};

export interface NewVisitorNotify {
  totalVisitors: number;
  todayVisitors: number;
  referrer: string;
  userAgent: string;
}

export const notifyNewVisitor = (info: NewVisitorNotify): Promise<void> =>
  postEmbed({
    title: 'New Portfolio Visitor',
    color: 0x5865f2,
    timestamp: new Date().toISOString(),
    fields: [
      field('Total unique visitors', String(info.totalVisitors)),
      field('Visitors today (Asia/Dhaka)', String(info.todayVisitors)),
      field('Referrer', info.referrer || 'direct'),
      field('User agent', info.userAgent.slice(0, 200) || '—'),
    ],
  });

export interface NewMessageNotify {
  name: string;
  email: string;
  subject: string;
  message: string;
}

export const notifyNewMessage = (msg: NewMessageNotify): Promise<void> =>
  postEmbed({
    title: 'New Contact Message',
    color: 0x57f287,
    timestamp: new Date().toISOString(),
    fields: [
      field('Name', msg.name),
      // email/subject are optional now: never send an empty value.
      ...optionalField('Email', msg.email),
      ...optionalField('Subject', msg.subject),
      field('Message', msg.message.slice(0, 1000)),
    ],
  });
