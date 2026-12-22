import { useEffect } from 'react';

// Update this date with every change
const UPDATED = '22 December 2026';
const CONTACT = 'privacy@crazy8s.me';

const Terms = () => {
  useEffect(() => { document.title = "Terms | Crazy 8's"; }, []);
  return (
    <main className="page document">
      <h1>Terms</h1>
      <p>Last updated {UPDATED}</p>
      <p><strong>In short:</strong> the game is free. Be decent to the people you play with, and don't try to break it. By playing, you agree to these terms.</p>

      <h2>Playing fair</h2>
      <p>Please don't:</p>
      <ul>
        <li>use a name or send messages that are hateful, threatening, sexual or pretend to be somebody else</li>
        <li>share other people's private information</li>
        <li>use programs to play for you, or play against yourself to improve your results</li>
        <li>overload the game, get around its limits or look at other players' cards. If you find a security problem, please write to us first.</li>
      </ul>
      <p>We may remove games, results or accounts that break these rules, or block whoever keeps doing it.</p>

      <h2>Accounts</h2>
      <p>You don't need one to play. If you make one, you must be 16 or over and use your own email address. You can delete it at any time in the game, under “Your account”.</p>

      <h2>No money</h2>
      <p>There is nothing to buy, bet or win here except the game itself.</p>

      <h2>What you can expect from us</h2>
      <p>We do our best to keep the game running, but we can't promise that it always will. A game may be cut short, results may be lost, and we may change or close the game. If we plan to close it, we'll tell people with an account first.</p>
      <p>The game is provided as it is. As far as the law allows, we aren't responsible for losses that come from using it. Nothing here takes away rights that the law gives you.</p>

      <h2>Privacy</h2>
      <p><a href="/privacy">Our privacy page</a> says what we store and why.</p>

      <h2>Changes and questions</h2>
      <p>If we change these terms, we'll update this page and its date. Questions? Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>

      <a className="button button-line" href="/">Go to the game</a>
    </main>
  );
};

export default Terms;
