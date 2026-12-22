import { useEffect, useId, useRef } from 'react';

// Pass onClose only if the player may dismiss it
const Dialog = ({ title, onClose, children }) => {
  const ref = useRef(null);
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
        {children}
      </div>
    </dialog>
  );
};

export default Dialog;
