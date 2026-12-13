# Deploying to AWS ECS (Mumbai, ap-south-1): full separate stack

> Production currently runs on a single EC2 instance instead: see `infra/ec2/README.md`. This stack is for later.

## What gets created

```
                    ┌──────────── ALB (HTTPS, ratingbadhao.in) ────────────┐
   browser ────────▶│  /api/*  → api service (Fargate, 0.5 vCPU / 1 GB)       │
                    │  /*      → web service (Fargate, 0.25 vCPU / 512 MB)    │
                    └─────────────────────────────────────────────────────────┘
   worker service (Fargate): queue processors — WhatsApp/SMS sends, Google sync, AI labelling, auto-replies
   RDS PostgreSQL 16 (t4g.micro, 7-day backups) · ElastiCache Redis 7 (t4g.micro)
   S3 + CloudFront for logos · Secrets Manager · CloudWatch logs (30 days)
```

Rough monthly cost at launch: ~US$75–95 (NAT gateway ~$35, Fargate ~$30, RDS ~$15, Redis ~$12, ALB ~$20).

## One-time setup

1. **AWS account** with billing in INR, and the AWS CLI configured for `ap-south-1`.
2. **CDK bootstrap**: `cd infra/aws && npm ci && npx cdk bootstrap aws://<ACCOUNT_ID>/ap-south-1`
3. **ECR repositories**:
   ```bash
   aws ecr create-repository --repository-name rrm-api --region ap-south-1
   aws ecr create-repository --repository-name rrm-web --region ap-south-1
   ```
4. **TLS certificate**: request a certificate for `ratingbadhao.in` in ACM (ap-south-1), validate it by DNS.
5. **App secret**: create a Secrets Manager secret named `rrm/app` (JSON key/value) with every key listed in
   `APP_SECRET_KEYS` in `infra/aws/lib/review-manager-stack.ts`. Generate the two internal ones with
   `openssl rand -base64 48` (JWT_ACCESS_SECRET) and `openssl rand -base64 32` (ENCRYPTION_KEY).
   Keys you don't have yet can be empty strings; that integration stays off.
6. **GitHub → AWS trust** (no long-lived keys): create an IAM OIDC provider for
   `token.actions.githubusercontent.com` and a role trusted for
   `repo:rishabh-agarwal-business/AI_Review_Reputation_Manager:environment:production`, with permission to
   push to the two ECR repos and assume the CDK bootstrap roles (`cdk-*-deploy-role`, `cdk-*-file-publishing-role`).
7. In the GitHub repo: **Settings → Environments → production**, add secret `AWS_DEPLOY_ROLE_ARN` and
   variables `APP_DOMAIN`, `ACM_CERTIFICATE_ARN`.

## Deploying

Every push to `main` runs CI; when it passes, **Deploy to AWS** builds both images, pushes them tagged with the
commit SHA and runs `cdk deploy`. The API task applies pending migrations on start (advisory-locked).
Deployment circuit breakers roll back automatically if new tasks fail health checks.

After the first deploy, point DNS in Cloudflare: `CNAME @ (ratingbadhao.in) → <LoadBalancerDns output>`, proxied (orange cloud),
SSL mode **Full (strict)**. The stack sets `TRUST_PROXY_HOPS=2` for Cloudflare + ALB; deploy with
`-c trustProxyHops=1` if the record is not proxied.

## After the first deploy

- Make yourself platform admin: sign up, then in ECS run a one-off Fargate task from the api task definition
  (same subnets and security group as ApiService) with command override
  `node,dist/scripts/grant-admin.js,admin@ratingbadhao.in`. Sign out and in again.
- Webhooks:
  - Meta WhatsApp → `https://ratingbadhao.in/api/webhooks/whatsapp`
  - Cashfree → `https://ratingbadhao.in/api/webhooks/cashfree` (Subscriptions events, API version 2025-01-01)
- Google OAuth client → authorised redirect URIs `https://ratingbadhao.in/api/google/callback` and `https://ratingbadhao.in/api/auth/google/callback`.
- Cashfree: no plans to create. Each subscription carries its plan (price × locations, GST included).
  Set `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET` and `CASHFREE_ENV`, then add the webhook above.

## Scaling later

- Raise `desiredCount` on web/api and add target-tracking autoscaling on CPU.
- Move RDS to `t4g.small` + Multi-AZ once there are paying customers who'd notice an outage.
- Google Business Profile Pub/Sub notifications can replace polling for instant review alerts (Phase 2).
