/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import type { EuiContextMenuPanelDescriptor } from '@elastic/eui';
import { i18n } from '@kbn/i18n';
import {
  createAlertZeroPreviewState,
  readAlertZeroPreviewState,
  updateAlertZeroPreviewRule,
  writeAlertZeroPreviewState,
} from '@kbn/alertzero-common';
import type { AlertZeroPreviewRule, AlertZeroPreviewState } from '@kbn/alertzero-common';
import { convertRulesFilterToKQL } from '../../../../../../common/detection_engine/rule_management/rule_filtering';
import { useKibana } from '../../../../../common/lib/kibana';
import { useAppToasts } from '../../../../../common/hooks/use_app_toasts';
import { fetchSearchRules } from '../../../../rule_management/api/api';
import type {
  FetchSearchRulesProps,
  FilterOptions,
  SortingOptions,
} from '../../../../rule_management/logic/types';
import { getGapRange } from '../../../../rule_gaps/api/hooks/utils';
import { defaultRangeValue } from '../../../../rule_gaps/constants';
import { useGapAutoFillSchedulerContext } from '../../../../rule_gaps/context/gap_auto_fill_scheduler_context';
import { useRulesTableContext } from '../rules_table/rules_table_context';

const ALERTZERO_CONFIGURATION_PATH = '/app/alertzero/watches/configuration-preview-next';
// The rule search stops honouring `page` at 10,000 results and local storage holds a bounded list, so the preview stays well below both.
const MATCHING_RULES_PAGE_SIZE = 500;
const MATCHING_RULES_LIMIT = 2000;

const copy = {
  investigate: i18n.translate(
    'xpack.securitySolution.detectionEngine.rules.alertZeroPreview.investigate',
    { defaultMessage: 'Investigate automatically with AlertZero' }
  ),
  stop: i18n.translate('xpack.securitySolution.detectionEngine.rules.alertZeroPreview.stop', {
    defaultMessage: 'Stop investigating automatically with AlertZero',
  }),
  tooManyTitle: i18n.translate(
    'xpack.securitySolution.detectionEngine.rules.alertZeroPreview.tooManyTitle',
    { defaultMessage: 'Too many rules match' }
  ),
  tooManyText: i18n.translate(
    'xpack.securitySolution.detectionEngine.rules.alertZeroPreview.tooManyText',
    {
      defaultMessage:
        'This preview can select at most {limit, number} rules at once. Narrow the filters and try again. No rules were changed.',
      values: { limit: MATCHING_RULES_LIMIT },
    }
  ),
  listFailed: i18n.translate(
    'xpack.securitySolution.detectionEngine.rules.alertZeroPreview.listFailed',
    { defaultMessage: 'The matching rules could not be listed. No rules were changed.' }
  ),
  storageFailed: i18n.translate(
    'xpack.securitySolution.detectionEngine.rules.alertZeroPreview.storageFailed',
    { defaultMessage: 'The AlertZero preview selection could not be saved in this browser.' }
  ),
  viewConfiguration: i18n.translate(
    'xpack.securitySolution.detectionEngine.rules.alertZeroPreview.viewConfiguration',
    { defaultMessage: 'View AlertZero configuration' }
  ),
  previewOnly: i18n.translate(
    'xpack.securitySolution.detectionEngine.rules.alertZeroPreview.previewOnly',
    { defaultMessage: 'Local preview. No detection rules were changed.' }
  ),
};

export interface AlertZeroPreviewBulkRule {
  id: string;
  name: string;
  enabled: boolean;
}

export interface AlertZeroPreviewBulkResult {
  state: AlertZeroPreviewState;
  changed: number;
  skippedDisabled: number;
}

/** Adds or removes only the rules the customer selected, skipping disabled rules that were never selected. */
export const applyAlertZeroPreviewSelection = (
  previous: AlertZeroPreviewState,
  rules: readonly AlertZeroPreviewBulkRule[],
  included: boolean
): AlertZeroPreviewBulkResult => {
  let state = previous;
  let selectedIds = new Set(previous.scope.ruleIds);
  let knownRules: AlertZeroPreviewRule[] | undefined;
  let knownRuleIndexes = new Map<string, number>();
  let changed = 0;
  let skippedDisabled = 0;

  for (const { id, name, enabled } of rules) {
    const isIncluded = selectedIds.has(id);
    if (included && !enabled && !isIncluded) {
      skippedDisabled += 1;
    } else if (included !== isIncluded) {
      changed += 1;
      const rule = { id, label: name, enabled, alertsLast24h: 0, category: 'Detection Rules' };
      if (!knownRules) {
        // The first change goes through the shared helper, which also converts legacy state; later ones reuse its lookups so a large selection stays linear.
        state = updateAlertZeroPreviewRule(previous, rule, included);
        selectedIds = new Set(state.scope.ruleIds);
        knownRules = [...state.rules];
        knownRuleIndexes = new Map(knownRules.map((known, index) => [known.id, index]));
      } else {
        const index = knownRuleIndexes.get(id);
        // Like the shared helper, removing a rule the preview never knew changes nothing.
        if (index !== undefined || included) {
          const nextRule = {
            ...(index === undefined ? {} : knownRules[index]),
            ...rule,
            source: 'detection_rules' as const,
          };
          if (index === undefined) {
            knownRuleIndexes.set(id, knownRules.length);
            knownRules.push(nextRule);
          } else {
            knownRules[index] = nextRule;
          }
          if (included) {
            selectedIds.add(id);
          } else {
            selectedIds.delete(id);
          }
        }
      }
    }
  }

  return {
    state: knownRules
      ? { ...state, rules: knownRules, scope: { ...state.scope, ruleIds: [...selectedIds] } }
      : previous,
    changed,
    skippedDisabled,
  };
};

type MatchingRulesSearchArgs = Omit<FetchSearchRulesProps, 'pagination' | 'signal'>;

/** Builds the search the rules table sends for its current filters, so "all matching rules" means the same rules here. */
export const getMatchingRulesSearchArgs = ({
  filterOptions,
  sortingOptions,
  activeSchedulerId,
}: {
  filterOptions: FilterOptions;
  sortingOptions: SortingOptions;
  activeSchedulerId?: string;
}): MatchingRulesSearchArgs => {
  const searchTerm = filterOptions.filter?.trim();
  const structuredKql = convertRulesFilterToKQL({ ...filterOptions, filter: '' });

  const shouldApplyGaps = Boolean(filterOptions.gapFillStatuses?.length);
  const gapRange = shouldApplyGaps ? getGapRange(defaultRangeValue) : undefined;

  return {
    ...(structuredKql !== '' ? { filter: { term: structuredKql, mode: 'KQL' as const } } : {}),
    sort_field: sortingOptions.field,
    sort_order: sortingOptions.order,
    ...(searchTerm !== '' ? { search: { term: searchTerm, mode: 'legacy' as const } } : {}),
    ...(shouldApplyGaps ? { gap_fill_statuses: filterOptions.gapFillStatuses } : {}),
    ...(gapRange ? { gaps_range_start: gapRange.start, gaps_range_end: gapRange.end } : {}),
    ...(activeSchedulerId ? { gap_auto_fill_scheduler_id: activeSchedulerId } : {}),
  };
};

export interface AlertZeroPreviewMatchingRules {
  rules: AlertZeroPreviewBulkRule[];
  /** True when more rules match than the preview can select at once; `rules` is then empty. */
  isOverLimit: boolean;
}

export type FetchMatchingRulesPage = (pagination: {
  page: number;
  perPage: number;
}) => Promise<{ data: readonly AlertZeroPreviewBulkRule[]; total: number }>;

/** Lists every rule a search matches one page at a time, without duplicates, and gives up when more match than the limit. */
export const fetchAllMatchingRules = async (
  fetchPage: FetchMatchingRulesPage,
  {
    perPage = MATCHING_RULES_PAGE_SIZE,
    limit = MATCHING_RULES_LIMIT,
  }: { perPage?: number; limit?: number } = {}
): Promise<AlertZeroPreviewMatchingRules> => {
  const rulesById = new Map<string, AlertZeroPreviewBulkRule>();

  // Every page re-checks the total against the limit, so the loop ends within `limit / perPage` requests.
  for (let page = 1; ; page += 1) {
    const { data, total } = await fetchPage({ page, perPage });
    if (total > limit) return { rules: [], isOverLimit: true };
    for (const { id, name, enabled } of data) {
      rulesById.set(id, { id, name, enabled });
    }
    if (data.length < perPage || page * perPage >= total) {
      // Pages can overlap or fall short when rules change mid-listing; a partial list is never applied.
      if (rulesById.size < total) throw new Error('The list of matching rules is incomplete');
      return { rules: [...rulesById.values()], isOverLimit: false };
    }
  }
};

type GetBulkItemsPopoverContent = (closePopover: () => void) => EuiContextMenuPanelDescriptor[];

/** Adds development-only AlertZero preview actions that write only local browser state, making one read-only, paged call to list rules when all matching rules are selected. */
export const useAlertZeroPreviewBulkActions = (
  getNativeBulkItems: GetBulkItemsPopoverContent
): GetBulkItemsPopoverContent => {
  const location = useLocation();
  const isAlertZeroPreview =
    process.env.NODE_ENV === 'development' &&
    new URLSearchParams(location.search).get('alertZeroPreview') === 'true';
  const {
    services: { http, application },
  } = useKibana();
  const toasts = useAppToasts();
  const {
    state: { filterOptions, isAllSelected, rules, selectedRuleIds, sortingOptions },
    actions: { clearRulesSelection, setIsPreflightInProgress },
  } = useRulesTableContext();
  const { scheduler } = useGapAutoFillSchedulerContext();
  const activeSchedulerId = scheduler?.enabled ? scheduler.id : undefined;

  const getPreviewBulkItems = useCallback<GetBulkItemsPopoverContent>(
    (closePopover) => {
      const selectedRules = rules.filter(({ id }) => selectedRuleIds.includes(id));
      const basePath = http.basePath.get();

      const listMatchingRules = async (): Promise<AlertZeroPreviewBulkRule[] | undefined> => {
        const searchArgs = getMatchingRulesSearchArgs({
          filterOptions,
          sortingOptions,
          activeSchedulerId,
        });
        setIsPreflightInProgress(true);
        try {
          const matching = await fetchAllMatchingRules((pagination) =>
            fetchSearchRules({ ...searchArgs, pagination })
          );
          if (matching.isOverLimit) {
            toasts.addWarning({ title: copy.tooManyTitle, text: copy.tooManyText });
            return;
          }
          return matching.rules;
        } catch (error) {
          toasts.addError(error, { title: copy.listFailed });
        } finally {
          setIsPreflightInProgress(false);
        }
      };

      const updateSelection = (included: boolean) => async () => {
        closePopover();
        const targetRules = isAllSelected ? await listMatchingRules() : selectedRules;
        if (!targetRules) return;
        try {
          const { state, changed, skippedDisabled } = applyAlertZeroPreviewSelection(
            readAlertZeroPreviewState(window.localStorage, basePath) ??
              createAlertZeroPreviewState(),
            targetRules,
            included
          );
          writeAlertZeroPreviewState(window.localStorage, basePath, state);
          clearRulesSelection();
          const addToast = changed > 0 ? toasts.addSuccess : toasts.addInfo;
          addToast({
            title: included
              ? i18n.translate(
                  'xpack.securitySolution.detectionEngine.rules.alertZeroPreview.added',
                  {
                    defaultMessage:
                      '{changed, plural, =0 {No new rules were added to AlertZero} one {# rule now sends alerts to AlertZero} other {# rules now send alerts to AlertZero}}',
                    values: { changed },
                  }
                )
              : i18n.translate(
                  'xpack.securitySolution.detectionEngine.rules.alertZeroPreview.removed',
                  {
                    defaultMessage:
                      '{changed, plural, =0 {No rules were removed from AlertZero} one {# rule no longer sends alerts to AlertZero} other {# rules no longer send alerts to AlertZero}}',
                    values: { changed },
                  }
                ),
            text: [
              ...(skippedDisabled > 0
                ? [
                    i18n.translate(
                      'xpack.securitySolution.detectionEngine.rules.alertZeroPreview.skipped',
                      {
                        defaultMessage:
                          '{skippedDisabled, plural, one {# disabled rule was} other {# disabled rules were}} skipped. Enable a rule before selecting it.',
                        values: { skippedDisabled },
                      }
                    ),
                  ]
                : []),
              copy.previewOnly,
            ].join(' '),
            actionProps: {
              primary: {
                children: copy.viewConfiguration,
                onClick: () =>
                  application.navigateToUrl(http.basePath.prepend(ALERTZERO_CONFIGURATION_PATH)),
              },
            },
          });
        } catch {
          toasts.addError(new Error(copy.storageFailed), { title: copy.storageFailed });
        }
      };

      const isDisabled = !isAllSelected && selectedRules.length === 0;
      return getNativeBulkItems(closePopover).map((panel) =>
        panel.id === 0
          ? {
              ...panel,
              items: [
                {
                  key: copy.investigate,
                  name: copy.investigate,
                  'data-test-subj': 'alertZeroPreviewInvestigateBulk',
                  disabled: isDisabled,
                  onClick: updateSelection(true),
                  icon: undefined,
                },
                {
                  key: copy.stop,
                  name: copy.stop,
                  'data-test-subj': 'alertZeroPreviewStopBulk',
                  disabled: isDisabled,
                  onClick: updateSelection(false),
                  icon: undefined,
                },
                { isSeparator: true as const, key: 'alertZeroPreviewSeparator' },
                ...(panel.items ?? []),
              ],
            }
          : panel
      );
    },
    [
      activeSchedulerId,
      application,
      clearRulesSelection,
      filterOptions,
      getNativeBulkItems,
      http,
      isAllSelected,
      rules,
      selectedRuleIds,
      setIsPreflightInProgress,
      sortingOptions,
      toasts,
    ]
  );

  return isAlertZeroPreview ? getPreviewBulkItems : getNativeBulkItems;
};
