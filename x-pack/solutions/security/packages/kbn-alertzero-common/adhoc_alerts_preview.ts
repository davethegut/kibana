/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { z, lazySchema } from '@kbn/zod/v4';
import { ALERTZERO_PREVIEW_CHANGE_EVENT } from './configuration_preview';

const MAX_ADHOC_ALERTS = 200;

/** One alert the customer asked AlertZero to investigate once, kept only in this browser. */
export interface AlertZeroPreviewAdhocAlert {
  id: string;
  ruleId: string;
  ruleName: string;
  /** The host, account or identity the alert is about, when known. */
  entity?: string;
  severity?: 'low' | 'medium' | 'high' | 'critical';
  /** Where the customer asked for the investigation. */
  origin: 'open_alerts' | 'alerts_page' | 'configuration';
}

const adhocAlertSchema = lazySchema(() =>
  z.object({
    id: z.string().min(1).max(512),
    ruleId: z.string().min(1).max(512),
    ruleName: z.string().min(1).max(1024),
    entity: z.string().min(1).max(1024).optional(),
    severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
    origin: z.enum(['open_alerts', 'alerts_page', 'configuration']),
  })
);

const adhocAlertsSchema = lazySchema(() => z.array(adhocAlertSchema).max(MAX_ADHOC_ALERTS));

const uniqueById = (
  alerts: readonly AlertZeroPreviewAdhocAlert[]
): AlertZeroPreviewAdhocAlert[] => [...new Map(alerts.map((alert) => [alert.id, alert])).values()];

/** Namespaces the one-off investigations the customer started to the current Kibana space. */
export const getAlertZeroPreviewAdhocStorageKey = (basePath: string): string =>
  `kbn:alertzero:configuration-preview-next:adhoc-alerts:v2:${basePath}`;

/** Reads the validated one-off investigations, oldest first, treating missing or invalid storage as none. */
export const readAlertZeroPreviewAdhocAlerts = (
  storage: { getItem: (key: string) => string | null },
  basePath: string
): AlertZeroPreviewAdhocAlert[] => {
  try {
    const raw = storage.getItem(getAlertZeroPreviewAdhocStorageKey(basePath));
    if (raw === null) return [];
    const parsed = adhocAlertsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? uniqueById(parsed.data) : [];
  } catch {
    return [];
  }
};

/** Saves the validated one-off investigations, surfacing storage failures to the caller. */
export const writeAlertZeroPreviewAdhocAlerts = (
  storage: { setItem: (key: string, value: string) => void },
  basePath: string,
  alerts: readonly AlertZeroPreviewAdhocAlert[]
): void => {
  const key = getAlertZeroPreviewAdhocStorageKey(basePath);
  storage.setItem(key, JSON.stringify(adhocAlertsSchema.parse(uniqueById(alerts))));
  // This package also loads outside the browser, where there is no window to notify.
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ALERTZERO_PREVIEW_CHANGE_EVENT, { detail: { key } }));
  }
};

/** Adds an investigation as the newest one, returning the same list when that alert is already in it. */
export const addAlertZeroPreviewAdhocAlert = (
  alerts: readonly AlertZeroPreviewAdhocAlert[],
  alert: AlertZeroPreviewAdhocAlert
): readonly AlertZeroPreviewAdhocAlert[] =>
  alerts.some(({ id }) => id === alert.id) ? alerts : [...alerts, alert].slice(-MAX_ADHOC_ALERTS);
