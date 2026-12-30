import crypto from 'node:crypto';
import {
  getAdminFirestore,
  handleApiError,
  HttpError,
  verifyFirebaseIdToken,
} from './_lib/firebaseServer.js';
import {
  readJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/mailer.js';

const DEFAULT_TOKEN_TTL_SECONDS = 7200;
const IV_CHARSET = '0123456789abcdefghijklmnopqrstuvwxyz';

function makeRandomAsciiIv(length = 16): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += IV_CHARSET[bytes[i] % IV_CHARSET.length];
  }
  return out;
}

function getAesAlgorithm(keyBytesLength: number): 'aes-128-cbc' | 'aes-192-cbc' | 'aes-256-cbc' {
  switch (keyBytesLength) {
    case 16:
      return 'aes-128-cbc';
    case 24:
      return 'aes-192-cbc';
    case 32:
      return 'aes-256-cbc';
    default:
      throw new HttpError(
        500,
        'Server misconfigured: ZEGO_SERVER_SECRET must be 16, 24, or 32 bytes in UTF-8 length.'
      );
  }
}

export function generateZegoToken04(params: {
  appId: number;
  userId: string;
  serverSecret: string;
  effectiveTimeInSeconds?: number;
  payload?: string;
}): string {
  const {
    appId,
    userId,
    serverSecret,
    effectiveTimeInSeconds = DEFAULT_TOKEN_TTL_SECONDS,
    payload = '',
  } = params;

  if (!Number.isInteger(appId) || appId <= 0) {
    throw new HttpError(500, 'Server misconfigured: ZEGO_APP_ID must be a positive integer.');
  }
  if (!userId) {
    throw new HttpError(400, 'Missing required field: userId.');
  }
  if (!serverSecret) {
    throw new HttpError(500, 'Server misconfigured: ZEGO_SERVER_SECRET is missing.');
  }

  const secretBuf = Buffer.from(serverSecret, 'utf8');
  const algorithm = getAesAlgorithm(secretBuf.length);

  const createTime = Math.floor(Date.now() / 1000);
  const expireTime = createTime + Math.max(60, Math.floor(effectiveTimeInSeconds));
  const nonce = crypto.randomInt(-2147483648, 2147483647);

  const tokenInfo = {
    app_id: appId,
    user_id: userId,
    nonce,
    ctime: createTime,
    expire: expireTime,
    payload,
  };

  const plainText = JSON.stringify(tokenInfo);
  const ivStr = makeRandomAsciiIv(16);
  const ivBuf = Buffer.from(ivStr, 'utf8');

  const cipher = crypto.createCipheriv(algorithm, secretBuf, ivBuf);
  const encryptedBuf = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);

  const b1 = Buffer.allocUnsafe(8);
  b1.writeBigInt64BE(BigInt(expireTime), 0);

  const b2 = Buffer.allocUnsafe(2);
  b2.writeUInt16BE(ivBuf.length, 0);

  const b3 = Buffer.allocUnsafe(2);
  b3.writeUInt16BE(encryptedBuf.length, 0);

  const packed = Buffer.concat([b1, b2, ivBuf, b3, encryptedBuf]);
  return `04${packed.toString('base64')}`;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const decoded = await verifyFirebaseIdToken(req);

    const body = await readJsonBody<{
      roomId?: string;
      userId?: string;
      userName?: string;
    }>(req);

    const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
    if (!roomId || roomId.length > 128) {
      throw new HttpError(400, 'Missing or invalid field: roomId.');
    }

    const requestedUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
    if (requestedUserId && requestedUserId !== decoded.uid) {
      throw new HttpError(403, 'Forbidden: userId does not match authenticated user.');
    }

    const meetingSnap = await getAdminFirestore().collection('meetings').doc(roomId).get();
    if (!meetingSnap.exists) {
      throw new HttpError(404, `Meeting room "${roomId}" not found.`);
    }

    const rawAppId = (process.env.ZEGO_APP_ID ?? process.env.VITE_ZEGO_APP_ID ?? '').trim();
    const appId = Number(rawAppId);
    const serverSecret = (process.env.ZEGO_SERVER_SECRET ?? '').trim();

    if (!rawAppId || !Number.isInteger(appId) || appId <= 0) {
      throw new HttpError(500, 'Server misconfigured: ZEGO_APP_ID is missing or invalid.');
    }
    if (!serverSecret) {
      throw new HttpError(500, 'Server misconfigured: ZEGO_SERVER_SECRET is missing.');
    }

    const verifiedUserId = decoded.uid;
    const verifiedUserName =
      (typeof body.userName === 'string' ? body.userName.trim() : '') ||
      decoded.name ||
      decoded.email ||
      'Participant';

    const tokenPayload = JSON.stringify({
      room_id: roomId,
      privilege: {
        1: 1, // Room login
        2: 1, // Stream publish
      },
      stream_id_list: null,
    });

    const token = generateZegoToken04({
      appId,
      userId: verifiedUserId,
      serverSecret,
      effectiveTimeInSeconds: DEFAULT_TOKEN_TTL_SECONDS,
      payload: tokenPayload,
    });

    sendJson(res, 200, {
      ok: true,
      token,
      appId,
      roomId,
      userId: verifiedUserId,
      userName: verifiedUserName,
    });
  } catch (err) {
    handleApiError(res, err, 'api/zego-token');
  }
}
