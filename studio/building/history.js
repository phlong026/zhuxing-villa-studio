// Keep a drag as one undoable edit. View changes never enter the model history.
function villaHistory(initial) {
  const past = [], future = [];
  let current = initial, baseline = null;
  return {
    get current() { return current; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    preview(next) {
      baseline ??= current;
      current = next;
    },
    finish() {
      if (baseline && JSON.stringify(baseline) !== JSON.stringify(current)) {
        past.push(baseline);
        if (past.length > 80) past.shift();
        future.length = 0;
      }
      baseline = null;
    },
    cancel() {
      current = baseline ?? current;
      baseline = null;
    },
    undo() {
      this.finish();
      if (!past.length) return;
      future.push(current);
      current = past.pop();
    },
    redo() {
      this.finish();
      if (!future.length) return;
      past.push(current);
      current = future.pop();
    }
  };
}
