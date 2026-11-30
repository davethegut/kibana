/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import {
  EuiButton,
  EuiFlexGroup,
  EuiFlexItem,
  EuiPanel,
  EuiSpacer,
  EuiText,
  EuiTitle,
} from '@elastic/eui';
import { i18n } from '@kbn/i18n';
import { KbnInfoCallout, KbnSuccessCallout } from '@kbn/ui-callout';

const copy = {
  title: i18n.translate('xpack.alertzero.poc.ruleOffer.title', {
    defaultMessage: 'Investigate new alerts from this rule automatically',
  }),
  accept: i18n.translate('xpack.alertzero.poc.ruleOffer.accept', {
    defaultMessage: 'Investigate automatically',
  }),
  accepted: i18n.translate('xpack.alertzero.poc.ruleOffer.accepted', {
    defaultMessage: 'AlertZero now investigates new alerts from this rule',
  }),
  acceptedHelp: i18n.translate('xpack.alertzero.poc.ruleOffer.acceptedHelp', {
    defaultMessage: 'No other rule was switched on.',
  }),
  paused: i18n.translate('xpack.alertzero.poc.ruleOffer.paused', {
    defaultMessage: 'This rule is selected, but AlertZero is paused',
  }),
  pausedHelp: i18n.translate('xpack.alertzero.poc.ruleOffer.pausedHelp', {
    defaultMessage:
      'New alerts are not investigated until you resume AlertZero in Configuration. No other rule was switched on.',
  }),
  manage: i18n.translate('xpack.alertzero.poc.ruleOffer.manage', {
    defaultMessage: 'Manage in Configuration',
  }),
};

export type DemoRuleOfferState = 'offer' | 'accepted' | 'acceptedPaused';

export interface DemoRuleOfferProps {
  ruleLabel: string;
  state: DemoRuleOfferState;
  /** AlertZero is paused, so selecting the rule does not start investigating yet. */
  paused?: boolean;
  onAccept: () => void;
  onManage: () => void;
}

/** After a one-off investigation, offers automatic investigation for that alert's rule and no other. */
export const DemoRuleOffer: React.FC<DemoRuleOfferProps> = ({
  ruleLabel,
  state,
  paused = false,
  onAccept,
  onManage,
}) => {
  if (state !== 'offer') {
    const Callout = state === 'accepted' ? KbnSuccessCallout : KbnInfoCallout;
    return (
      <Callout
        announceOnMount
        title={state === 'accepted' ? copy.accepted : copy.paused}
        text={state === 'accepted' ? copy.acceptedHelp : copy.pausedHelp}
        data-test-subj="alertZeroPocRuleOfferAccepted"
        actionProps={{ primary: { children: copy.manage, onClick: onManage } }}
      />
    );
  }
  return (
    <EuiPanel hasBorder hasShadow={false} paddingSize="l" data-test-subj="alertZeroPocRuleOffer">
      <EuiFlexGroup alignItems="center" justifyContent="spaceBetween" gutterSize="m" wrap>
        <EuiFlexItem>
          <EuiTitle size="xs">
            <h2>{copy.title}</h2>
          </EuiTitle>
          <EuiSpacer size="xs" />
          <EuiText size="s" color="subdued">
            <p>
              {paused
                ? i18n.translate('xpack.alertzero.poc.ruleOffer.pausedDescription', {
                    defaultMessage:
                      'AlertZero is paused. Selecting "{rule}" means its new alerts are investigated once you resume. No other rule is selected.',
                    values: { rule: ruleLabel },
                  })
                : i18n.translate('xpack.alertzero.poc.ruleOffer.description', {
                    defaultMessage:
                      'AlertZero would investigate each new alert from "{rule}" as it arrives. No other rule is switched on.',
                    values: { rule: ruleLabel },
                  })}
            </p>
          </EuiText>
        </EuiFlexItem>
        <EuiFlexItem grow={false}>
          <EuiButton fill onClick={onAccept} data-test-subj="alertZeroPocRuleOfferAccept">
            {copy.accept}
          </EuiButton>
        </EuiFlexItem>
      </EuiFlexGroup>
    </EuiPanel>
  );
};
