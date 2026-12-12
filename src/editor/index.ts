import { saveEdits } from '../messaging/messages';
import { Editor } from './Editor';

declare global {
  interface Window {
    __chromaEditorOpen?: boolean;
  }
}

/** Injected into a page when the user chooses "Edit elements". */
function main(): void {
  const edits = window.__chromaEdits;
  if (!edits || window.__chromaEditorOpen || !document.body) return;
  window.__chromaEditorOpen = true;

  new Editor(edits.saved(), {
    preview: (rules) => edits.preview(rules),
    save: async (rules) => {
      edits.keepUntilSaved();
      try {
        const result = await saveEdits(rules);
        if (!result.ok) return `Could not save: ${result.reason}`;
      } catch {
        return 'Could not save. CHROMA was updated: reload this page and try again.';
      }
      return null;
    },
    onClose: () => {
      window.__chromaEditorOpen = false;
    },
  }).open();
}

main();
