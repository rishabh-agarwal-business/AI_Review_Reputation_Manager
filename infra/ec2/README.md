# EC2 hosting (current production setup)

Rating Badhao runs on its own t4g.small (arm64, Mumbai, Ubuntu Server 24.04 LTS), instance `ratingbadhao-prod`:

- `docker-compose.yml`: web (127.0.0.1:3100), api + background workers (127.0.0.1:4100), its own Redis
- separate `ratingbadhao` database and user on the existing RDS PostgreSQL instance (its security group allows `ratingbadhao-web`)
- `nginx-ratingbadhao.conf`: Cloudflare (proxied, Full strict, Origin Certificate) → nginx → containers
- `deploy.sh`: pulls an image tag from ECR and restarts; GitHub Actions (`deploy-ec2.yml`) runs it through SSM
- `env.example`: copy to `/opt/ratingbadhao/.env` (chmod 600) and fill in

Server folder: `/opt/ratingbadhao` with `docker-compose.yml`, `deploy.sh`, `.env`, `deploy.env`
(`ECR_REGISTRY=<account>.dkr.ecr.ap-south-1.amazonaws.com`, `AWS_REGION=ap-south-1`).

Useful commands on the server:

```bash
sudo docker logs -f ratingbadhao-api-1                                  # API logs
sudo docker exec ratingbadhao-api-1 node dist/scripts/grant-admin.js you@example.com
cd /opt/ratingbadhao && sudo ./deploy.sh $(cat .current-tag)            # restart after editing .env
free -h && sudo docker stats --no-stream                                # memory check
```

Full step-by-step setup: the "Rating Badhao launch setup" guide, sections 6–8.
The full separate stack (`infra/aws`, ECS/RDS/ALB, ~US$75–95/month) stays available via the manual
"Deploy to AWS ECS" workflow for when paying customers justify it.
