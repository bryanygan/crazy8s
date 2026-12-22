import { useEffect, useRef, useState } from 'react';
import Dialog from './Dialog';

const Chat = ({ messages, onSend, onClose }) => {
  const [text, setText] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages]);

  const submit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSend(text);
    setText('');
  };

  return (
    <Dialog title="Chat" onClose={onClose}>
      <div className="chat-messages" ref={listRef} role="log">
        {messages.length ? messages.map(({ id, name, text }) => <p key={id}><strong>{name}:</strong> {text}</p>) : <p>Say hello to the table.</p>}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} aria-label="Your message" placeholder="Your message" />
        <button type="submit" className="button">Send</button>
      </form>
      <button type="button" className="button button-quiet" onClick={onClose}>Back to the game</button>
    </Dialog>
  );
};

export default Chat;
