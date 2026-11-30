/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import {
  addAlertZeroPreviewAdhocAlert,
  getAlertZeroPreviewAdhocStorageKey,
  readAlertZeroPreviewAdhocAlerts,
  writeAlertZeroPreviewAdhocAlerts,
} from './adhoc_alerts_preview';
import type { AlertZeroPreviewAdhocAlert } from './adhoc_alerts_preview';
import { ALERTZERO_PREVIEW_CHANGE_EVENT } from './configuration_preview';

const BASE_PATH = '/s/test';
const alert: AlertZeroPreviewAdhocAlert = {
  id: 'alert-a',
  ruleId: 'rule-a',
  ruleName: 'Suspicious script execution',
  entity: 'host-1',
  severity: 'high',
  origin: 'alerts_page',
};
const storageWith = (value: unknown) => ({
  getItem: () => (typeof value === 'string' ? value : JSON.stringify(value)),
});
const read = (value: unknown) => readAlertZeroPreviewAdhocAlerts(storageWith(value), BASE_PATH);
const numbered = (count: number): AlertZeroPreviewAdhocAlert[] =>
  Array.from({ length: count }, (_, index) => ({ ...alert, id: `alert-${index}` }));

describe('AlertZero preview one-off investigations', () => {
  it('keeps the investigations of each space apart, under the second version of the key', () => {
    expect(getAlertZeroPreviewAdhocStorageKey('/s/a')).toBe(
      'kbn:alertzero:configuration-preview-next:adhoc-alerts:v2:/s/a'
    );
    expect(getAlertZeroPreviewAdhocStorageKey('/s/a')).not.toBe(
      getAlertZeroPreviewAdhocStorageKey('/s/b')
    );
  });

  it('round-trips records through a space-specific key', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    const minimal: AlertZeroPreviewAdhocAlert = {
      id: 'latest-rule-b',
      ruleId: 'rule-b',
      ruleName: 'Rule B',
      origin: 'configuration',
    };

    writeAlertZeroPreviewAdhocAlerts(storage, BASE_PATH, [alert, minimal]);

    expect(readAlertZeroPreviewAdhocAlerts(storage, BASE_PATH)).toEqual([alert, minimal]);
    expect(readAlertZeroPreviewAdhocAlerts(storage, '/s/other')).toEqual([]);
  });

  it('reads nothing from missing, malformed or unreadable storage', () => {
    expect(readAlertZeroPreviewAdhocAlerts({ getItem: () => null }, BASE_PATH)).toEqual([]);
    expect(read('not json')).toEqual([]);
    expect(read({ 'alert-a': true })).toEqual([]);
    // The earlier version stored bare ids, which carry no rule to name.
    expect(read(['alert-1'])).toEqual([]);
    expect(
      readAlertZeroPreviewAdhocAlerts(
        {
          getItem: () => {
            throw new Error('blocked');
          },
        },
        BASE_PATH
      )
    ).toEqual([]);
  });

  it('rejects a list holding a record that is incomplete, mistyped or too long', () => {
    expect(read([{ ...alert, ruleId: undefined }])).toEqual([]);
    expect(read([{ ...alert, id: '' }])).toEqual([]);
    expect(read([{ ...alert, severity: 'urgent' }])).toEqual([]);
    expect(read([{ ...alert, origin: 'elsewhere' }])).toEqual([]);
    expect(read([{ ...alert, id: 'a'.repeat(513) }])).toEqual([]);
    expect(read([{ ...alert, ruleId: 'r'.repeat(513) }])).toEqual([]);
    expect(read([{ ...alert, ruleName: 'n'.repeat(1025) }])).toEqual([]);
    expect(read([{ ...alert, entity: 'e'.repeat(1025) }])).toEqual([]);
  });

  it('reads at most 200 records, once each', () => {
    expect(read(numbered(200))).toHaveLength(200);
    expect(read(numbered(201))).toEqual([]);
    expect(read([alert, { ...alert, ruleName: 'Later copy' }])).toHaveLength(1);
  });

  it('drops fields it does not know', () => {
    expect(read([{ ...alert, note: 'extra' }])).toEqual([alert]);
  });

  it('lets callers report failed writes instead of showing false success', () => {
    const failing = {
      setItem: () => {
        throw new Error('Storage full');
      },
    };
    expect(() => writeAlertZeroPreviewAdhocAlerts(failing, BASE_PATH, [alert])).toThrow(
      'Storage full'
    );
    const setItem = jest.fn();
    expect(() =>
      writeAlertZeroPreviewAdhocAlerts({ setItem }, BASE_PATH, [{ ...alert, id: '' }])
    ).toThrow();
    expect(setItem).not.toHaveBeenCalled();
  });

  it('announces a successful write in the same tab and stays quiet when the write fails', () => {
    const onChange = jest.fn();
    window.addEventListener(ALERTZERO_PREVIEW_CHANGE_EVENT, onChange);
    try {
      writeAlertZeroPreviewAdhocAlerts({ setItem: jest.fn() }, BASE_PATH, [alert]);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect((onChange.mock.calls[0][0] as CustomEvent<{ key: string }>).detail).toEqual({
        key: getAlertZeroPreviewAdhocStorageKey(BASE_PATH),
      });
      const failing = {
        setItem: () => {
          throw new Error('Storage full');
        },
      };
      expect(() => writeAlertZeroPreviewAdhocAlerts(failing, BASE_PATH, [alert])).toThrow(
        'Storage full'
      );
      expect(onChange).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(ALERTZERO_PREVIEW_CHANGE_EVENT, onChange);
    }
  });

  it('adds a new alert last and returns the same list for one already in it', () => {
    const first = addAlertZeroPreviewAdhocAlert([], alert);
    expect(first).toEqual([alert]);

    const second = addAlertZeroPreviewAdhocAlert(first, { ...alert, id: 'alert-b' });
    expect(second.map(({ id }) => id)).toEqual(['alert-a', 'alert-b']);
    expect(first).toHaveLength(1);

    expect(addAlertZeroPreviewAdhocAlert(second, { ...alert, ruleName: 'Renamed' })).toBe(second);
  });

  it('drops the oldest alert beyond 200', () => {
    const full = numbered(200);

    const next = addAlertZeroPreviewAdhocAlert(full, { ...alert, id: 'newest' });

    expect(next).toHaveLength(200);
    expect(next[0].id).toBe('alert-1');
    expect(next[199].id).toBe('newest');
  });
});
