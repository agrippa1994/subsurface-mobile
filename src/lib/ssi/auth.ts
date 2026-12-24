// AI-generated (Claude)
// SSI sign-in, and the keychain the credentials and session token live in.
//
// Why the password is kept at all: SSI issues a token with no refresh
// mechanism and no expiry it tells us about, and the only signal that one has
// gone stale is a request coming back refused. Keeping the credentials lets
// `withToken` sign in again and retry once, so a dive sync does not fail with
// "sign in again" in the middle of a boat trip. Signing out erases both.

import { keychain } from '../keychain';
import { serialQueue } from '../serial';

import { normalizeCredentials, validateCredentials, type SsiCredentials } from '@/models/ssi/credentials';
import { createSsiClient, ssiData, SsiApiError } from './api';
import { t } from '@/i18n';

const CREDENTIALS_KEY = 'ssi-credentials';
const TOKEN_KEY = 'ssi-token';

export type SsiAccount = {
  email: string;
  /** Whether a session token is on hand. False means the next call signs in. */
  hasToken: boolean;
};

type Session = SsiCredentials & { version: 1; token: string | null };
const serialized = serialQueue();
let generation = 0;
let accountRequest = 0;
let refreshing: { generation: number; promise: Promise<string> } | undefined;

async function store(session: Session) {
  await keychain.write(CREDENTIALS_KEY, JSON.stringify(session));
}

async function readSession(): Promise<Session | null> {
  const raw = await keychain.read(CREDENTIALS_KEY);
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    // Only malformed JSON is treated as absent. Keychain access errors propagate.
    return null;
  }
  if (!data || typeof data !== 'object' ||
      !('email' in data) || typeof data.email !== 'string' ||
      !('password' in data) || typeof data.password !== 'string') return null;
  const { email, password } = data;
  if (!validateCredentials({ email, password }).ok) return null;
  if ('version' in data) {
    if (data.version !== 1 || !('token' in data)) return null;
    const token = data.token;
    if (token !== null && typeof token !== 'string') return null;
    return { email, password, version: 1, token: token || null };
  }
  if ('token' in data) return null;
  const token = await keychain.read(TOKEN_KEY);
  const session: Session = { email, password, version: 1, token };
  await store(session);
  await keychain.remove(TOKEN_KEY);
  return session;
}

export async function readAccount(): Promise<SsiAccount | null> {
  const session = await serialized(readSession);
  return session && { email: session.email, hasToken: !!session.token };
}

/** Exchanges credentials for a session token. Does not store anything. */
export async function authenticate(credentials: SsiCredentials): Promise<string> {
  const { email, password } = normalizeCredentials(credentials);
  const response = await ssiData(
    createSsiClient().authenticate({ l: email, p: password })
  );

  if (typeof response.token !== 'string' || response.token === '') {
    throw new SsiApiError(t('errors.ssi.noToken'), false);
  }

  return response.token;
}

/**
 * Signs in and remembers the account. Nothing is written until SSI has accepted
 * the credentials, so a failed attempt cannot leave a wrong password behind for
 * `withToken` to keep retrying with.
 */
export async function signIn(credentials: SsiCredentials): Promise<SsiAccount> {
  const request = ++accountRequest;
  const normalized = normalizeCredentials(credentials);
  const token = await authenticate(normalized);

  return serialized(async () => {
    if (request !== accountRequest) throw new NotSignedInError();
    await store({ ...normalized, version: 1, token });
    generation++;
    await keychain.remove(TOKEN_KEY).catch(() => undefined);
    return { email: normalized.email, hasToken: true };
  });
}

export async function signOut(): Promise<void> {
  accountRequest++;
  return serialized(async () => {
    generation++;
    await keychain.remove(TOKEN_KEY);
    await keychain.remove(CREDENTIALS_KEY);
  });
}

/** Thrown instead of calling SSI when there is no account to call it with. */
export class NotSignedInError extends Error {
  constructor() {
    super(t('errors.ssi.signInFirst'));
    this.name = 'NotSignedInError';
  }
}

/**
 * Runs an authenticated call, once with the stored token and, if SSI says that
 * token is no good, once more with a freshly minted one. Only a refusal SSI
 * attributes to authentication is retried - a rejected payload would fail the
 * same way the second time.
 */
export async function withToken<T>(call: (token: string) => Promise<T>): Promise<T> {
  const { session, epoch } = await serialized(async () => ({ session: await readSession(), epoch: generation }));
  if (!session) throw new NotSignedInError();
  if (session.token) {
    try {
      return await call(session.token);
    } catch (caught) {
      if (!(caught instanceof SsiApiError) || !caught.unauthenticated) throw caught;
    }
  }

  if (epoch !== generation) throw new NotSignedInError();
  if (refreshing?.generation !== epoch) {
    const promise = refresh(session, epoch).finally(() => {
      if (refreshing?.generation === epoch) refreshing = undefined;
    });
    refreshing = { generation: epoch, promise };
  }
  const token = await refreshing.promise;
  if (epoch !== generation) throw new NotSignedInError();
  return call(token);
}

async function refresh(session: Session, epoch: number) {
  const current = await serialized(readSession);
  if (!current || generation !== epoch) throw new NotSignedInError();
  if (current.token && current.token !== session.token) return current.token;
  const token = await authenticate(session);
  return serialized(async () => {
    if (generation !== epoch) throw new NotSignedInError();
    await store({ ...session, token });
    return token;
  });
}
