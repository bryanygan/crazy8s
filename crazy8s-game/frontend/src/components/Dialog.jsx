import { createContext, useContext, useEffect, useId, useRef } from 'react';

// Set by the table while a dialog covers it and it's your turn: { timeLeft }
export const TurnNote = createContext(null);

// Pass onClose only if the player may dismiss it
const Dialog = ({ title, onClose, children }) => {
  const ref = useRef(null);
  const turn = useContext(TurnNote);
  const titleId = useId(); // one dialog can open on top of another

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose?.(); }}
      onClick={(e) => { if (e.target === ref.current) onClose?.(); }}
    >
      <div className="dialog-body">
        <h2 id={titleId}>{title}</h2>
        {turn && (
          <p className="turn-note">
            <span role="status">It's your turn</span>
            {turn.timeLeft !== null && <span aria-hidden="true"> · {turn.timeLeft} sec left</span>}
          </p>
        )}
        {children}
      </div>
    </dialog>
  );
};

export default Dialog;
