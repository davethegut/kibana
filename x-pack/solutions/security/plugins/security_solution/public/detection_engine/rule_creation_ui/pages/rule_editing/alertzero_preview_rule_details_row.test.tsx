/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { mockGetAppUrl } from '@kbn/security-solution-navigation/mocks/navigation';
import { TestProviders } from '../../../../common/mock';
import { AlertZeroPreviewRuleDetailsRow } from './alertzero_preview_rule_details_row';

jest.mock('@kbn/security-solution-navigation/src/navigation');

mockGetAppUrl.mockImplementation(({ path }) => path);

const renderRow = (props: { isRuleEnabled: boolean; isPaused: boolean }) =>
  render(
    <TestProviders>
      <AlertZeroPreviewRuleDetailsRow ruleId="rule/1" {...props} />
    </TestProviders>
  );
const status = () => screen.getByTestId('ruleDetailsAlertZeroPreviewStatus');

describe('AlertZeroPreviewRuleDetailsRow', () => {
  it('says AlertZero is investigating new alerts from an enabled rule', () => {
    renderRow({ isRuleEnabled: true, isPaused: false });

    expect(screen.getByTestId('ruleDetailsAlertZeroPreview')).toHaveTextContent('AlertZero');
    expect(status()).toHaveTextContent('Investigating new alerts');
  });

  it('says AlertZero is paused', () => {
    renderRow({ isRuleEnabled: true, isPaused: true });

    expect(status()).toHaveTextContent('Paused in AlertZero');
  });

  it('says the rule is disabled, whether or not AlertZero is paused', () => {
    const { unmount } = renderRow({ isRuleEnabled: false, isPaused: false });
    expect(status()).toHaveTextContent('Rule disabled');
    unmount();

    renderRow({ isRuleEnabled: false, isPaused: true });
    expect(status()).toHaveTextContent('Rule disabled');
  });

  it('links to the rule settings with the preview flag', () => {
    renderRow({ isRuleEnabled: true, isPaused: false });

    const link = screen.getByTestId('ruleDetailsAlertZeroPreviewManage');
    expect(link).toHaveTextContent('Manage in rule settings');
    expect(link).toHaveAttribute(
      'href',
      expect.stringContaining('/id/rule%2F1/edit?alertZeroPreview=true')
    );
  });
});
