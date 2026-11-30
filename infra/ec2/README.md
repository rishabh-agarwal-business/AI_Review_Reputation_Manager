# EC2 hosting (current production setup)

Rating Badhao runs on its own t4g.small (arm64, Mumbai, Ubuntu Server 24.04 LTS), instance `ratingbadhao-prod`:

- `docker-compose.yml`: web (127.0.0.1:3100), api + background workers (127.0.0.1:4100), its own Redis
- its own RDS PostgreSQL (`ratingbadhao-db`, db.t4g.micro), app user `ratingbadhao`, reachable only from this instance
- `nginx-ratingbadhao.conf`: Cloudflare (proxied, Full strict, Origin Certificate) → nginx → containers
- `deploy.sh`: pulls an image tag from ECR and restarts; GitHub Actions (`deploy-ec2.yml`) runs it through SSM
- `env.example`: copy to `/opt/ratingbadhao/.env` (chmod 600) and fill in

Server folder: `/opt/ratingbadhao` with `docker-compose.yml`, `deploy.sh`, `.env`, `deploy.env`
(`ECR_REGISTRY=<account>.dkr.ecr.ap-south-1.amazonaws.com`, `AWS_REGION=ap-south-1`).

Useful commands on the server:

```bash
sudo docker logs -f ratingbadhao-api-1                                  # API logs
sudo docker exec ratingbadhao-api-1 node dist/scripts/grant-admin.js you@example.com
sudo docker exec ratingbadhao-api-1 node dist/scripts/seed-smoke.js     # rebuild smoke@ratingbadhao.in, prints its password
cd /opt/ratingbadhao && sudo ./deploy.sh $(cat .current-tag)            # restart after editing .env
free -h && sudo docker stats --no-stream                                # memory check
```

Full step-by-step setup: the "Rating Badhao launch setup" guide, sections 6–8.
The full separate stack (`infra/aws`, ECS/RDS/ALB, ~US$75–95/month) stays available via the manual
"Deploy to AWS ECS" workflow for when paying customers justify it.

## Admin console and smoke-test account

Platform admins get an **Admin console** link in the app (or open `/admin`): revenue, margin, traffic and clicks,
usage costs, every business and person, and full control (support access into any business, free plans, trials,
suspend, block, password reset links, delete). Every change is in the audit log.

The smoke-test account (`smoke@ratingbadhao.in`) is a business with six months of realistic data for trying every
feature on production. Rebuild it from Admin → Settings or with the `seed-smoke.js` command above. It is marked as a
test business, so it never counts in admin numbers, and its reviews aren't on Google (replies are saved locally only).
