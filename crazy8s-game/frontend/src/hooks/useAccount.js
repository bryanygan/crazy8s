import { useCallback, useEffect, useState } from 'react';
import { SERVER_URL } from '../config';
import { saveName, savedName } from '../utils/guest';
import { claim, kept, session } from '../utils/session';

const OFFLINE = "We couldn't reach the server. Check your connection and try again.";

// Fails with a message that can be shown to the player as it is
const call = async (method, path, body) => {
  const token = session.get();
  let response;
  try {
    response = await fetch(`${SERVER_URL}/api/account${path}`, {
      method,
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body)
    });
  } catch (error) {
    throw new Error(OFFLINE);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || OFFLINE), { status: response.status });
  return data;
};

// `available` is false while the server has accounts switched off
export const useAccount = ({ available, send }) => {
  const [account, setAccount] = useState(null);
  const [keptClaim, setKeptClaim] = useState(kept.get); // the guest game that signing in saved

  const forget = useCallback(() => {
    session.clear();
    kept.clear();
    setKeptClaim(null);
    setAccount(null);
    send('signOut');
  }, [send]);

  const refresh = useCallback(async () => {
    if (!session.get()) return;
    try {
      setAccount(await call('GET', ''));
    } catch (error) {
      if (error.status === 401) forget(); // otherwise it may well work next time
    }
  }, [forget]);

  useEffect(() => {
    if (available) refresh();
  }, [available, refresh]);

  const askForCode = useCallback(async (email, turnstileToken) => (
    await call('POST', '/code', turnstileToken ? { email, turnstileToken } : { email })
  ).request, []);

  const signIn = useCallback(async (request, code) => {
    const lastGame = claim.get();
    const result = await call('POST', '/session', { request, code, name: savedName(), claim: lastGame ?? undefined });
    if (result.kept) {
      kept.set(lastGame);
      setKeptClaim(lastGame);
    }
    session.set(result.token);
    claim.clear();
    if (!savedName()) saveName(result.account.name);
    setAccount(result.account);
    send('signIn', { session: result.token });
  }, [send]);

  const signOut = useCallback(async () => {
    await call('DELETE', '/session').catch((error) => { if (error.status !== 401) throw error; });
    forget();
  }, [forget]);

  const remove = useCallback(async () => {
    await call('DELETE', '');
    forget();
  }, [forget]);

  return { available, account, keptClaim, refresh, askForCode, signIn, signOut, remove };
};
