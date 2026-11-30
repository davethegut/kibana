/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import {
  DEFAULT_DEMO_OPEN_ALERT_SORT,
  DEMO_OPEN_ALERTS,
  getLegacyAdhocAlertsStorageKey,
  sortDemoOpenAlerts,
  toDemoAdhocAlertRecord,
} from './demo_adhoc_alerts';
import { DEMO_DETECTION_RULES } from './demo_detection_rules';

describe('demo ad hoc alerts', () => {
  it('lists open alerts newest first, each from an enabled rule in the sample catalog', () => {
    const minutes = DEMO_OPEN_ALERTS.map(({ minutesAgo }) => minutesAgo);
    expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
    for (const { ruleId, rule } of DEMO_OPEN_ALERTS) {
      const catalogRule = DEMO_DETECTION_RULES.find(({ id }) => id === ruleId);
      expect(catalogRule).toMatchObject({ enabled: true, label: rule });
    }
    expect(new Set(DEMO_OPEN_ALERTS.map(({ id }) => id)).size).toBe(DEMO_OPEN_ALERTS.length);
  });

  describe('sorting', () => {
    const ids = (field: 'severity' | 'minutesAgo', direction: 'asc' | 'desc') =>
      sortDemoOpenAlerts(DEMO_OPEN_ALERTS, { field, direction }).map(({ id }) => id);

    it('shows the highest severity first by default, newest first within a severity', () => {
      expect(
        sortDemoOpenAlerts(DEMO_OPEN_ALERTS, DEFAULT_DEMO_OPEN_ALERT_SORT).map(({ id }) => id)
      ).toEqual(['alert-1', 'alert-2', 'alert-4', 'alert-3', 'alert-5', 'alert-6']);
    });

    it('reverses severity while still breaking ties newest first', () => {
      expect(ids('severity', 'asc')).toEqual([
        'alert-3',
        'alert-5',
        'alert-6',
        'alert-2',
        'alert-4',
        'alert-1',
      ]);
    });

    it('treats descending on the created column as newest first', () => {
      expect(ids('minutesAgo', 'desc')).toEqual(DEMO_OPEN_ALERTS.map(({ id }) => id));
      expect(ids('minutesAgo', 'asc')).toEqual(DEMO_OPEN_ALERTS.map(({ id }) => id).reverse());
    });

    it('leaves the sample list itself in its original order', () => {
      const before = DEMO_OPEN_ALERTS.map(({ id }) => id);
      sortDemoOpenAlerts(DEMO_OPEN_ALERTS, { field: 'severity', direction: 'asc' });
      expect(DEMO_OPEN_ALERTS.map(({ id }) => id)).toEqual(before);
    });
  });

  it('keeps the earlier list of each space apart, so Reset demo clears only its own', () => {
    expect(getLegacyAdhocAlertsStorageKey('/s/a')).not.toBe(getLegacyAdhocAlertsStorageKey('/s/b'));
  });

  it('describes a sample alert as a one-off investigation with its rule, entity and severity', () => {
    expect(toDemoAdhocAlertRecord(DEMO_OPEN_ALERTS[0], 'open_alerts')).toEqual({
      id: 'alert-1',
      ruleId: 'endpoint',
      ruleName: DEMO_OPEN_ALERTS[0].rule,
      entity: 'ws-014',
      severity: 'critical',
      origin: 'open_alerts',
    });
    expect(toDemoAdhocAlertRecord(DEMO_OPEN_ALERTS[3], 'configuration')).toMatchObject({
      id: 'alert-4',
      ruleId: 'sample-windows-1',
      origin: 'configuration',
    });
  });
});
