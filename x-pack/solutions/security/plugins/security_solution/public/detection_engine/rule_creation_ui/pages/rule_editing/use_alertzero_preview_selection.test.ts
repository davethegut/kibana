/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { act, renderHook } from '@testing-library/react';
import {
  createAlertZeroPreviewState,
  getAlertZeroPreviewAdhocStorageKey,
  getAlertZeroPreviewStorageKey,
  writeAlertZeroPreviewAdhocAlerts,
  writeAlertZeroPreviewState,
} from '@kbn/alertzero-common';
import type { AlertZeroPreviewAdhocAlert } from '@kbn/alertzero-common';
import {
  getAlertZeroPreviewSelection,
  getAlertZeroPreviewUsage,
  useAlertZeroPreviewSelection,
  useAlertZeroPreviewStoredState,
  useAlertZeroPreviewUsage,
} from './use_alertzero_preview_selection';

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useLocation: () => ({ search: '?alertZeroPreview=true' }),
}));
jest.mock('../../../../common/lib/kibana', () => ({
  useKibana: () => ({ services: { http: { basePath: { get: () => '/s/preview-test' } } } }),
}));

const basePath = '/s/preview-test';
const rawState = (ruleIds: string[], enabled = true): string =>
  JSON.stringify({
    ...createAlertZeroPreviewState(),
    scope: { enabled, mode: 'selected', ruleIds, excludeBuildingBlocks: false },
  });
const select = (overrides: Partial<Parameters<typeof getAlertZeroPreviewSelection>[0]>) =>
  getAlertZeroPreviewSelection({
    raw: null,
    basePath,
    search: '',
    isDevelopment: true,
    ...overrides,
  });

describe('getAlertZeroPreviewSelection', () => {
  it('is inactive outside a development build, even with a flag and a selection', () => {
    const selection = select({
      raw: rawState(['rule-1']),
      search: '?alertZeroPreview=true',
      isDevelopment: false,
    });

    expect(selection.isActive).toBe(false);
    expect(selection.isSelected('rule-1')).toBe(false);
  });

  it('is inactive with no flag and no selected rules', () => {
    expect(select({}).isActive).toBe(false);
    expect(select({ raw: rawState([]) }).isActive).toBe(false);
    expect(select({ raw: '{broken' }).isActive).toBe(false);
    expect(select({ raw: rawState([]), search: '?alertZeroPreview=false' }).isActive).toBe(false);
  });

  it('is active with the flag alone, and reports no rule as selected', () => {
    const selection = select({ search: '?foo=bar&alertZeroPreview=true' });

    expect(selection.isActive).toBe(true);
    expect(selection.isSelected('rule-1')).toBe(false);
    expect(selection.isPaused).toBe(false);
  });

  it('is active with a saved selection alone, and reports only the rules in it', () => {
    const selection = select({ raw: rawState(['rule-1', 'rule-2']) });

    expect(selection.isActive).toBe(true);
    expect(selection.isSelected('rule-1')).toBe(true);
    expect(selection.isSelected('rule-2')).toBe(true);
    expect(selection.isSelected('rule-3')).toBe(false);
    expect(selection.isPaused).toBe(false);
  });

  it('reports a paused selection and keeps its rules', () => {
    const selection = select({ raw: rawState(['rule-1'], false) });

    expect(selection.isActive).toBe(true);
    expect(selection.isPaused).toBe(true);
    expect(selection.isSelected('rule-1')).toBe(true);
  });

  it('reads legacy all-enabled state as the rules enabled when it was saved', () => {
    const raw = JSON.stringify({
      scope: { enabled: true, mode: 'all_enabled', ruleIds: [] },
      rules: [
        { id: 'on', label: 'On', enabled: true, alertsLast24h: 0 },
        { id: 'off', label: 'Off', enabled: false, alertsLast24h: 0 },
      ],
    });
    const selection = select({ raw });

    expect(selection.isSelected('on')).toBe(true);
    expect(selection.isSelected('off')).toBe(false);
  });
});

describe('useAlertZeroPreviewStoredState', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => jest.restoreAllMocks());

  const save = (path: string, ruleIds: string[]) =>
    writeAlertZeroPreviewState(window.localStorage, path, {
      ...createAlertZeroPreviewState(),
      scope: { enabled: true, mode: 'selected', ruleIds, excludeBuildingBlocks: false },
    });

  it('updates after a write in the same tab', () => {
    const { result } = renderHook(() => useAlertZeroPreviewStoredState(basePath, true));
    expect(result.current).toBeNull();

    act(() => save(basePath, ['rule-1']));

    expect(select({ raw: result.current }).isSelected('rule-1')).toBe(true);
  });

  it('updates when another tab changes this space, and ignores other keys', () => {
    const { result } = renderHook(() => useAlertZeroPreviewStoredState(basePath, true));
    const key = getAlertZeroPreviewStorageKey(basePath);

    // Another tab's write reaches this tab only as a storage event.
    window.localStorage.setItem(key, rawState(['rule-2']));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
    });
    expect(result.current).toBeNull();

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key }));
    });
    expect(result.current).toBe(rawState(['rule-2']));
  });

  it('keeps each space separate', () => {
    const { result } = renderHook(() => useAlertZeroPreviewStoredState(basePath, true));

    act(() => save('/s/other', ['rule-1']));

    expect(result.current).toBeNull();
  });

  it('does not read or follow storage when disabled', () => {
    save(basePath, ['rule-1']);
    const getItem = jest.spyOn(Storage.prototype, 'getItem');
    const { result } = renderHook(() => useAlertZeroPreviewStoredState(basePath, false));

    act(() => save(basePath, ['rule-1', 'rule-2']));

    expect(result.current).toBeNull();
    expect(getItem).not.toHaveBeenCalled();
  });
});

describe('useAlertZeroPreviewSelection', () => {
  beforeEach(() => window.localStorage.clear());

  it('reports nothing outside a development build, without reading storage', () => {
    window.localStorage.setItem(getAlertZeroPreviewStorageKey(basePath), rawState(['rule-1']));
    const getItem = jest.spyOn(Storage.prototype, 'getItem');
    const { result, rerender } = renderHook(() => useAlertZeroPreviewSelection());
    const first = result.current;

    expect(first.isActive).toBe(false);
    expect(first.isSelected('rule-1')).toBe(false);
    expect(getItem).not.toHaveBeenCalled();

    rerender();
    expect(result.current).toBe(first);
    getItem.mockRestore();
  });
});

const adhocAlert: AlertZeroPreviewAdhocAlert = {
  id: 'alert-1',
  ruleId: 'rule-1',
  ruleName: 'Rule one',
  origin: 'alerts_page',
};
const usage = (overrides: Partial<Parameters<typeof getAlertZeroPreviewUsage>[0]>) =>
  getAlertZeroPreviewUsage({
    rawSelection: null,
    rawAdhocAlerts: null,
    basePath,
    search: '',
    isDevelopment: true,
    ...overrides,
  });

describe('getAlertZeroPreviewUsage', () => {
  it('is not in use outside a development build, whatever was saved', () => {
    const result = usage({
      rawSelection: rawState(['rule-1']),
      rawAdhocAlerts: JSON.stringify([adhocAlert]),
      search: '?alertZeroPreview=true',
      isDevelopment: false,
    });

    expect(result.isInUse).toBe(false);
    expect(result.adhocAlerts).toEqual([]);
  });

  it('is not in use with no flag, no selected rules and no one-off investigation', () => {
    expect(usage({}).isInUse).toBe(false);
    expect(usage({ rawSelection: rawState([]), rawAdhocAlerts: '[]' }).isInUse).toBe(false);
    expect(usage({ rawSelection: '{broken', rawAdhocAlerts: '{broken' }).isInUse).toBe(false);
    expect(usage({ search: '?alertZeroPreview=false' }).isInUse).toBe(false);
  });

  it('is in use with the flag alone', () => {
    expect(usage({ search: '?alertZeroPreview=true' })).toEqual({ isInUse: true, adhocAlerts: [] });
  });

  it('is in use with a saved selection alone, even a paused one', () => {
    expect(usage({ rawSelection: rawState(['rule-1']) }).isInUse).toBe(true);
    expect(usage({ rawSelection: rawState(['rule-1'], false) }).isInUse).toBe(true);
  });

  it('is in use with a one-off investigation alone, and reports it', () => {
    expect(usage({ rawAdhocAlerts: JSON.stringify([adhocAlert]) })).toEqual({
      isInUse: true,
      adhocAlerts: [adhocAlert],
    });
  });

  it('leaves the Detection rules decision as it was: a one-off investigation does not switch it on', () => {
    expect(select({ raw: rawState([]) }).isActive).toBe(false);
  });
});

describe('useAlertZeroPreviewUsage', () => {
  const nodeEnv = process.env.NODE_ENV;
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    process.env.NODE_ENV = nodeEnv;
    jest.restoreAllMocks();
  });

  it('reports nothing outside a development build, without reading storage', () => {
    writeAlertZeroPreviewAdhocAlerts(window.localStorage, basePath, [adhocAlert]);
    const getItem = jest.spyOn(Storage.prototype, 'getItem');
    const { result, rerender } = renderHook(() => useAlertZeroPreviewUsage());
    const first = result.current;

    expect(first).toEqual({ isInUse: false, adhocAlerts: [] });
    expect(getItem).not.toHaveBeenCalled();

    rerender();
    expect(result.current).toBe(first);
  });

  it('follows one-off investigations and the saved selection of this space in a development build', () => {
    process.env.NODE_ENV = 'development';
    const { result } = renderHook(() => useAlertZeroPreviewUsage());
    expect(result.current.isInUse).toBe(false);

    act(() => writeAlertZeroPreviewAdhocAlerts(window.localStorage, '/s/other', [adhocAlert]));
    expect(result.current.isInUse).toBe(false);

    act(() => writeAlertZeroPreviewAdhocAlerts(window.localStorage, basePath, [adhocAlert]));
    expect(result.current).toEqual({ isInUse: true, adhocAlerts: [adhocAlert] });

    // Another tab clearing the list reaches this tab only as a storage event.
    const key = getAlertZeroPreviewAdhocStorageKey(basePath);
    window.localStorage.removeItem(key);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key }));
    });
    expect(result.current.isInUse).toBe(false);

    act(() =>
      writeAlertZeroPreviewState(window.localStorage, basePath, {
        ...createAlertZeroPreviewState(),
        scope: {
          enabled: true,
          mode: 'selected',
          ruleIds: ['rule-1'],
          excludeBuildingBlocks: false,
        },
      })
    );
    expect(result.current).toEqual({ isInUse: true, adhocAlerts: [] });
  });
});
