// What the fields for the title and the note of a card have in common.

/** One line of words however long: a line break becomes a space. `done` is called for Enter and Escape, and tells whether what was written is given up. */
export function oneLine(field: HTMLTextAreaElement, changed: () => void, done: (cancelled: boolean) => void) {
  field.addEventListener('input', () => {
    if (/[\r\n]/.test(field.value)) field.value = field.value.replace(/[\r\n]+/g, ' ');
    changed();
  });
  field.addEventListener('keydown', e => {
    e.stopPropagation(); // letters go to the search otherwise, and Delete removes the card
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    e.preventDefault();
    done(e.key === 'Escape');
  });
}

/** The page may be closed the next moment: what is being written has to be stored now. */
export function onLeave(store: () => void) {
  document.addEventListener('visibilitychange', () => document.hidden && store());
  window.addEventListener('pagehide', store);
}
