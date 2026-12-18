import type {
  H5CensusRecoverVerifyResult,
  H5CensusSessionDto,
  MpCensusAvatarUploadResult,
  MpCensusMySubmissionDto,
  MpCensusSubmissionReceipt,
  MpCensusSubmitInput,
  MpCensusTaskPublicSummary,
  SmsSendResult,
} from '@yunpu/shared';
import { contractRequest } from '@/lib/contract-client';

const STORAGE_SUBMITTER_TOKEN_KEY = 'yunpu:h5_census_submitter_token';
const STORAGE_MP_TOKEN_KEY = 'yunpu:h5_census_mp_token';
const STORAGE_MP_EXPIRES_KEY = 'yunpu:h5_census_mp_expires_at';

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 隐私模式下忽略 localStorage 写入失败，仅保留内存会话
  }
}

export function saveRecoveredH5Token(session: H5CensusRecoverVerifyResult): void {
  if (session.submitterToken) {
    writeStorage(STORAGE_SUBMITTER_TOKEN_KEY, session.submitterToken);
  }
  writeStorage(STORAGE_MP_TOKEN_KEY, session.mpToken);
  writeStorage(STORAGE_MP_EXPIRES_KEY, session.expiresAt);
}

export async function ensureH5CensusToken(): Promise<string> {
  const cachedToken = readStorage(STORAGE_MP_TOKEN_KEY);
  const cachedExpires = readStorage(STORAGE_MP_EXPIRES_KEY);
  if (cachedToken && cachedExpires) {
    const expMs = Date.parse(cachedExpires);
    if (!Number.isNaN(expMs) && expMs > Date.now() + 5 * 60 * 1000) {
      return cachedToken;
    }
  }

  const submitterToken = readStorage(STORAGE_SUBMITTER_TOKEN_KEY) ?? undefined;
  const session: H5CensusSessionDto = await contractRequest(
    'POST',
    '/api/v1/census/h5/session',
    {
      body: submitterToken ? { submitterToken } : {},
    },
  );

  writeStorage(STORAGE_SUBMITTER_TOKEN_KEY, session.submitterToken);
  writeStorage(STORAGE_MP_TOKEN_KEY, session.mpToken);
  writeStorage(STORAGE_MP_EXPIRES_KEY, session.expiresAt);
  return session.mpToken;
}

export async function inspectH5CensusTask(
  code: string,
  passcode?: string,
): Promise<MpCensusTaskPublicSummary> {
  const res = await contractRequest('POST', '/api/v1/census/mp/inspect', {
    body: passcode ? { code, passcode } : { code },
  });
  return res.task;
}

export async function submitH5Household(
  input: MpCensusSubmitInput,
): Promise<MpCensusSubmissionReceipt> {
  const res = await contractRequest('POST', '/api/v1/census/mp/submissions', {
    body: input,
  });
  return res.submission;
}

export async function listMyH5Submissions(
  mpToken: string,
  code?: string,
): Promise<MpCensusMySubmissionDto[]> {
  const res = await contractRequest('POST', '/api/v1/census/mp/my-submissions', {
    body: code ? { mpToken, code } : { mpToken },
  });
  return res.submissions;
}

export async function updateMyH5Submission(input: {
  mpToken: string;
  submissionId: string;
  passcode?: string;
  submitterPhone?: string | null;
  household: MpCensusSubmitInput['household'];
}): Promise<MpCensusSubmissionReceipt> {
  const res = await contractRequest(
    'POST',
    '/api/v1/census/mp/my-submissions/update',
    {
      body: input,
    },
  );
  return res.submission;
}

export async function withdrawMyH5Submission(
  mpToken: string,
  submissionId: string,
): Promise<void> {
  await contractRequest('POST', '/api/v1/census/mp/my-submissions/withdraw', {
    body: { mpToken, submissionId },
  });
}

function parseDataUrl(dataUrl: string): { contentType: string; dataBase64: string } {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('图片格式不受支持，请重新选择图片');
  }
  return { contentType: match[1], dataBase64: match[2] };
}

export async function uploadH5CensusAvatar(input: {
  mpToken: string;
  code: string;
  passcode?: string;
  dataUrl: string;
}): Promise<MpCensusAvatarUploadResult> {
  const { contentType, dataBase64 } = parseDataUrl(input.dataUrl);
  const res = await contractRequest('POST', '/api/v1/census/mp/avatar-upload', {
    body: {
      mpToken: input.mpToken,
      code: input.code,
      passcode: input.passcode,
      contentType,
      dataBase64,
    },
  });
  return res.avatar;
}

export async function sendH5RecoverSmsCode(phone: string): Promise<SmsSendResult> {
  return contractRequest('POST', '/api/v1/census/h5/recover/send-code', {
    body: { phone },
  });
}

export async function verifyH5RecoverSmsCode(
  phone: string,
  code: string,
): Promise<H5CensusRecoverVerifyResult> {
  const session = await contractRequest('POST', '/api/v1/census/h5/recover/verify', {
    body: { phone, code },
  });
  saveRecoveredH5Token(session);
  return session;
}
