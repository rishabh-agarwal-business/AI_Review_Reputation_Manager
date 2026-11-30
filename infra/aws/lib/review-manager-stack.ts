import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as elasticache from 'aws-cdk-lib/aws-elasticache';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';

export interface ReviewManagerStackProps extends StackProps {
  appName: string;
  /** Public hostname, e.g. app.ratingbadhao.in. Web and API share it: /api/* goes to the API. */
  domain: string;
  /** ACM certificate (in ap-south-1) for the domain. Without it the ALB serves HTTP only. */
  certificateArn?: string;
  imageTag: string;
}

/** Third-party keys the app reads from Secrets Manager secret "<appName>/app" (create it before deploying). */
const APP_SECRET_KEYS = [
  'JWT_ACCESS_SECRET',
  'ENCRYPTION_KEY',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_APP_SECRET',
  'WHATSAPP_VERIFY_TOKEN',
  'MSG91_AUTH_KEY',
  'MSG91_FLOW_REVIEW_REQUEST',
  'AI_API_KEY',
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
  'RAZORPAY_WEBHOOK_SECRET',
  'RAZORPAY_PLAN_STARTER_MONTHLY',
  'RAZORPAY_PLAN_STARTER_YEARLY',
  'RAZORPAY_PLAN_GROWTH_MONTHLY',
  'RAZORPAY_PLAN_GROWTH_YEARLY',
  'RAZORPAY_PLAN_MULTI_MONTHLY',
  'RAZORPAY_PLAN_MULTI_YEARLY',
  'BILLING_LEGAL_NAME',
  'BILLING_GSTIN',
  'BILLING_ADDRESS',
  'BILLING_SUPPORT_EMAIL',
];

/**
 * Production stack in Mumbai:
 * VPC (2 AZ, 1 NAT) · RDS PostgreSQL 16 · ElastiCache Redis · ECS Fargate (web, api, worker) behind one ALB ·
 * S3 + CloudFront for uploads · Secrets Manager · CloudWatch logs.
 * Sized for the first ~100 customers; scale task counts and instance classes later.
 */
export class ReviewManagerStack extends Stack {
  constructor(scope: Construct, id: string, props: ReviewManagerStackProps) {
    super(scope, id, props);
    const n = props.appName;
    const publicUrl = `${props.certificateArn ? 'https' : 'http'}://${props.domain}`;

    const vpc = new ec2.Vpc(this, 'Vpc', {
      availabilityZones: ['ap-south-1a', 'ap-south-1b'],
      natGateways: 1,
      subnetConfiguration: [
        { name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
        { name: 'app', subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS, cidrMask: 24 },
        { name: 'data', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 24 },
      ],
    });

    const appSg = new ec2.SecurityGroup(this, 'AppSg', { vpc, description: 'ECS tasks' });
    const dbSg = new ec2.SecurityGroup(this, 'DbSg', { vpc, description: 'Postgres', allowAllOutbound: false });
    const redisSg = new ec2.SecurityGroup(this, 'RedisSg', { vpc, description: 'Redis', allowAllOutbound: false });
    dbSg.addIngressRule(appSg, ec2.Port.tcp(5432));
    redisSg.addIngressRule(appSg, ec2.Port.tcp(6379));

    // ---- Data ----
    const db = new rds.DatabaseInstance(this, 'Postgres', {
      engine: rds.DatabaseInstanceEngine.postgres({ version: rds.PostgresEngineVersion.VER_16 }),
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.MICRO),
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      securityGroups: [dbSg],
      databaseName: 'rrm',
      credentials: rds.Credentials.fromGeneratedSecret('rrm_admin', { secretName: `${n}/db` }),
      allocatedStorage: 20,
      maxAllocatedStorage: 100,
      storageType: rds.StorageType.GP3,
      storageEncrypted: true,
      backupRetention: Duration.days(7),
      deletionProtection: true,
      removalPolicy: RemovalPolicy.SNAPSHOT,
      cloudwatchLogsExports: ['postgresql'],
    });

    const redisSubnets = new elasticache.CfnSubnetGroup(this, 'RedisSubnets', {
      description: 'Redis subnets',
      subnetIds: vpc.selectSubnets({ subnetType: ec2.SubnetType.PRIVATE_ISOLATED }).subnetIds,
    });
    const redis = new elasticache.CfnCacheCluster(this, 'Redis', {
      engine: 'redis',
      engineVersion: '7.1',
      cacheNodeType: 'cache.t4g.micro',
      numCacheNodes: 1,
      cacheSubnetGroupName: redisSubnets.ref,
      vpcSecurityGroupIds: [redisSg.securityGroupId],
    });
    const redisUrl = `redis://${redis.attrRedisEndpointAddress}:${redis.attrRedisEndpointPort}`;

    // ---- Uploads (logos, QR assets) behind CloudFront ----
    const uploads = new s3.Bucket(this, 'Uploads', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const cdn = new cloudfront.Distribution(this, 'UploadsCdn', {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(uploads),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      },
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200, // includes India edge locations
    });

    // ---- Containers ----
    // Repositories are created once before the first deploy (images must exist before services start).
    const apiRepo = ecr.Repository.fromRepositoryName(this, 'ApiRepo', `${n}-api`);
    const webRepo = ecr.Repository.fromRepositoryName(this, 'WebRepo', `${n}-web`);
    const appSecret = secretsmanager.Secret.fromSecretNameV2(this, 'AppSecret', `${n}/app`);
    const cluster = new ecs.Cluster(this, 'Cluster', { vpc, containerInsightsV2: ecs.ContainerInsights.ENABLED });

    const apiEnv = {
      NODE_ENV: 'production',
      PORT: '4000',
      WEB_URL: publicUrl,
      API_URL: publicUrl,
      DB_HOST: db.dbInstanceEndpointAddress,
      DB_PORT: db.dbInstanceEndpointPort,
      DB_NAME: 'rrm',
      DATABASE_SSL: 'true',
      REDIS_URL: redisUrl,
      STORAGE_DRIVER: 's3',
      S3_BUCKET: uploads.bucketName,
      S3_PUBLIC_URL: `https://${cdn.distributionDomainName}`,
      AWS_REGION: 'ap-south-1',
      AI_PROVIDER: 'anthropic',
      // Cloudflare (orange cloud) + ALB = 2 proxies. Deploy with -c trustProxyHops=1 if DNS is not proxied.
      TRUST_PROXY_HOPS: String(this.node.tryGetContext('trustProxyHops') ?? 2),
      BILLING_STATE_CODE: '05',
      INVOICE_PREFIX: 'RB',
      APP_NAME: 'Rating Badhao',
    };
    const apiSecrets: Record<string, ecs.Secret> = {
      DB_USER: ecs.Secret.fromSecretsManager(db.secret!, 'username'),
      DB_PASSWORD: ecs.Secret.fromSecretsManager(db.secret!, 'password'),
      ...Object.fromEntries(APP_SECRET_KEYS.map((k) => [k, ecs.Secret.fromSecretsManager(appSecret, k)])),
    };

    const apiTask = (name: string, workers: boolean) => {
      const def = new ecs.FargateTaskDefinition(this, `${name}Task`, {
        cpu: 512,
        memoryLimitMiB: 1024,
        runtimePlatform: { cpuArchitecture: ecs.CpuArchitecture.X86_64, operatingSystemFamily: ecs.OperatingSystemFamily.LINUX },
      });
      def.addContainer(name, {
        image: ecs.ContainerImage.fromEcrRepository(apiRepo, props.imageTag),
        environment: { ...apiEnv, WORKERS_ENABLED: String(workers), RUN_MIGRATIONS: String(!workers) },
        secrets: apiSecrets,
        portMappings: [{ containerPort: 4000 }],
        logging: ecs.LogDrivers.awsLogs({ streamPrefix: name, logRetention: logs.RetentionDays.ONE_MONTH }),
        healthCheck: workers
          ? undefined
          : { command: ['CMD-SHELL', 'wget -qO- http://localhost:4000/api/health || exit 1'], interval: Duration.seconds(30), startPeriod: Duration.seconds(60) },
      });
      uploads.grantReadWrite(def.taskRole);
      return def;
    };

    // API: serves HTTP, runs migrations on start. Worker: same image, runs queue processors (sends, sync, AI).
    const api = new ecs.FargateService(this, 'ApiService', {
      cluster,
      taskDefinition: apiTask('api', false),
      desiredCount: 1,
      securityGroups: [appSg],
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      circuitBreaker: { enable: true, rollback: true },
      minHealthyPercent: 100,
    });
    new ecs.FargateService(this, 'WorkerService', {
      cluster,
      taskDefinition: apiTask('worker', true),
      desiredCount: 1,
      securityGroups: [appSg],
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      circuitBreaker: { enable: true, rollback: true },
      minHealthyPercent: 0,
    });

    const webDef = new ecs.FargateTaskDefinition(this, 'WebTask', { cpu: 256, memoryLimitMiB: 512 });
    webDef.addContainer('web', {
      image: ecs.ContainerImage.fromEcrRepository(webRepo, props.imageTag),
      environment: { NODE_ENV: 'production', PORT: '3000' },
      portMappings: [{ containerPort: 3000 }],
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: 'web', logRetention: logs.RetentionDays.ONE_MONTH }),
    });
    const web = new ecs.FargateService(this, 'WebService', {
      cluster,
      taskDefinition: webDef,
      desiredCount: 1,
      securityGroups: [appSg],
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      circuitBreaker: { enable: true, rollback: true },
      minHealthyPercent: 100,
    });

    // ---- Load balancer: /api/* → API, everything else → web ----
    const alb = new elbv2.ApplicationLoadBalancer(this, 'Alb', { vpc, internetFacing: true });
    const listener = props.certificateArn
      ? alb.addListener('Https', {
          port: 443,
          certificates: [acm.Certificate.fromCertificateArn(this, 'Cert', props.certificateArn)],
          sslPolicy: elbv2.SslPolicy.RECOMMENDED_TLS,
        })
      : alb.addListener('Http', { port: 80 });
    if (props.certificateArn) alb.addRedirect({ sourcePort: 80, targetPort: 443 });

    listener.addTargets('Web', {
      port: 3000,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [web],
      healthCheck: { path: '/login', healthyHttpCodes: '200' },
      deregistrationDelay: Duration.seconds(15),
    });
    listener.addTargets('Api', {
      priority: 10,
      conditions: [elbv2.ListenerCondition.pathPatterns(['/api/*'])],
      port: 4000,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [api],
      healthCheck: { path: '/api/health', healthyHttpCodes: '200' },
      deregistrationDelay: Duration.seconds(15),
    });

    new CfnOutput(this, 'LoadBalancerDns', { value: alb.loadBalancerDnsName, description: `CNAME ${props.domain} to this` });
    new CfnOutput(this, 'UploadsCdnDomain', { value: cdn.distributionDomainName });
    new CfnOutput(this, 'DbSecretName', { value: `${n}/db` });
  }
}
