import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as crypto from "crypto";
import { ALLOWED_CORS_ORIGINS } from "./tokenWallet";

/**
 * verifyBetaPassword
 *
 * Lightweight Firebase callable function that validates the private beta
 * access password against a secret stored in Google Cloud Secret Manager.
 *
 * The password is NEVER exposed to the frontend bundle — the client sends
 * a plaintext attempt; this function compares it server-side and returns
 * a cryptographic verification token.
 *
 * Secret setup (one-time, before first deploy):
 *   echo -n "YOUR_BETA_PASSWORD" | gcloud secrets create BETA_WALL_PASSWORD --data-file=-
 *
 * To rotate the password:
 *   echo -n "NEW_PASSWORD" | gcloud secrets versions add BETA_WALL_PASSWORD --data-file=-
 */
export const verifyBetaPassword = onCall(
  {
    secrets: ["BETA_WALL_PASSWORD"],
    timeoutSeconds: 30,
    memory: "512MiB",
    maxInstances: 10,
    cors: ALLOWED_CORS_ORIGINS,
    enforceAppCheck: process.env.ENFORCE_APP_CHECK === "true",
  },
  async (request) => {
    const { password } = request.data as { password?: string };

    if (!password || typeof password !== "string" || password.length > 128) {
      throw new HttpsError("invalid-argument", "Missing or invalid password in request.");
    }

    const expected = process.env.BETA_WALL_PASSWORD;

    // If the secret is not yet configured in this environment (e.g. local
    // emulator without secret manager), reject all attempts rather than
    // accidentally granting open access.
    if (!expected) {
      console.error("[verifyBetaPassword] BETA_WALL_PASSWORD secret is not set.");
      throw new HttpsError("internal", "Server configuration error.");
    }

    if (password !== expected) {
      // Intentionally vague — don't leak whether the secret exists or not.
      throw new HttpsError("unauthenticated", "Invalid password.");
    }

    // Deterministic cryptographic HMAC verification token bound to the secret
    const token = crypto
      .createHmac("sha256", expected)
      .update("zcene_private_beta_access_authorized")
      .digest("hex");

    return { success: true, token };
  }
);
