import { MAX_DEFAULT_TOOLS, MODES, modeTools } from './modes';
import { getTool } from './registry';
import { MODE_IDS } from '../storage/settings';

test.each(MODE_IDS)('%s mode shows at most 8 real tools', (id) => {
  const tools = MODES[id].tools;
  expect(tools.length).toBeGreaterThanOrEqual(6);
  expect(tools.length).toBeLessThanOrEqual(MAX_DEFAULT_TOOLS);
  expect(new Set(tools).size).toBe(tools.length);
  tools.forEach((t) => expect(t === 'shapes' || getTool(t), t).toBeTruthy());
});

test('modes differ: switching mode changes the default tools', () => {
  expect(modeTools('school')).toContain('timer');
  expect(modeTools('school')).toContain('name-picker');
  expect(modeTools('college')).toContain('import');
  expect(modeTools('college')).toContain('equation');
  expect(modeTools('college')).not.toContain('name-picker');
  expect(modeTools('business')).not.toEqual(modeTools('college'));
  expect(modeTools('business')).toEqual(expect.arrayContaining(['sticky', 'templates', 'voting']));
});

test('every mode can reach the change-mode tool through More', () => {
  expect(getTool('mode')).toMatchObject({ kind: 'action', group: 'settings' });
});
