import { useEffect } from 'react';

// Update this date with every change, and keep the facts in step with the
// backend: accounts/accounts.js (what is stored and for how long),
// realtime/gameServer.js (what is logged) and scripts/backup.js.
const UPDATED = '22 December 2026';
const CONTACT = 'privacy@crazy8s.me';
const mail = <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;

const Privacy = () => {
  useEffect(() => { document.title = "Privacy | Crazy 8's"; }, []);
  return (
    <main className="page document">
      <h1>Privacy</h1>
      <p>Last updated {UPDATED}</p>
      <p><strong>In short:</strong> you can play without telling us who you are. If you make an account, we keep your email address and your results. There are no ads and no tracking, and we don't sell your data.</p>

      <h2>When you play</h2>
      <ul>
        <li><strong>The name you type</strong> is shown to the people in your game. It doesn't have to be your real name.</li>
        <li><strong>Your moves and messages</strong> pass through our server to the other players. We don't keep messages. A game is removed from the server soon after everyone has left it.</li>
        <li><strong>When we update the server</strong>, running games are stored in our database for a few seconds, and at most about 15 minutes, so that they can carry on.</li>
        <li><strong>If the page breaks</strong>, your browser tells us what went wrong and where in our code. That goes into the same log, without your name or your game.</li>
        <li><strong>If somebody reports your name</strong>, that name and the game's code go into our server log for up to 30 days, so that we can look at it.</li>
        <li><strong>A random number</strong> made by your browser tells us when the same person keeps leaving games early. The server forgets it after 15 minutes, or a little later when it next tidies up.</li>
        <li><strong>Your IP address</strong> is needed to send you the game. We use it for up to an hour to stop people asking for too many sign-in codes or opening too many games. The companies that run our servers may keep it in their own logs for longer.</li>
        <li><strong>The result of a game with other people</strong> is kept for one day, without your name, so that you can add it to an account.</li>
      </ul>

      <h2>If you make an account</h2>
      <p>Accounts are optional, and only for people aged 16 or over. We keep:</p>
      <ul>
        <li>your email address, to sign you in. We only write to you with sign-in codes.</li>
        <li>the player name you had when you signed up.</li>
        <li>the results of your games: when they ended, whether you won, how many people and players there were, and how many rounds.</li>
        <li>a record of where you are signed in, which ends 90 days after you last used it. Sign-in codes are deleted within about an hour.</li>
      </ul>
      <p>We keep this until you delete your account. We need it to give you the account you asked for. That is our legal reason for using it. For keeping the game safe and working, the reason is our legitimate interest in doing so.</p>

      <h2>On your device</h2>
      <p>We don't use cookies. Your browser stores your name, settings, seat in the current game, what you've already learned and, if you have an account, your sign-in. Clearing this site's data in your browser removes all of it.</p>

      <h2>Who helps us run the game</h2>
      <p>These companies handle data for us, and only so that the game works. They may do so in the United States and other countries.</p>
      <ul>
        <li>Cloudflare delivers this website.</li>
        <li>Railway runs the game server and stores backups.</li>
        <li>MongoDB Atlas stores accounts and results.</li>
        <li>Resend sends the sign-in emails.</li>
      </ul>
      <p>We may also have to share data if the law requires it.</p>

      <h2>Your choices</h2>
      <p>You can delete your account in the game, under “Your account”. That removes your email address and results straight away. Copies in our weekly backups are gone within 60 days.</p>
      <p>You can also ask us for a copy of your data, or to correct it, delete it or stop using it. Write to {mail}. If you're unhappy with our answer, you can complain to the data protection authority where you live.</p>

      <h2>Children</h2>
      <p>People under 16 may not make an account. If you think a child has made one, write to us and we'll delete it.</p>

      <h2>Changes</h2>
      <p>If we change how we use your data, we'll update this page and its date. If it matters to people with an account, we'll email them first.</p>

      <a className="button button-line" href="/">Go to the game</a>
    </main>
  );
};

export default Privacy;
