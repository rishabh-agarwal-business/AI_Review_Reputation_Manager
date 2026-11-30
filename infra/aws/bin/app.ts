#!/usr/bin/env node
import { App } from 'aws-cdk-lib';
import { ReviewManagerStack } from '../lib/review-manager-stack';

const app = new App();
const name = app.node.tryGetContext('appName') ?? 'rrm';

new ReviewManagerStack(app, `${name}-prod`, {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-south-1' }, // Mumbai
  appName: name,
  domain: app.node.getContext('domain'),
  certificateArn: app.node.tryGetContext('certificateArn') || undefined,
  imageTag: app.node.tryGetContext('imageTag') ?? 'latest',
});
