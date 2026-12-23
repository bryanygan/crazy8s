import { useEffect, useState } from 'react';
import { TURNSTILE_SITE_KEY } from '../config';
import Dialog from './Dialog';
import Turnstile from './Turnstile';

// Runs one thing at a time, and keeps what went wrong
const useTask = () => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const run = async (task) => {
    setBusy(true);
    setProblem('');
    try {
      await task();
    } catch (error) {
      setProblem(error.message);
    }
    setBusy(false);
  };
  return { busy, problem, run };
};

const SignIn = ({ askForCode, signIn, onClose }) => {
  const [email, setEmail] = useState('');
  const [request, setRequest] = useState(null);
  const [code, setCode] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const { busy, problem, run } = useTask();

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      if (request) return signIn(request, code);
      try {
        setRequest(await askForCode(email, turnstileToken));
        setCode('');
        setTurnstileToken('');
      } catch (error) {
        setTurnstileReset(n => n + 1);
        throw error;
      }
    });
  };

  const waitingForCheck = !request && Boolean(TURNSTILE_SITE_KEY) && !turnstileToken;

  return (
    <Dialog title={request ? 'Check your email' : 'Sign in'} onClose={onClose}>
      <p>
        {request
          ? <>We sent a 6-digit code to <strong className="address">{email.trim()}</strong>. It can take a minute, and may land in spam.</>
          : "Keep your results on any device. We'll email you a code, so there's no password. New here? This makes your account."}
      </p>
      {!request && <p className="note">Accounts are for people aged 16 or over. <a href="/privacy" target="_blank" rel="noreferrer">How we use your data</a></p>}
      <form className="dialog-form" onSubmit={submit}>
        {request ? (
          <label key="code">
            Code
            <input value={code} onChange={(e) => setCode(e.target.value)} required autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={8} />
          </label>
        ) : (
          <label key="email">
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="email" maxLength={200} />
          </label>
        )}
        {!request && <Turnstile siteKey={TURNSTILE_SITE_KEY} onToken={setTurnstileToken} resetKey={turnstileReset} />}
        {problem && <p className="problem" role="alert">{problem}</p>}
        <button type="submit" className="button" disabled={busy || waitingForCheck}>{request ? 'Sign in' : 'Email me a code'}</button>
      </form>
      {request
        ? <button type="button" className="button button-quiet" onClick={() => setRequest(null)}>Change address or resend</button>
        : <button type="button" className="button button-quiet" onClick={onClose}>Not now</button>}
    </Dialog>
  );
};

const Profile = ({ account, refresh, signOut, remove, onClose }) => {
  const [deleting, setDeleting] = useState(false);
  const { busy, problem, run } = useTask();
  useEffect(() => { refresh(); }, [refresh]);
  const { played, won, streak, bestStreak } = account.stats;

  if (deleting) {
    return (
      <Dialog title="Delete your account?" onClose={() => setDeleting(false)}>
        <p>This removes your email address and all your results, straight away and for good.</p>
        {problem && <p className="problem" role="alert">{problem}</p>}
        <button type="button" className="button" disabled={busy} onClick={() => run(async () => { await remove(); onClose(); })}>Delete it</button>
        <button type="button" className="button button-quiet" onClick={() => setDeleting(false)}>Keep my account</button>
      </Dialog>
    );
  }
  return (
    <Dialog title="Your account" onClose={onClose}>
      <p>Signed in as <strong className="address">{account.email}</strong></p>
      <dl className="stats">
        {[['Played', played], ['Won', won], ['Wins in a row', streak], ['Best run', bestStreak]].map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <p className="note">“Play now” games with at least one other person count. Games against only bots, or with friends, don't.</p>
      {problem && <p className="problem" role="alert">{problem}</p>}
      <button type="button" className="button" onClick={onClose}>Done</button>
      <div className="side-by-side">
        <button type="button" className="button button-quiet" disabled={busy} onClick={() => run(async () => { await signOut(); onClose(); })}>Sign out</button>
        <button type="button" className="button button-quiet" onClick={() => setDeleting(true)}>Delete account</button>
      </div>
    </Dialog>
  );
};

const Account = ({ account, onClose }) => (account.account
  ? <Profile {...account} onClose={onClose} />
  : <SignIn {...account} onClose={onClose} />);

export default Account;
