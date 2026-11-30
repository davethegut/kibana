/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { EuiFlexGroup, EuiFlexItem, EuiIcon, EuiText } from '@elastic/eui';
import { FormattedMessage } from '@kbn/i18n-react';
import { AlertZeroIcon } from '@kbn/security-solution-navigation';
import { SecurityPageName } from '../../../../../common/constants';
import { getEditRuleUrl } from '../../../../common/components/link_to/redirect_to_detection_engine';
import { SecuritySolutionLinkAnchor } from '../../../../common/components/links';

interface AlertZeroPreviewRuleDetailsRowProps {
  ruleId: string;
  isRuleEnabled: boolean;
  isPaused: boolean;
}

/** Shows, read-only, that the AlertZero preview has this rule selected, with a link to change it. */
export const AlertZeroPreviewRuleDetailsRow: React.FC<AlertZeroPreviewRuleDetailsRowProps> = ({
  ruleId,
  isRuleEnabled,
  isPaused,
}) => (
  <EuiFlexGroup
    alignItems="center"
    gutterSize="s"
    responsive={false}
    data-test-subj="ruleDetailsAlertZeroPreview"
  >
    <EuiFlexItem grow={false}>
      <EuiIcon type={AlertZeroIcon} size="m" aria-hidden={true} />
    </EuiFlexItem>
    <EuiFlexItem>
      <EuiText size="s">
        <FormattedMessage
          id="xpack.securitySolution.detectionEngine.ruleDetails.alertZeroPreview.name"
          defaultMessage="AlertZero"
        />
      </EuiText>
      <EuiText size="xs" color="subdued" data-test-subj="ruleDetailsAlertZeroPreviewStatus">
        {!isRuleEnabled ? (
          <FormattedMessage
            id="xpack.securitySolution.detectionEngine.ruleDetails.alertZeroPreview.ruleDisabled"
            defaultMessage="Rule disabled"
          />
        ) : isPaused ? (
          <FormattedMessage
            id="xpack.securitySolution.detectionEngine.ruleDetails.alertZeroPreview.paused"
            defaultMessage="Paused in AlertZero"
          />
        ) : (
          <FormattedMessage
            id="xpack.securitySolution.detectionEngine.ruleDetails.alertZeroPreview.investigating"
            defaultMessage="Investigating new alerts"
          />
        )}
      </EuiText>
    </EuiFlexItem>
    <EuiFlexItem grow={false}>
      <EuiText size="s">
        <SecuritySolutionLinkAnchor
          data-test-subj="ruleDetailsAlertZeroPreviewManage"
          deepLinkId={SecurityPageName.rules}
          path={getEditRuleUrl(ruleId, 'alertZeroPreview=true')}
        >
          <FormattedMessage
            id="xpack.securitySolution.detectionEngine.ruleDetails.alertZeroPreview.manage"
            defaultMessage="Manage in rule settings"
          />
        </SecuritySolutionLinkAnchor>
      </EuiText>
    </EuiFlexItem>
  </EuiFlexGroup>
);
