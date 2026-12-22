const Toasts = ({ toasts }) => (
  <div className="toasts" role="status">
    {toasts.map(({ id, text }) => <p key={id}>{text}</p>)}
  </div>
);

export default Toasts;
