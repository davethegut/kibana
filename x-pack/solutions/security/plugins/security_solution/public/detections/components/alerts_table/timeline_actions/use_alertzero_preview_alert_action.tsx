/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useMemo } from 'react';
import { i18n } from '@kbn/i18n';
import { ALERT_RULE_NAME, ALERT_RULE_UUID, ALERT_SEVERITY } from '@kbn/rule-data-utils';
import {
  addAlertZeroPreviewAdhocAlert,
  createAlertZeroPreviewState,
  getAlertZeroPreviewStorageKey,
  readAlertZeroPreviewAdhocAlerts,
  readAlertZeroPreviewState,
  registerAlertZeroPreviewRule,
  writeAlertZeroPreviewAdhocAlerts,
  writeAlertZeroPreviewState,
} from '@kbn/alertzero-common';
import type { AlertZeroPreviewAdhocAlert } from '@kbn/alertzero-common';
import { useKibana } from '../../../../common/lib/kibana';
import { useAlertZeroPreviewUsage } from '../../../../detection_engine/rule_creation_ui/pages/rule_editing/use_alertzero_preview_selection';
import type { AlertTableContextMenuItem } from '../types';

export const ALERTZERO_PREVIEW_INVESTIGATE_ALERT_ACTION_ID = 'alertZeroPreviewInvestigateAlert';
export const ALERTZERO_PREVIEW_VIEW_ALERT_INVESTIGATION_ACTION_ID =
  'alertZeroPreviewViewAlertInvestigation';

const ALERTZERO_INVESTIGATIONS_PATH = '/app/alertzero/poc';
// The shared preview storage rejects longer values, so they are checked or shortened before a record is built.
const MAX_ID_LENGTH = 512;
const MAX_TEXT_LENGTH = 1024;

const copy = {
  investigate: i18n.translate(
    'xpack.securitySolution.detectionEngine.alerts.alertZeroPreview.investigate',
    { defaultMessage: 'Investigate with AlertZero' }
  ),
  view: i18n.translate('xpack.securitySolution.detectionEngine.alerts.alertZeroPreview.view', {
    defaultMessage: 'View AlertZero investigation',
  }),
  investigating: i18n.translate(
    'xpack.securitySolution.detectionEngine.alerts.alertZeroPreview.investigating',
    { defaultMessage: 'AlertZero is investigating this alert' }
  ),
  previewOnly: i18n.translate(
    'xpack.securitySolution.detectionEngine.alerts.alertZeroPreview.previewOnly',
    { defaultMessage: 'Local preview. No alert was changed.' }
  ),
  viewInvestigation: i18n.translate(
    'xpack.securitySolution.detectionEngine.alerts.alertZeroPreview.viewInvestigation',
    { defaultMessage: 'View investigation' }
  ),
  storageFailed: i18n.translate(
    'xpack.securitySolution.detectionEngine.alerts.alertZeroPreview.storageFailed',
    { defaultMessage: 'The AlertZero preview investigation could not be saved in this browser.' }
  ),
};

export interface AlertZeroPreviewAlertField {
  field: string;
  value?: readonly string[] | string | null;
}

const SEVERITIES: ReadonlyArray<NonNullable<AlertZeroPreviewAdhocAlert['severity']>> = [
  'low',
  'medium',
  'high',
  'critical',
];

const getFirstValue = (
  alertData: readonly AlertZeroPreviewAlertField[],
  fieldName: string
): string | undefined => {
  const value = alertData.find(({ field }) => field === fieldName)?.value;
  const first = typeof value === 'string' ? value : value?.[0];
  return typeof first === 'string' && first !== '' ? first : undefined;
};

/** Describes an alert already in memory as a one-off investigation, or nothing when it has no id or no rule. */
export const getAlertZeroPreviewAdhocAlert = (
  alertId: string | null | undefined,
  alertData: readonly AlertZeroPreviewAlertField[]
): AlertZeroPreviewAdhocAlert | undefined => {
  const ruleId = getFirstValue(alertData, ALERT_RULE_UUID);
  if (!alertId || !ruleId) return;
  if (alertId.length > MAX_ID_LENGTH || ruleId.length > MAX_ID_LENGTH) return;
  const entity = getFirstValue(alertData, 'host.name') ?? getFirstValue(alertData, 'user.name');
  const severity = SEVERITIES.find((known) => known === getFirstValue(alertData, ALERT_SEVERITY));
  return {
    id: alertId,
    ruleId,
    // An alert that does not carry its rule's name is still named by something the analyst can look up.
    ruleName: (getFirstValue(alertData, ALERT_RULE_NAME) ?? ruleId).slice(0, MAX_TEXT_LENGTH),
    ...(entity ? { entity: entity.slice(0, MAX_TEXT_LENGTH) } : {}),
    ...(severity ? { severity } : {}),
    origin: 'alerts_page',
  };
};

/** Builds the AlertZero address that opens the one-off investigation of an alert. */
export const getAlertZeroPreviewInvestigationPath = (alertId: string): string =>
  `${ALERTZERO_INVESTIGATIONS_PATH}?investigation=${encodeURIComponent(alertId)}`;

/** Saves a one-off investigation in this browser only, and makes its rule known to the preview so AlertZero can name and offer it. */
export const recordAlertZeroPreviewAdhocAlert = (
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  basePath: string,
  alert: AlertZeroPreviewAdhocAlert
): void => {
  const stateKey = getAlertZeroPreviewStorageKey(basePath);
  const previousRawState = storage.getItem(stateKey);
  const state = readAlertZeroPreviewState(storage, basePath) ?? createAlertZeroPreviewState();
  // What the preview already knows about a rule came from the rule itself, so it is kept.
  const isNewRule = !state.rules.some(({ id }) => id === alert.ruleId);
  if (isNewRule) {
    writeAlertZeroPreviewState(
      storage,
      basePath,
      registerAlertZeroPreviewRule(state, {
        id: alert.ruleId,
        label: alert.ruleName,
        enabled: true,
        alertsLast24h: 0,
        category: 'Detection Rules',
      })
    );
  }
  try {
    writeAlertZeroPreviewAdhocAlerts(
      storage,
      basePath,
      addAlertZeroPreviewAdhocAlert(readAlertZeroPreviewAdhocAlerts(storage, basePath), alert)
    );
  } catch (error) {
    // The rule saved a moment ago is taken back, so a failure leaves nothing recorded.
    if (isNewRule) {
      try {
        if (previousRawState === null) {
          storage.removeItem(stateKey);
        } else {
          storage.setItem(stateKey, previousRawState);
        }
      } catch {
        // Storage that refuses this too leaves the rule known but unselected, which changes nothing on screen.
      }
    }
    throw error;
  }
};

export interface UseAlertZeroPreviewAlertActionParams {
  /** The alert document id. */
  alertId: string | null | undefined;
  /** The alert as field and value pairs, already in memory on the row or in the flyout. */
  ecsData: readonly AlertZeroPreviewAlertField[];
  /** Closes the menu after the action is triggered. */
  onMenuItemClick: () => void;
}

/** Offers a development-only, one-off AlertZero investigation of an alert that writes only local browser state. */
export const useAlertZeroPreviewAlertAction = ({
  alertId,
  ecsData,
  onMenuItemClick,
}: UseAlertZeroPreviewAlertActionParams): {
  alertZeroPreviewActionItems: AlertTableContextMenuItem[];
} => {
  const { services } = useKibana();
  const { isInUse, adhocAlerts } = useAlertZeroPreviewUsage();
  const alert = useMemo(
    () => (isInUse ? getAlertZeroPreviewAdhocAlert(alertId, ecsData) : undefined),
    [alertId, ecsData, isInUse]
  );
  const isInvestigating = alert !== undefined && adhocAlerts.some(({ id }) => id === alert.id);

  const alertZeroPreviewActionItems: AlertTableContextMenuItem[] = useMemo(() => {
    if (!alert) return [];
    const {
      application,
      http,
      notifications: { toasts },
    } = services;
    const viewInvestigation = () =>
      application.navigateToUrl(
        http.basePath.prepend(getAlertZeroPreviewInvestigationPath(alert.id))
      );

    if (isInvestigating) {
      return [
        {
          key: ALERTZERO_PREVIEW_VIEW_ALERT_INVESTIGATION_ACTION_ID,
          name: copy.view,
          icon: 'sparkles',
          'data-test-subj': ALERTZERO_PREVIEW_VIEW_ALERT_INVESTIGATION_ACTION_ID,
          onClick: () => {
            onMenuItemClick();
            viewInvestigation();
          },
        },
      ];
    }

    return [
      {
        key: ALERTZERO_PREVIEW_INVESTIGATE_ALERT_ACTION_ID,
        name: copy.investigate,
        icon: 'sparkles',
        'data-test-subj': ALERTZERO_PREVIEW_INVESTIGATE_ALERT_ACTION_ID,
        onClick: () => {
          onMenuItemClick();
          try {
            recordAlertZeroPreviewAdhocAlert(window.localStorage, http.basePath.get(), alert);
          } catch {
            toasts.addDanger({ title: copy.storageFailed });
            return;
          }
          toasts.addSuccess({
            title: copy.investigating,
            text: copy.previewOnly,
            actionProps: {
              primary: { children: copy.viewInvestigation, onClick: viewInvestigation },
            },
          });
        },
      },
    ];
  }, [alert, isInvestigating, onMenuItemClick, services]);

  return { alertZeroPreviewActionItems };
};
