# Mini Notification System

An educational two-service notification system showing how an API producer,
BullMQ, Redis, and a worker consumer fit together in a production-style layout.

The code is intentionally small. The folder boundaries are the lesson:

- `demo-service` exposes `POST /notify`, adds email jobs to BullMQ, and exposes `GET /notify/:jobId/status` for job tracking.
- `notification-service` runs a BullMQ worker and sends email through Ethereal.
- Redis is the shared backing store that decouples the producer from the worker.

## Run With Docker Compose

From the project root:

```bash
docker compose up -d
```

This starts:

- `redis`
- `demo-service` on `http://localhost:3001`
- `notification-service` as a background worker

The API container maps host port `3001` to container port `3000` to avoid conflicts with any local Node process using `3000`.

Check logs:

```bash
docker compose logs -f demo-service
docker compose logs -f notification-service
```

Stop everything:

```bash
docker compose down
```

## Test The Flow

On Windows PowerShell, this avoids JSON quoting issues:

```powershell
$body = @{
  to = "student@example.com"
  subject = "Hello from BullMQ"
  message = "This email was queued first, then sent by a worker."
} | ConvertTo-Json

Invoke-RestMethod -Method Post `
  -Uri http://localhost:3001/notify `
  -ContentType "application/json" `
  -Body $body
```

Or with curl:

```bash
curl -X POST http://localhost:3001/notify \
  -H "Content-Type: application/json" \
  -d '{"to":"student@example.com","subject":"Hello from BullMQ","message":"This email was queued first, then sent by a worker."}'
```

Expected result:

1. `demo-service` returns `202` with a BullMQ job ID immediately.
2. `notification-service` picks up the job from Redis.
3. Nodemailer sends to Ethereal.
4. The worker console logs an Ethereal preview URL you can open in a browser.

Retries are configured when the producer adds the job:

- `attempts: 3`
- exponential backoff starting at `2000ms`

That means the worker can fail temporarily while the API still stays fast and
decoupled.


## Job Status API

After creating a notification job, use the returned `jobId` to check its async status:

```bash
curl http://localhost:3001/notify/1/status
```

The status endpoint can return BullMQ states such as `waiting`, `active`, `completed`, `failed`, or `delayed`.

See [JOB_STATUS_API.md](./JOB_STATUS_API.md) for the status endpoint explanation and diagrams. See [SYSTEM_FLOW.md](./SYSTEM_FLOW.md) for the complete service flow and architecture diagrams.
## Run Without Compose

If you prefer running services manually, start Redis locally on `6379`, then:

```bash
cd demo-service
npm install
npm run dev
```

In another terminal:

```bash
cd notification-service
npm install
npm run dev
```