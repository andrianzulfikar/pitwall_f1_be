#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { PitwallF1Stack } from '../lib/pitwall-f1-stack';

const app = new cdk.App();
const envParam = app.node.tryGetContext('env') === 'prd' ? 'prd' : 'stg';
const region = process.env.CDK_DEFAULT_REGION || 'ap-southeast-3';
const account = process.env.CDK_DEFAULT_ACCOUNT;

new PitwallF1Stack(app, `PitwallF1-${envParam}`, {
  envName: envParam,
  env: account ? { account, region } : { region },
});
