# Job Status API

This document explains how the notification demo tracks an asynchronous email job after the API has already returned a response.

## Why This Exists

`POST /notify` is fire-and-forget. The API does not send the email directly. It only creates a BullMQ job and returns quickly.

That creates a common system design question:

```text
If the API returns before the work is done, how does a client know what happened later?
```

The answer in this demo is a status endpoint:

```http
GET /notify/:jobId/status
```

The client stores the `jobId` returned by `POST /notify`, then asks for status later.

## High-Level Flow

```mermaid
flowchart LR
  Client[Client] -->|POST /notify| API[demo-service API]
  API -->|add job| Queue[BullMQ Queue]
  Queue -->|persist job state| Redis[(Redis)]
  Worker[notification-service Worker] -->|claim job| Redis
  Worker -->|send email| Ethereal[Ethereal Email]
  Client -->|GET /notify/:jobId/status| API
  API -->|read job state| Redis
```

## Request Lifecycle

```mermaid
sequenceDiagram
  participant Client
  participant Demo as demo-service
  participant Redis
  participant Worker as notification-service
  participant Mailer as Ethereal

  Client->>Demo: POST /notify {to, subject, message}
  Demo->>Redis: Add BullMQ job to email-notifications
  Demo-->>Client: 202 Accepted {jobId, statusUrl}

  Worker->>Redis: Poll/claim next job
  Redis-->>Worker: Job data
  Worker->>Mailer: Send test email
  Mailer-->>Worker: Message ID + preview URL
  Worker->>Redis: Mark job completed and store result

  Client->>Demo: GET /notify/:jobId/status
  Demo->>Redis: Read BullMQ job state
  Redis-->>Demo: completed / failed / active / waiting / delayed
  Demo-->>Client: Job status JSON
```

## Endpoint Summary

### Create Notification Job

```http
POST /notify
```

Body:

```json
{
  "to": "student@example.com",
  "subject": "Hello",
  "message": "Queued email demo"
}
```

Response:

```json
{
  "message": "Notification job queued.",
  "jobId": "1",
  "statusUrl": "/notify/1/status"
}
```

### Check Job Status

```http
GET /notify/1/status
```

Example response while waiting or processing:

```json
{
  "id": "1",
  "name": "send-email",
  "state": "active",
  "attemptsMade": 0,
  "attemptsAllowed": 3,
  "failedReason": null,
  "createdAt": "2026-08-03T10:00:00.000Z",
  "processedAt": "2026-08-03T10:00:01.000Z",
  "finishedAt": null,
  "result": null
}
```

Example response after completion:

```json
{
  "id": "1",
  "name": "send-email",
  "state": "completed",
  "attemptsMade": 1,
  "attemptsAllowed": 3,
  "failedReason": null,
  "createdAt": "2026-08-03T10:00:00.000Z",
  "processedAt": "2026-08-03T10:00:01.000Z",
  "finishedAt": "2026-08-03T10:00:03.000Z",
  "result": {
    "messageId": "<example@example.com>",
    "previewUrl": "https://ethereal.email/message/..."
  }
}
```

## Possible BullMQ States

Common states you may see:

- `waiting`: job is in Redis and waiting for a worker.
- `active`: a worker has picked up the job and is processing it.
- `completed`: the worker finished successfully.
- `failed`: all retry attempts failed.
- `delayed`: job is waiting for a delay/backoff before retrying.

## Where The Code Lives

`demo-service/src/routes/notify.route.js`

Maps HTTP endpoints to controller functions:

```js
router.post('/notify', notify);
router.get('/notify/:jobId/status', getNotifyStatus);
```

`demo-service/src/controllers/notify.controller.js`

Keeps HTTP logic thin. It parses request parameters and returns JSON responses.

`demo-service/src/queues/emailQueue.js`

Owns BullMQ-specific code:

- creates the `email-notifications` queue
- adds jobs
- reads job status from Redis

This separation matters because controllers should not need to know BullMQ internals.

## Why Completed Jobs Are Kept

Originally, completed jobs were removed immediately with:

```js
removeOnComplete: true
```

That is memory-friendly, but it makes status checks less useful because completed jobs disappear.

Now the demo keeps recent completed jobs:

```js
removeOnComplete: {
  age: 3600,
  count: 100,
}
```

Meaning BullMQ keeps completed job metadata for up to one hour, with a maximum of 100 completed jobs.

This is a production-style tradeoff:

```text
Keep enough history for clients and debugging, but do not let Redis grow forever.
```

## How To Test

Start the stack:

```bash
docker compose up -d
```

Create a job:

```bash
curl -X POST http://localhost:3001/notify \
  -H "Content-Type: application/json" \
  -d '{"to":"student@example.com","subject":"Hello","message":"Queued email demo"}'
```

Check status using the returned `jobId`:

```bash
curl http://localhost:3001/notify/1/status
```

Watch the worker:

```bash
docker compose logs -f notification-service
```