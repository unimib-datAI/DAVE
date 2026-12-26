type Options = {
  getContainer: () => HTMLElement | null;
  getContent?: () => HTMLElement | null;
  selector: string;
  // where the element probably is while it is not rendered
  estimateOffset: () => number | undefined;
  onDone: () => void;
};

const STABLE_FRAMES = 10;
const MAX_FRAMES = 180;

/**
 * Bring an element of a virtualized list to the middle of it. Blocks have only
 * estimated heights until rendered, so one jump lands short: correct the
 * position every frame until it holds. Stops if the user takes over.
 * Returns a function that cancels.
 */
export const scrollUntilCentered = ({
  getContainer,
  getContent = getContainer,
  selector,
  estimateOffset,
  onDone,
}: Options) => {
  const events = ['wheel', 'touchstart', 'mousedown', 'keydown'] as const;
  let frame = 0;
  let frames = 0;
  let stable = 0;

  const cancel = () => {
    cancelAnimationFrame(frame);
    events.forEach((name) => window.removeEventListener(name, finish));
  };
  const finish = () => {
    cancel();
    onDone();
  };

  const step = () => {
    const container = getContainer();
    const content = getContent();
    if (!container || !content) return cancel();

    const element = content.querySelector(selector);
    let target: number | undefined;
    if (element) {
      const view = container.getBoundingClientRect();
      const rect = element.getBoundingClientRect();
      // one taller than the view is shown from its beginning
      const margin = Math.max(20, (view.height - rect.height) / 2);
      target = container.scrollTop + rect.top - view.top - margin;
    } else {
      target = estimateOffset();
    }

    if (target !== undefined) {
      const max = container.scrollHeight - container.clientHeight;
      target = Math.max(0, Math.min(target, max));
      if (element && Math.abs(target - container.scrollTop) <= 2) {
        stable++;
      } else {
        stable = 0;
        container.scrollTop = target;
      }
    }

    if (stable >= STABLE_FRAMES || ++frames >= MAX_FRAMES) return finish();
    frame = requestAnimationFrame(step);
  };

  events.forEach((name) => window.addEventListener(name, finish));
  frame = requestAnimationFrame(step);
  return cancel;
};
