import { onDocumentCreated } from "firebase-functions/v2/firestore";

export interface CurationFailureAlertPayload {
  eventId?: string | null;
  source?: string | null;
  uid?: string | null;
  userEmail?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  seedArtists?: string | null;
  failedArtist?: string | null;
  preservedScenes?: string | null;
  technicalDetail?: string | null;
  jobId?: string | null;
  curationSessionId?: string | null;
  sceneId?: string | null;
  tokensRefunded?: number | null;
  isFullRefund?: boolean | null;
  reason?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  sunkTotalTokens?: number | null;
  sunkCostUsd?: number | null;
  occurredAtMs?: number | null;
}

const escapeHtml = (raw: string): string =>
  String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export function buildAdminFailureAlertEmail(data: CurationFailureAlertPayload): {
  subject: string;
  text: string;
  html: string;
} {
  const errorCode = String(data.errorCode || data.source || "CURATION_ERROR").trim();
  const seedDisplay = String(data.seedArtists || data.projectName || "Unknown seed").trim();
  const failedArtistDisplay = String(data.failedArtist || "").trim() || seedDisplay;
  const preservedScenesDisplay = String(data.preservedScenes || "").trim() || "None";
  const technicalDetailDisplay = String(data.technicalDetail || "").trim().slice(0, 500) || "None";
  const userDisplay = String(data.userEmail || data.uid || "Unknown user").trim();
  const projectName = String(data.projectName || "Untitled project").trim();
  const projectId = String(data.projectId || "none").trim();
  const jobId = String(data.jobId || "none").trim();
  const sceneId = String(data.sceneId || "scene-1").trim();
  const source = String(data.source || "column3_worker_error").trim();
  const tokensRefunded = Math.max(0, Number(data.tokensRefunded) || 0);
  const refundKind = data.isFullRefund
    ? "Full session refund"
    : tokensRefunded === 0
      ? "0T bundled Bridge (no charge)"
      : "Partial refund";
  const sunkCostUsd = Number(data.sunkCostUsd || 0).toFixed(4);
  const sunkTotalTokens = Math.max(0, Number(data.sunkTotalTokens) || 0);
  const reason = String(data.reason || "Curation Failure").trim();
  const errorMessage = String(data.errorMessage || "No translated error message recorded.").trim();
  const occurredIso = new Date(
    typeof data.occurredAtMs === "number" && Number.isFinite(data.occurredAtMs)
      ? data.occurredAtMs
      : Date.now()
  ).toISOString();

  const subject = `[Zcene Alert] ${errorCode}: ${seedDisplay} (+${tokensRefunded}T refunded, $${sunkCostUsd} sunk)`;

  const text = [
    `Zcene Curation Failure & Auto-Refund Alert`,
    ``,
    `Error Code: ${errorCode}`,
    `Source: ${source}`,
    `Occurred At (UTC): ${occurredIso}`,
    `User: ${userDisplay} (uid: ${data.uid || "unknown"})`,
    `Seed Artists: ${seedDisplay}`,
    `Failed Artist: ${failedArtistDisplay}`,
    `Preserved Scenes: ${preservedScenesDisplay}`,
    `Project: ${projectName} (projectId: ${projectId})`,
    `Scene / Job: ${sceneId} / ${jobId}`,
    `Refund: +${tokensRefunded}T (${refundKind})`,
    `Sunk AI Compute: $${sunkCostUsd} USD (${sunkTotalTokens.toLocaleString()} tokens)`,
    `Reason: ${reason}`,
    `Technical Detail: ${technicalDetailDisplay}`,
    `User Message: ${errorMessage}`,
    ``,
    `Inspect Admin Ledger: https://zcene.online/analytics`,
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #18181b; max-width: 620px; margin: 0 auto; padding: 20px;">
      <h2 style="margin: 0 0 12px; color: #b91c1c;">Zcene Curation Failure Alert</h2>
      <p style="margin: 0 0 16px; color: #3f3f46; font-size: 14px;">
        A curation failed and triggered an automatic refund. Details below:
      </p>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px; border: 1px solid #e4e4e7;">
        <tbody>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">Error Code</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7; font-family: monospace;">${escapeHtml(errorCode)}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">Source</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7;">${escapeHtml(source)}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">UTC Timestamp</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7;">${escapeHtml(occurredIso)}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">User</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7;">${escapeHtml(userDisplay)} (${escapeHtml(String(data.uid || "unknown"))})</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">Seed Artists</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7; font-weight: 600;">${escapeHtml(seedDisplay)}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">Failed Artist</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7; font-weight: 600; color: #b91c1c;">${escapeHtml(failedArtistDisplay)}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">Preserved Scenes</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7;">${escapeHtml(preservedScenesDisplay)}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">Project / Scene / Job</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7;">${escapeHtml(projectName)} (${escapeHtml(projectId)}) / ${escapeHtml(sceneId)} / ${escapeHtml(jobId)}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">Refund</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7; color: #047857; font-weight: 600;">+${tokensRefunded}T (${escapeHtml(refundKind)})</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">Sunk Compute</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7; color: #be123c; font-weight: 600;">$${sunkCostUsd} USD (${sunkTotalTokens.toLocaleString()} tokens)</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">Reason</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7;">${escapeHtml(reason)}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa; border-bottom: 1px solid #e4e4e7;">Technical Detail</td><td style="padding: 8px 12px; border-bottom: 1px solid #e4e4e7; font-family: monospace; font-size: 12px; word-break: break-word;">${escapeHtml(technicalDetailDisplay)}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; background: #fafafa;">User Message</td><td style="padding: 8px 12px;">${escapeHtml(errorMessage)}</td></tr>
        </tbody>
      </table>
      <p style="margin: 16px 0 0; font-size: 13px;">
        <a href="https://zcene.online/analytics" style="color: #18181b; font-weight: 600;">Open Admin Discovery Ledger</a>
      </p>
    </div>
  `.trim();

  return { subject, text, html };
}

export async function sendAdminCurationFailureAlert(
  data: CurationFailureAlertPayload,
  options?: {
    apiKey?: string;
    toEmail?: string;
    fromEmail?: string;
    fetchFn?: typeof fetch;
  }
): Promise<{ sent: boolean; reason?: string; status?: number }> {
  const apiKey = (options?.apiKey ?? process.env.RESEND_API_KEY ?? "").trim();
  const toEmail = (options?.toEmail ?? process.env.ADMIN_ALERT_EMAIL ?? "").trim();
  const fromEmail = (options?.fromEmail ?? process.env.RESEND_FROM_EMAIL ?? "Zcene Alerts <onboarding@resend.dev>").trim();
  const fetchImpl = options?.fetchFn ?? fetch;

  if (!apiKey) {
    console.warn("[AdminFailureAlert] RESEND_API_KEY not configured; skipping email alert (fail-open).");
    return { sent: false, reason: "missing_api_key" };
  }
  if (!toEmail) {
    console.warn("[AdminFailureAlert] ADMIN_ALERT_EMAIL not configured; skipping email alert (fail-open).");
    return { sent: false, reason: "missing_recipient" };
  }

  const email = buildAdminFailureAlertEmail(data);

  try {
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject: email.subject,
        text: email.text,
        html: email.html,
      }),
    });

    if (!res.ok) {
      console.warn(`[AdminFailureAlert] Resend API returned HTTP ${res.status}; ignoring without retry.`);
      return { sent: false, reason: "http_error", status: res.status };
    }
    return { sent: true, status: res.status };
  } catch (err: any) {
    console.warn("[AdminFailureAlert] Failed sending failure email (fail-open):", err?.message || err);
    return { sent: false, reason: "network_error" };
  }
}

export const notifyAdminOnCurationFailure = onDocumentCreated(
  {
    document: "adminLedger/system/curationFailures/{eventId}",
    secrets: ["RESEND_API_KEY"],
    memory: "256MiB",
    maxInstances: 5,
    timeoutSeconds: 30,
    retry: false,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const data = (snap.data() || {}) as CurationFailureAlertPayload;
    await sendAdminCurationFailureAlert(data);
  }
);
