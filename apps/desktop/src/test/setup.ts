import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

/** jsdom has no ResizeObserver; Radix and cmdk only need it to exist. */
class ResizeObserverMock implements ResizeObserver {
  observe = vi.fn();

  unobserve = vi.fn();

  disconnect = vi.fn();
}

globalThis.ResizeObserver = ResizeObserverMock;

// jsdom implements neither pointer capture nor scrolling; Radix Select and cmdk call them.
Element.prototype.hasPointerCapture = vi.fn(() => false);
Element.prototype.setPointerCapture = vi.fn();
Element.prototype.releasePointerCapture = vi.fn();
Element.prototype.scrollIntoView = vi.fn();
