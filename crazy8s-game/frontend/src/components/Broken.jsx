import { Component } from 'react';
import { reportProblem } from '../utils/problems';

// Shown instead of a blank page if drawing the game fails
class Broken extends Component {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch(error) {
    reportProblem(error);
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="page">
        <div className="page-text" role="alert">
          <h1>Something broke</h1>
          <p>If you were in a game, your seat is held for a while. Reload to get back to it.</p>
        </div>
        <button type="button" className="button" onClick={() => window.location.reload()}>Reload</button>
      </main>
    );
  }
}

export default Broken;
