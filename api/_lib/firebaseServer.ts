import { cert, getApp, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { ApiRequest, ApiResponse } from './mailer.js';
import { sendJson } from './mailer.js';
import type { MeetingDocument, MeetingParticipant } from '../../src/types/meeting.js';

export class HttpError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

function normalizePrivateKey(raw: string): string {
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1);
  }
  return cleaned.replace(/\\n/g, '\n');
}

function resolveServiceAccount(): ServiceAccount {
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? '').trim();
  if (rawJson) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      throw new HttpError(500, 'Server misconfigured: FIREBASE_SERVICE_ACCOUNT_JSON is invalid JSON.');
    }

    const projectId = String(parsed.project_id ?? parsed.projectId ?? '').trim();
    const clientEmail = String(parsed.client_email ?? parsed.clientEmail ?? '').trim();
    const privateKey = normalizePrivateKey(
      String(parsed.private_key ?? parsed.privateKey ?? '')
    );

    if (!projectId || !clientEmail || !privateKey) {
      throw new HttpError(
        500,
        'Server misconfigured: FIREBASE_SERVICE_ACCOUNT_JSON is missing required credential fields.'
      );
    }

    return { projectId, clientEmail, privateKey };
  }

  const projectId = (
    process.env.FIREBASE_PROJECT_ID ??
    process.env.VITE_FIREBASE_PROJECT_ID ??
    ''
  ).trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL ?? '').trim();
  const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY ?? '');

  if (!projectId || !clientEmail || !privateKey) {
    throw new HttpError(
      500,
      'Server misconfigured: Set FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.'
    );
  }

  return { projectId, clientEmail, privateKey };
}

export function getAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }
  const serviceAccount = resolveServiceAccount();
  return initializeApp({
    credential: cert(serviceAccount),
    projectId: serviceAccount.projectId,
  });
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminFirestore(): Firestore {
  return getFirestore(getAdminApp());
}

export async function verifyFirebaseIdToken(req: ApiRequest): Promise<DecodedIdToken> {
  const authHeader = String(req.headers.authorization ?? '').trim();
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  const idToken = match?.[1]?.trim() ?? '';

  if (!idToken) {
    throw new HttpError(401, 'Unauthorized: Missing Firebase ID token.');
  }

  try {
    return await getAdminAuth().verifyIdToken(idToken);
  } catch {
    throw new HttpError(401, 'Unauthorized: Invalid or expired Firebase ID token.');
  }
}

export function isMeetingAuthorized(
  meeting: Partial<MeetingDocument>,
  decoded: DecodedIdToken
): boolean {
  const uid = decoded.uid;
  const email = (decoded.email ?? '').trim().toLowerCase();

  if (meeting.hostUid && meeting.hostUid === uid) {
    return true;
  }

  if (email && meeting.hostEmail && meeting.hostEmail.trim().toLowerCase() === email) {
    return true;
  }

  if (Array.isArray(meeting.participants)) {
    for (const entry of meeting.participants) {
      if (typeof entry === 'string') {
        if (entry === uid || (email && entry.trim().toLowerCase() === email)) {
          return true;
        }
      } else if (entry && typeof entry === 'object') {
        const participant = entry as Partial<MeetingParticipant>;
        if (participant.uid === uid) return true;
        if (email && participant.email?.trim().toLowerCase() === email) return true;
      }
    }
  }

  if (email && Array.isArray(meeting.invitedEmails)) {
    for (const invited of meeting.invitedEmails) {
      if (typeof invited === 'string' && invited.trim().toLowerCase() === email) {
        return true;
      }
    }
  }

  return false;
}

export function handleApiError(res: ApiResponse, err: unknown, label: string): void {
  if (err instanceof HttpError) {
    sendJson(res, err.statusCode, { error: err.message });
    return;
  }
  console.error(`[${label}] Unhandled error:`, err);
  sendJson(res, 500, {
    error: err instanceof Error ? err.message : `Internal error in ${label}.`,
  });
}
