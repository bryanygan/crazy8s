import '@testing-library/jest-dom/vitest';

// jsdom has no dialogs or layout
HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
HTMLDialogElement.prototype.close ??= function () { this.open = false; };
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} };
