/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ALERTZERO_PREVIEW_CHANGE_EVENT,
  getAlertZeroPreviewAdhocStorageKey,
  getAlertZeroPreviewStorageKey,
  readAlertZeroPreviewAdhocAlerts,
  readAlertZeroPreviewState,
} from '@kbn/alertzero-common';
import type { AlertZeroPreviewAdhocAlert } from '@kbn/alertzero-common';
import { useKibana } from '../../../../common/lib/kibana';

export interface AlertZeroPreviewSelection {
  /** True only in a development build that has the preview flag in the URL or a saved selection. */
  isActive: boolean;
  isSelected: (ruleId: string) => boolean;
  /** True when the customer paused AlertZero; the selection is kept. */
  isPaused: boolean;
}

const INACTIVE_SELECTION: AlertZeroPreviewSelection = {
  isActive: false,
  isSelected: () => false,
  isPaused: false,
};

/** Turns the raw saved preview state into the selection the Detection rules pages show. */
export const getAlertZeroPreviewSelection = ({
  raw,
  basePath,
  search,
  isDevelopment,
}: {
  raw: string | null;
  basePath: string;
  search: string;
  isDevelopment: boolean;
}): AlertZeroPreviewSelection => {
  if (!isDevelopment) return INACTIVE_SELECTION;
  const scope = readAlertZeroPreviewState({ getItem: () => raw }, basePath)?.scope;
  const ruleIds = new Set(scope?.ruleIds ?? []);
  const hasFlag = new URLSearchParams(search).get('alertZeroPreview') === 'true';
  // Developers who never used the preview have no flag and no selection, so they see nothing.
  if (!hasFlag && ruleIds.size === 0) return INACTIVE_SELECTION;
  return {
    isActive: true,
    isSelected: (ruleId) => ruleIds.has(ruleId),
    isPaused: scope?.enabled === false,
  };
};

export interface AlertZeroPreviewUsage {
  /** True only in a development build that has the preview flag in the URL, a saved selection or a one-off investigation. */
  isInUse: boolean;
  /** The alerts the customer asked AlertZero to investigate once. Empty when the preview is not in use. */
  adhocAlerts: readonly AlertZeroPreviewAdhocAlert[];
}

const NOT_IN_USE: AlertZeroPreviewUsage = { isInUse: false, adhocAlerts: [] };

/** Decides whether the Alerts page shows the preview: the Detection rules conditions, or a one-off investigation already started. */
export const getAlertZeroPreviewUsage = ({
  rawSelection,
  rawAdhocAlerts,
  basePath,
  search,
  isDevelopment,
}: {
  rawSelection: string | null;
  rawAdhocAlerts: string | null;
  basePath: string;
  search: string;
  isDevelopment: boolean;
}): AlertZeroPreviewUsage => {
  if (!isDevelopment) return NOT_IN_USE;
  const adhocAlerts = readAlertZeroPreviewAdhocAlerts({ getItem: () => rawAdhocAlerts }, basePath);
  const { isActive } = getAlertZeroPreviewSelection({
    raw: rawSelection,
    basePath,
    search,
    isDevelopment,
  });
  return isActive || adhocAlerts.length > 0 ? { isInUse: true, adhocAlerts } : NOT_IN_USE;
};

const readRawState = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const useStoredValue = (key: string, enabled: boolean): string | null => {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!enabled) return () => {};
      // A cleared storage reports a null key.
      const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === key) onChange();
      };
      window.addEventListener('storage', onStorage);
      window.addEventListener(ALERTZERO_PREVIEW_CHANGE_EVENT, onChange);
      return () => {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener(ALERTZERO_PREVIEW_CHANGE_EVENT, onChange);
      };
    },
    [enabled, key]
  );
  // The snapshot is the raw string, so it only changes identity when the stored value changes.
  const getSnapshot = useCallback(() => (enabled ? readRawState(key) : null), [enabled, key]);
  return useSyncExternalStore(subscribe, getSnapshot);
};

/** Follows the raw saved preview state for a space, across tabs and after a write in this tab. */
export const useAlertZeroPreviewStoredState = (basePath: string, enabled: boolean): string | null =>
  useStoredValue(getAlertZeroPreviewStorageKey(basePath), enabled);

/** Returns the development-only AlertZero preview selection saved in this browser for the current space. */
export const useAlertZeroPreviewSelection = (): AlertZeroPreviewSelection => {
  const basePath = useKibana().services.http.basePath.get();
  const { search } = useLocation();
  const isDevelopment = process.env.NODE_ENV === 'development';
  const raw = useAlertZeroPreviewStoredState(basePath, isDevelopment);
  return useMemo(
    () => getAlertZeroPreviewSelection({ raw, basePath, search, isDevelopment }),
    [basePath, isDevelopment, raw, search]
  );
};

/** Returns whether the development-only AlertZero preview is in use in this browser for the current space, with its one-off investigations. */
export const useAlertZeroPreviewUsage = (): AlertZeroPreviewUsage => {
  const { http } = useKibana().services;
  const isDevelopment = process.env.NODE_ENV === 'development';
  // Every alert row and flyout calls this, so nothing is read outside a development build.
  const basePath = isDevelopment ? http.basePath.get() : '';
  const rawSelection = useAlertZeroPreviewStoredState(basePath, isDevelopment);
  const rawAdhocAlerts = useStoredValue(
    getAlertZeroPreviewAdhocStorageKey(basePath),
    isDevelopment
  );
  // The alert flyout can render outside the page's router, so the flag is read from the address bar.
  const search = isDevelopment ? window.location.search : '';
  return useMemo(
    () =>
      getAlertZeroPreviewUsage({ rawSelection, rawAdhocAlerts, basePath, search, isDevelopment }),
    [basePath, isDevelopment, rawAdhocAlerts, rawSelection, search]
  );
};
