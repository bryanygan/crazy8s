const Choice = ({ label, value, options, onChange }) => (
  <fieldset className="choice">
    <legend>{label}</legend>
    <div>
      {options.map(([option, text]) => (
        <button key={text} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>{text}</button>
      ))}
    </div>
  </fieldset>
);

export default Choice;
