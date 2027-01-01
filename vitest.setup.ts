import "@testing-library/jest-dom";
import { vi } from "vitest";

global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom has no Web Animations API. Headless UI's transitions ask each element
// for `getAnimations()` to know when a CSS transition has finished, and if the
// method is missing it installs a stand-in of its own that prints a console
// warning on every call ("Headless UI has polyfilled ..."). Install the same
// stand-in first, quietly: no animations are ever running in a jsdom test, so
// the transition completes straight away. Tests that run in the node
// environment have no `Element`.
if (
  typeof Element !== "undefined" &&
  typeof Element.prototype.getAnimations === "undefined"
) {
  Element.prototype.getAnimations = () => [];
}

// The shared HeaderBar renders a default back arrow wired to useBackNavigation,
// which calls Next's useRouter. Most component/page unit tests render a header
// without mounting an App Router, so stub the hook globally to a no-op. Tests
// that exercise the back behaviour itself (useBackNavigation.test.ts,
// HeaderBar.test.tsx) provide their own local mock, which overrides this.
vi.mock("@/hooks/use-back-navigation", () => ({
  useBackNavigation: () => ({ onBack: vi.fn() }),
  useTrackAppNavigation: () => {},
}));
