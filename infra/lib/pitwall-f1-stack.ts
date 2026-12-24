import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import { Construct } from 'constructs';
import { version } from '../package.json';

export interface PitwallF1StackProps extends cdk.StackProps {
  envName: 'stg' | 'prd';
}

/**
 * Stack AWS Free Tier ($0/bln) untuk Pitwall F1:
 * S3 + CloudFront (Always Free), Cognito (10k MAU gratis),
 * DynamoDB Single-Table (25 GB gratis), Lambda Node 22 arm64 + HTTP API,
 * dan CloudWatch Logs/Alarms.
 */
export class PitwallF1Stack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: PitwallF1StackProps) {
    super(scope, id, props);

    const webBucket = new s3.Bucket(this, 'WebBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: props.envName === 'stg' ? cdk.RemovalPolicy.DESTROY : cdk.RemovalPolicy.RETAIN,
    });

    const securityHeaders = new cloudfront.ResponseHeadersPolicy(this, 'SecurityHeaders', {
      securityHeadersBehavior: {
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        strictTransportSecurity: {
          accessControlMaxAge: cdk.Duration.days(365),
          includeSubdomains: true,
          override: true,
        },
        contentSecurityPolicy: {
          contentSecurityPolicy:
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https: wss:; img-src 'self' data: blob:; frame-ancestors 'none';",
          override: true,
        },
      },
    });

    const distribution = new cloudfront.Distribution(this, 'WebCdn', {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(webBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: securityHeaders,
      },
      defaultRootObject: 'index.html',
    });

    const userPool = new cognito.UserPool(this, 'PlayerPool', {
      userPoolName: `pitwall-f1-${props.envName}`,
      selfSignUpEnabled: true,
      signInAliases: { email: true },
    });

    const table = new dynamodb.Table(this, 'PitwallTable', {
      tableName: `PitwallF1-${props.envName}`,
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
    });

    const healthFn = new lambda.Function(this, 'HealthFn', {
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      handler: 'index.handler',
      code: lambda.Code.fromInline(
        `exports.handler = async () => ({ statusCode: 200, body: JSON.stringify({ ok: true, version: ${JSON.stringify(version)} }) });`
      ),
      logRetention: logs.RetentionDays.TWO_WEEKS,
      timeout: cdk.Duration.seconds(5),
      memorySize: 128,
    });

    const httpApi = new apigwv2.HttpApi(this, 'PitwallHttpApi', {
      apiName: `pitwall-f1-${props.envName}`,
      corsPreflight: {
        allowOrigins: ['*'],
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.POST,
          apigwv2.CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ['content-type'],
      },
    });
    httpApi.addRoutes({
      path: '/health',
      methods: [apigwv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration('HealthIntegration', healthFn),
    });

    const lobbyFn = new lambda.Function(this, 'LobbyFn', {
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      handler: 'index.handler',
      code: lambda.Code.fromAsset('lambda/lobby'),
      environment: {
        TABLE_NAME: table.tableName,
      },
      logRetention: logs.RetentionDays.TWO_WEEKS,
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
    });
    table.grantReadWriteData(lobbyFn);

    const lobbyIntegration = new HttpLambdaIntegration('LobbyIntegration', lobbyFn);
    for (const [path, method] of [
      ['/lobby/heartbeat', apigwv2.HttpMethod.POST],
      ['/lobby/state', apigwv2.HttpMethod.GET],
      ['/lobby/room', apigwv2.HttpMethod.POST],
      ['/lobby/leave', apigwv2.HttpMethod.POST],
      ['/lobby/invite', apigwv2.HttpMethod.POST],
      ['/lobby/sync', apigwv2.HttpMethod.POST],
    ] as const) {
      httpApi.addRoutes({
        path,
        methods: [method],
        integration: lobbyIntegration,
      });
    }

    new cloudwatch.Alarm(this, 'HealthFnErrorAlarm', {
      metric: healthFn.metricErrors(),
      threshold: 1,
      evaluationPeriods: 1,
    });

    new cdk.CfnOutput(this, 'CloudFrontUrl', { value: `https://${distribution.domainName}` });
    new cdk.CfnOutput(this, 'WebBucketName', { value: webBucket.bucketName });
    new cdk.CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
    new cdk.CfnOutput(this, 'ApiUrl', { value: httpApi.apiEndpoint });
    new cdk.CfnOutput(this, 'UserPoolId', { value: userPool.userPoolId });
    new cdk.CfnOutput(this, 'TableName', { value: table.tableName });
  }
}
