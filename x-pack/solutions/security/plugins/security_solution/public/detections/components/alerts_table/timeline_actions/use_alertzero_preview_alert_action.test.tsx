/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { renderHook } from '@testing-library/react';
import {
  createAlertZeroPreviewState,
  getAlertZeroPreviewAdhocStorageKey,
  getAlertZeroPreviewStorageKey,
  readAlertZeroPreviewAdhocAlerts,
  readAlertZeroPreviewState,
  registerAlertZeroPreviewRule,
  writeAlertZeroPreviewAdhocAlerts,
  writeAlertZeroPreviewState,
} from '@kbn/alertzero-common';
import type { AlertZeroPreviewAdhocAlert } from '@kbn/alertzero-common';
import { useAlertZeroPreviewUsage } from '../../../../detection_engine/rule_creation_ui/pages/rule_editing/use_alertzero_preview_selection';
import {
  getAlertZeroPreviewAdhocAlert,
  getAlertZeroPreviewInvestigationPath,
  recordAlertZeroPreviewAdhocAlert,
  useAlertZeroPreviewAlertAction,
} from './use_alertzero_preview_alert_action';

const BASE_PATH = '/s/preview-test';
const mockNavigateToUrl = jest.fn();
const mockAddSuccess = jest.fn();
const mockAddDanger = jest.fn();
const mockServices = {
  application: { navigateToUrl: mockNavigateToUrl },
  http: { basePath: { get: () => BASE_PATH, prepend: (path: string) => `${BASE_PATH}${path}` } },
  notifications: { toasts: { addSuccess: mockAddSuccess, addDanger: mockAddDanger } },
};

jest.mock('../../../../common/lib/kibana', () => ({
  useKibana: () => ({ services: mockServices }),
}));
jest.mock(
  '../../../../detection_engine/rule_creation_ui/pages/rule_editing/use_alertzero_preview_selection'
);

const mockUseAlertZeroPreviewUsage = jest.mocked(useAlertZeroPreviewUsage);

const alertData = [
  { field: '_id', value: 'alert-id-1' },
  { field: 'kibana.alert.rule.uuid', value: ['rule-uuid-1'] },
  { field: 'kibana.alert.rule.name', value: ['Malware Prevention Alert'] },
  { field: 'kibana.alert.severity', value: ['high'] },
  { field: 'host.name', value: ['host-7'] },
  { field: 'user.name', value: ['SYSTEM'] },
];
const without = (...fields: string[]) => alertData.filter(({ field }) => !fields.includes(field));
const expectedAlert: AlertZeroPreviewAdhocAlert = {
  id: 'alert-id-1',
  ruleId: 'rule-uuid-1',
  ruleName: 'Malware Prevention Alert',
  entity: 'host-7',
  severity: 'high',
  origin: 'alerts_page',
};
const savedAlerts = () => readAlertZeroPreviewAdhocAlerts(window.localStorage, BASE_PATH);
const savedState = () => readAlertZeroPreviewState(window.localStorage, BASE_PATH);

describe('getAlertZeroPreviewAdhocAlert', () => {
  it('describes the alert by its id, rule, host and severity', () => {
    expect(getAlertZeroPreviewAdhocAlert('alert-id-1', alertData)).toEqual(expectedAlert);
  });

  it('falls back to the user when the alert names no host, and leaves the entity out when it names neither', () => {
    expect(getAlertZeroPreviewAdhocAlert('alert-id-1', without('host.name'))?.entity).toBe(
      'SYSTEM'
    );
    expect(getAlertZeroPreviewAdhocAlert('alert-id-1', without('host.name', 'user.name'))).toEqual({
      id: 'alert-id-1',
      ruleId: 'rule-uuid-1',
      ruleName: 'Malware Prevention Alert',
      severity: 'high',
      origin: 'alerts_page',
    });
  });

  it('keeps only one of the four known severities', () => {
    const withSeverity = (value: string[] | null) =>
      getAlertZeroPreviewAdhocAlert('alert-id-1', [
        ...without('kibana.alert.severity'),
        { field: 'kibana.alert.severity', value },
      ]);

    expect(withSeverity(['critical'])?.severity).toBe('critical');
    expect(withSeverity(['low'])?.severity).toBe('low');
    expect(withSeverity(['informational'])).not.toHaveProperty('severity');
    expect(withSeverity([])).not.toHaveProperty('severity');
    expect(withSeverity(null)).not.toHaveProperty('severity');
  });

  it('reads a value given as a plain string, as the row data gives some fields', () => {
    expect(
      getAlertZeroPreviewAdhocAlert('alert-id-1', [
        { field: 'kibana.alert.rule.uuid', value: 'rule-uuid-1' },
        { field: 'kibana.alert.rule.name', value: 'Plain name' },
      ])
    ).toEqual({
      id: 'alert-id-1',
      ruleId: 'rule-uuid-1',
      ruleName: 'Plain name',
      origin: 'alerts_page',
    });
  });

  it('names the alert by its rule id when the rule name is missing', () => {
    expect(
      getAlertZeroPreviewAdhocAlert('alert-id-1', without('kibana.alert.rule.name'))?.ruleName
    ).toBe('rule-uuid-1');
  });

  it('describes nothing without an alert id or a rule id', () => {
    expect(getAlertZeroPreviewAdhocAlert(undefined, alertData)).toBeUndefined();
    expect(getAlertZeroPreviewAdhocAlert(null, alertData)).toBeUndefined();
    expect(getAlertZeroPreviewAdhocAlert('', alertData)).toBeUndefined();
    expect(
      getAlertZeroPreviewAdhocAlert('alert-id-1', without('kibana.alert.rule.uuid'))
    ).toBeUndefined();
    expect(getAlertZeroPreviewAdhocAlert('alert-id-1', [])).toBeUndefined();
  });

  it('builds only records the shared storage accepts', () => {
    expect(getAlertZeroPreviewAdhocAlert('a'.repeat(513), alertData)).toBeUndefined();
    const long = getAlertZeroPreviewAdhocAlert('alert-id-1', [
      { field: 'kibana.alert.rule.uuid', value: ['rule-uuid-1'] },
      { field: 'kibana.alert.rule.name', value: ['n'.repeat(2000)] },
      { field: 'host.name', value: ['h'.repeat(2000)] },
    ]);
    if (!long) throw new Error('No record');

    expect(long.ruleName).toHaveLength(1024);
    expect(long.entity).toHaveLength(1024);
    const setItem = jest.fn();
    expect(() => writeAlertZeroPreviewAdhocAlerts({ setItem }, BASE_PATH, [long])).not.toThrow();
  });
});

describe('getAlertZeroPreviewInvestigationPath', () => {
  it('names the alert in the AlertZero address, encoded', () => {
    expect(getAlertZeroPreviewInvestigationPath('a/b c&d')).toBe(
      '/app/alertzero/poc?investigation=a%2Fb%20c%26d'
    );
  });
});

describe('recordAlertZeroPreviewAdhocAlert', () => {
  beforeEach(() => window.localStorage.clear());

  it('saves the alert and makes its rule known without selecting it', () => {
    recordAlertZeroPreviewAdhocAlert(window.localStorage, BASE_PATH, expectedAlert);

    expect(savedAlerts()).toEqual([expectedAlert]);
    expect(savedState()?.rules).toEqual([
      {
        id: 'rule-uuid-1',
        label: 'Malware Prevention Alert',
        enabled: true,
        alertsLast24h: 0,
        category: 'Detection Rules',
        source: 'detection_rules',
      },
    ]);
    expect(savedState()?.scope.ruleIds).toEqual([]);
  });

  it('keeps earlier alerts, the saved selection and what the preview already knows about the rule', () => {
    const known = registerAlertZeroPreviewRule(
      {
        ...createAlertZeroPreviewState(),
        scope: {
          enabled: false,
          mode: 'selected',
          ruleIds: ['other'],
          excludeBuildingBlocks: true,
        },
      },
      { id: 'rule-uuid-1', label: 'Name on the rule page', enabled: false, alertsLast24h: 0 }
    );
    writeAlertZeroPreviewState(window.localStorage, BASE_PATH, known);
    const earlier = { ...expectedAlert, id: 'earlier' };
    writeAlertZeroPreviewAdhocAlerts(window.localStorage, BASE_PATH, [earlier]);

    recordAlertZeroPreviewAdhocAlert(window.localStorage, BASE_PATH, expectedAlert);
    recordAlertZeroPreviewAdhocAlert(window.localStorage, BASE_PATH, expectedAlert);

    expect(savedAlerts()).toEqual([earlier, expectedAlert]);
    expect(savedState()).toEqual(known);
  });

  it('keeps each space separate', () => {
    recordAlertZeroPreviewAdhocAlert(window.localStorage, BASE_PATH, expectedAlert);

    expect(readAlertZeroPreviewAdhocAlerts(window.localStorage, '/s/other')).toEqual([]);
    expect(readAlertZeroPreviewState(window.localStorage, '/s/other')).toBeUndefined();
  });

  describe('when the browser saves the rule but not the alert', () => {
    const createStorage = (initial: Array<[string, string]> = []) => {
      const values = new Map<string, string>(initial);
      return {
        values,
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => {
          if (key === getAlertZeroPreviewAdhocStorageKey(BASE_PATH)) {
            throw new Error('Storage full');
          }
          values.set(key, value);
        },
        removeItem: (key: string) => {
          values.delete(key);
        },
      };
    };

    it('records nothing, and leaves no preview state behind where there was none', () => {
      const storage = createStorage();

      expect(() => recordAlertZeroPreviewAdhocAlert(storage, BASE_PATH, expectedAlert)).toThrow(
        'Storage full'
      );
      expect(readAlertZeroPreviewAdhocAlerts(storage, BASE_PATH)).toEqual([]);
      expect(storage.values.size).toBe(0);
    });

    it('puts the saved preview state back exactly as it was', () => {
      const stateKey = getAlertZeroPreviewStorageKey(BASE_PATH);
      const previous = JSON.stringify({
        ...createAlertZeroPreviewState(),
        scope: { enabled: true, mode: 'selected', ruleIds: ['other'] },
      });
      const storage = createStorage([[stateKey, previous]]);

      expect(() => recordAlertZeroPreviewAdhocAlert(storage, BASE_PATH, expectedAlert)).toThrow(
        'Storage full'
      );
      expect(storage.values.get(stateKey)).toBe(previous);
      expect(readAlertZeroPreviewAdhocAlerts(storage, BASE_PATH)).toEqual([]);
    });
  });

  it('writes nothing at all when the rule cannot be saved', () => {
    const setItem = jest.fn(() => {
      throw new Error('Storage full');
    });

    expect(() =>
      recordAlertZeroPreviewAdhocAlert(
        { getItem: () => null, setItem, removeItem: jest.fn() },
        BASE_PATH,
        expectedAlert
      )
    ).toThrow('Storage full');
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(setItem).toHaveBeenCalledWith(
      getAlertZeroPreviewStorageKey(BASE_PATH),
      expect.any(String)
    );
  });
});

describe('useAlertZeroPreviewAlertAction', () => {
  const onMenuItemClick = jest.fn();
  const renderAction = (
    overrides: Partial<Parameters<typeof useAlertZeroPreviewAlertAction>[0]> = {}
  ) =>
    renderHook(() =>
      useAlertZeroPreviewAlertAction({
        alertId: 'alert-id-1',
        ecsData: alertData,
        onMenuItemClick,
        ...overrides,
      })
    ).result.current.alertZeroPreviewActionItems;
  const click = (item: { onClick?: unknown }) => (item.onClick as () => void)();
  const investigationUrl = `${BASE_PATH}/app/alertzero/poc?investigation=alert-id-1`;

  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    mockUseAlertZeroPreviewUsage.mockReturnValue({ isInUse: true, adhocAlerts: [] });
  });

  it('adds nothing to the menu while the preview is not in use', () => {
    mockUseAlertZeroPreviewUsage.mockReturnValue({ isInUse: false, adhocAlerts: [] });
    const getItem = jest.spyOn(Storage.prototype, 'getItem');

    expect(renderAction()).toEqual([]);
    expect(getItem).not.toHaveBeenCalled();
    getItem.mockRestore();
  });

  it('adds nothing for a document with no id or no rule', () => {
    expect(renderAction({ alertId: undefined })).toEqual([]);
    expect(renderAction({ ecsData: without('kibana.alert.rule.uuid') })).toEqual([]);
  });

  it('offers to investigate an alert that was not picked yet', () => {
    const items = renderAction();

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: 'alertZeroPreviewInvestigateAlert',
      name: 'Investigate with AlertZero',
      'data-test-subj': 'alertZeroPreviewInvestigateAlert',
    });
  });

  it('records the alert locally, closes the menu and says so, leaving the analyst on the page', () => {
    click(renderAction()[0]);

    expect(onMenuItemClick).toHaveBeenCalledTimes(1);
    expect(savedAlerts()).toEqual([expectedAlert]);
    expect(savedState()?.rules.map(({ id, label }) => ({ id, label }))).toEqual([
      { id: 'rule-uuid-1', label: 'Malware Prevention Alert' },
    ]);
    expect(savedState()?.scope.ruleIds).toEqual([]);
    expect(mockAddSuccess).toHaveBeenCalledTimes(1);
    expect(mockAddSuccess).toHaveBeenCalledWith({
      title: 'AlertZero is investigating this alert',
      text: 'Local preview. No alert was changed.',
      actionProps: { primary: { children: 'View investigation', onClick: expect.any(Function) } },
    });
    expect(mockAddDanger).not.toHaveBeenCalled();
    expect(mockNavigateToUrl).not.toHaveBeenCalled();
  });

  it('links the confirmation to the investigation in AlertZero', () => {
    click(renderAction()[0]);

    mockAddSuccess.mock.calls[0][0].actionProps.primary.onClick();

    expect(mockNavigateToUrl).toHaveBeenCalledWith(investigationUrl);
  });

  it('encodes the alert id in the link', () => {
    click(renderAction({ alertId: 'id with/slash' })[0]);

    mockAddSuccess.mock.calls[0][0].actionProps.primary.onClick();

    expect(mockNavigateToUrl).toHaveBeenCalledWith(
      `${BASE_PATH}/app/alertzero/poc?investigation=id%20with%2Fslash`
    );
  });

  it('leads to the investigation of an alert that was already picked, changing nothing', () => {
    mockUseAlertZeroPreviewUsage.mockReturnValue({ isInUse: true, adhocAlerts: [expectedAlert] });
    const items = renderAction();

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: 'alertZeroPreviewViewAlertInvestigation',
      name: 'View AlertZero investigation',
      'data-test-subj': 'alertZeroPreviewViewAlertInvestigation',
    });

    click(items[0]);

    expect(onMenuItemClick).toHaveBeenCalledTimes(1);
    expect(mockNavigateToUrl).toHaveBeenCalledWith(investigationUrl);
    expect(mockAddSuccess).not.toHaveBeenCalled();
    expect(savedAlerts()).toEqual([]);
  });

  it('still offers an alert when only other alerts were picked', () => {
    mockUseAlertZeroPreviewUsage.mockReturnValue({
      isInUse: true,
      adhocAlerts: [{ ...expectedAlert, id: 'another-alert' }],
    });

    expect(renderAction()[0].key).toBe('alertZeroPreviewInvestigateAlert');
  });

  it('reports a storage failure and records nothing', () => {
    const [item] = renderAction();
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage full');
    });
    try {
      click(item);
    } finally {
      setItem.mockRestore();
    }

    expect(onMenuItemClick).toHaveBeenCalledTimes(1);
    expect(mockAddDanger).toHaveBeenCalledWith({
      title: 'The AlertZero preview investigation could not be saved in this browser.',
    });
    expect(mockAddSuccess).not.toHaveBeenCalled();
    expect(savedAlerts()).toEqual([]);
    expect(savedState()).toBeUndefined();
  });
});
