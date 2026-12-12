import { describe, expect, it } from 'vitest';
import { EditHistory } from '../../src/editor/history';
import { isStableName } from '../../src/editor/selectors';
import { sanitizeRules } from '../../src/storage/edits';
import { activeRules, DEFAULT_SETTINGS, sanitizeSettings, withEdits, withOriginal, withTheme } from '../../src/storage/settings';

const rule = { selector: '.card', label: 'Card', background: '#112233' };
const info = { selector: 'h1', label: 'Heading' };

describe('sanitizeRules', () => {
  it('drops anything that could smuggle in other CSS', () => {
    expect(sanitizeRules([
      rule,
      { selector: 'a{}*', label: 'x', text: '#fff' },
      { selector: '@import "x"', label: 'x', text: '#fff' },
      { selector: '.b', label: 'x', text: 'red;background:url(//x)' },
      { selector: '.c', label: 'x' },
      { selector: 5 }, null, 'x',
    ])).toEqual([rule]);
    expect(sanitizeRules('nope')).toEqual([]);
  });

  it('normalises colours and keeps the last rule for a selector', () => {
    expect(sanitizeRules([rule, { selector: '.card', label: '', text: 'FFF', flatten: true }])).toEqual([
      { selector: '.card', label: 'element', text: '#ffffff' },
    ]);
  });
});

describe('edits in settings', () => {
  const edited = withEdits(DEFAULT_SETTINGS, 'a.com', [rule]);

  it('survive a round trip; bad hosts do not', () => {
    const dirty = JSON.parse(JSON.stringify({ ...edited, edits: { ...edited.edits, '<x>': { rules: [rule] } } }));
    expect(sanitizeSettings(dirty)).toEqual(edited);
  });

  it('are put aside by Restore original and return with a theme', () => {
    const restored = withOriginal(edited, 'a.com');
    expect(activeRules(restored, 'a.com')).toEqual([]);
    expect(restored.edits['a.com']!.rules).toEqual([rule]);
    expect(activeRules(withTheme(restored, 'site', 'a.com', 'rose'), 'a.com')).toEqual([rule]);
  });

  it('follow the master switch, and disappear when empty', () => {
    expect(activeRules({ ...edited, enabled: false }, 'a.com')).toEqual([]);
    expect(activeRules(edited, 'b.com')).toEqual([]);
    expect(activeRules(edited, 'constructor')).toEqual([]);
    expect(withEdits(edited, 'a.com', []).edits).toEqual({});
  });
});

describe('EditHistory', () => {
  it('undoes a whole drag in one step', () => {
    const h = new EditHistory([]);
    for (const color of ['#000001', '#000002', '#000003']) h.setColor(info, 'text', color);
    h.commit();
    h.setColor(info, 'text', '#ffffff');
    h.undo();
    expect(h.rules).toEqual([{ ...info, text: '#000003' }]);
    h.undo();
    expect(h.rules).toEqual([]);
    expect(h.canUndo).toBe(false);
    expect(h.isChanged).toBe(false);
  });

  it('clears, removes and resets, all undoable', () => {
    const h = new EditHistory([rule]);
    h.setColor(rule, 'border', '#ffffff');
    h.clearColor('.card', 'background');
    expect(h.rules).toEqual([{ selector: '.card', label: 'Card', border: '#ffffff' }]);
    h.clearColor('.card', 'border');
    expect(h.rules).toEqual([]);
    h.undo();
    h.removeAll();
    h.undo();
    h.undo();
    h.undo();
    expect(h.rules).toEqual([rule]);
  });

  it('moves a rule to a group and merges', () => {
    const h = new EditHistory([{ ...info, text: '#111111' }, { selector: '.t', label: 'Group', text: '#222222', border: '#333333' }]);
    h.retarget('h1', { selector: '.t', label: 'Group' });
    expect(h.rules).toEqual([{ selector: '.t', label: 'Group', text: '#111111', border: '#333333' }]);
  });
});

it('recognises names that will still be there tomorrow', () => {
  for (const name of ['card', 'btn-primary', 'js-item', 'Header_root', 'h2', 'topbar']) expect(isStableName(name), name).toBe(true);
  for (const name of ['css-1q2w3e', 'sc-bdVaJa', 'styles__card__3xYz9', 'is-active', 'open', 'ember1234', 'md:flex', 'a'.repeat(50)]) {
    expect(isStableName(name), name).toBe(false);
  }
});
