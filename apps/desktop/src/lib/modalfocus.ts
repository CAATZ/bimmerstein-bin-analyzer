const stack: HTMLElement[] = [];
const selector = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, a[href], [tabindex="0"]';

export function modalFocus(node: HTMLElement, dismiss: () => void) {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const menu = opener?.closest('details')?.querySelector('summary');
  const controls = () => [...node.querySelectorAll<HTMLElement>(selector)].filter(el => el.getClientRects().length);
  const active = () => stack.at(-1) === node;
  stack.push(node);
  node.tabIndex = -1;
  (controls()[0] ?? node).focus();

  function keydown(event: KeyboardEvent) {
    if (!active()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      dismiss();
    } else if (event.key === 'Tab') {
      const items = controls();
      const first = items[0] ?? node;
      const last = items.at(-1) ?? node;
      if (document.activeElement === (event.shiftKey ? first : last) || document.activeElement === node) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
  }
  function focusin(event: FocusEvent) {
    if (active() && event.target instanceof Node && !node.contains(event.target)) (controls()[0] ?? node).focus();
  }
  document.addEventListener('keydown', keydown, true);
  document.addEventListener('focusin', focusin);
  return {
    update(next: () => void) { dismiss = next; },
    destroy() {
      const wasActive = active();
      stack.splice(stack.indexOf(node), 1);
      document.removeEventListener('keydown', keydown, true);
      document.removeEventListener('focusin', focusin);
      if (wasActive) (opener?.getClientRects().length ? opener : menu)?.focus();
    },
  };
}
