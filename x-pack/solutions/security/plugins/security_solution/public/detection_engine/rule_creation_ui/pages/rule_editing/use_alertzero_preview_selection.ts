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
  getAlertZeroPreviewStorageKey,
  readAlertZeroPreviewState,
} from '@kbn/alertzero-common';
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

const readRawState = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** Follows the raw saved preview state for a space, across tabs and after a write in this tab. */
export const useAlertZeroPreviewStoredState = (
  basePath: string,
  enabled: boolean
): string | null => {
  const key = getAlertZeroPreviewStorageKey(basePath);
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
