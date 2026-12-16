export async function loadEditor() {
  // Dynamic import keeps CodeMirror out of the initial page in the app.
  // The eager spike build (dist/editor.js) has no such boundary.
  const mod = await import('./main.js');
  return mod.mount(document.querySelector('[data-editor-spike]'));
}
