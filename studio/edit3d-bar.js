// Reuse the controls while the model redraws, so typing keeps focus and caret.
let studioEditBar;
function studioRenderEditBar(data) {
  if (!data) {
    if (studioEditBar) {
      studioEditBar.inputs = [];
      studioEditBar.bar.hidden = true;
    }
    return;
  }
  function make(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }
  if (!studioEditBar) {
    const bar = make("section"), head = make("div"), title = make("strong");
    const fields = make("div"), error = make("div"), close = make("button", "×");
    bar.id = "studioEditBar";
    bar.setAttribute("aria-label", "3D 构件编辑");
    bar.onkeydown = bar.onkeyup = event => event.stopPropagation();
    head.className = "edit3d-head";
    fields.className = "edit3d-fields";
    error.setAttribute("role", "alert");
    close.type = "button";
    close.title = "取消选中";
    close.setAttribute("aria-label", close.title);
    close.onclick = () => studioClearEdit();
    head.append(title, make("span", "拖动构件平移 · 拖蓝点改尺寸"), close);
    bar.append(head, fields, error);
    document.getElementById("pane3d").append(bar);
    studioEditBar = {bar, title, fields, error, inputs:[]};
  }
  const ui = studioEditBar;
  ui.bar.hidden = false;
  ui.title.textContent = data.name;
  ui.error.hidden = !data.error;
  ui.error.textContent = data.error || "";
  if (ui.kind !== data.kind || ui.id !== data.id || ui.inputs.length !== data.fields.length ||
      data.fields.some((field, i) => field.key !== ui.inputs[i].dataset.field)) {
    ui.kind = ui.bar.dataset.kind = data.kind;
    ui.id = data.id;
    ui.inputs = [];
    ui.fields.replaceChildren();
    for (const field of data.fields) {
      const label = make("label"), input = make("input");
      input.type = "number";
      input.step = "any";
      input.inputMode = "decimal";
      input.dataset.field = field.key;
      input.setAttribute("aria-label", field.label + "（毫米）");
      input.onkeydown = event => {
        if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
        event.preventDefault();
        if (event.key === "Escape") input.value = input.dataset.current;
        input.blur();
      };
      input.onblur = () => {
        // A selection change can blur the old input while replacing its DOM.
        if (!ui.inputs.includes(input)) return;
        const value = Number(input.value);
        if (!input.value || !Number.isFinite(value) || value === Number(input.dataset.current)) {
          input.value = input.dataset.current;
          return;
        }
        if (!studioEditValue(input.dataset.field, value)) input.value = input.dataset.current;
      };
      label.append(make("span", field.label), input, make("small", "mm"));
      ui.fields.append(label);
      ui.inputs.push(input);
    }
  }
  data.fields.forEach((field, i) => {
    const input = ui.inputs[i];
    const value = String(Number(field.value.toFixed(3)));
    const typing = document.activeElement === input && input.value !== input.dataset.current;
    input.dataset.current = value;
    if ((!typing || data.dragging) && input.value !== value) input.value = value;
  });
}
