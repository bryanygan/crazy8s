import { useEffect, useRef } from 'react';

// Stands where the recent moves normally are
const Coach = ({ title, say }) => {
  const ref = useRef(null);
  // Every lesson is a new table, so say where we are to anyone who can't see it
  useEffect(() => ref.current.focus({ preventScroll: true }), []);
  return (
    <div className="coach" ref={ref} tabIndex={-1} aria-label={title} role="group">
      <p aria-live="polite">{say}</p>
    </div>
  );
};

export default Coach;
