# Notification System Flow

This document explains the complete flow of the mini notification system: how
the API service, BullMQ queue, Redis, worker service, and Ethereal email all fit
together.

## Big Picture

This project has two Node.js services:

- `demo-service`: HTTP API. It receives requests and creates queue jobs.
- `notification-service`: background worker. It consumes jobs and sends email.

Redis sits between them. The API service and worker service do not call each
other directly.

```mermaid
flowchart LR
  Client[Client / Postman / curl]
  API[demo-service<br/>Express API]
  Queue[BullMQ Queue<br/>email-notifications]
  Redis[(Redis)]
  Worker[notification-service<br/>BullMQ Worker]
  Mailer[Nodemailer]
  Ethereal[Ethereal Email Preview]

  Client -->|POST /notify| API
  API -->|add job| Queue
  Queue -->|store job| Redis
  Worker -->|listen for jobs| Redis
  Worker -->|process job| Mailer
  Mailer -->|send test email| Ethereal
  Ethereal -->|preview URL| Worker
```

## Why This Architecture Exists

If the API sent email directly, the user would have to wait for email delivery
before getting a response.

This project avoids that by using async processing:

```text
API receives request
API adds job to queue
API returns immediately
Worker sends email later
```

That teaches an important system design idea:

```text
Do slow or unreliable work outside the request-response path.
```

## Runtime Components

When you run:

```bash
docker compose up -d
```

Docker Compose starts three containers:

```mermaid
flowchart TB
  Compose[Docker Compose]
  Compose --> Redis[redis]
  Compose --> Demo[demo-service]
  Compose --> Notification[notification-service]

  Demo -->|REDIS_URL=redis://redis:6379| Redis
  Notification -->|REDIS_URL=redis://redis:6379| Redis
```

The API is exposed on your machine at:

```text
http://localhost:3001
```

Inside Docker, `demo-service` still listens on port `3000`. Compose maps it:

```text
localhost:3001 -> demo-service:3000
```

## Folder Responsibilities

### demo-service

```text
demo-service/
├── src/
│   ├── config/redis.js
│   ├── queues/emailQueue.js
│   ├── routes/notify.route.js
│   ├── controllers/notify.controller.js
│   └── app.js
└── server.js
```

Responsibilities:

- Accept HTTP requests.
- Validate basic request body fields.
- Add notification jobs to BullMQ.
- Return a job ID immediately.
- Expose a status endpoint for checking job state.

### notification-service

```text
notification-service/
├── src/
│   ├── config/redis.js
│   ├── workers/email.worker.js
│   ├── services/mailer.service.js
│   └── index.js
```

Responsibilities:

- Start a BullMQ worker.
- Listen to the same queue used by the producer.
- Process email jobs.
- Send email through Nodemailer and Ethereal.
- Log success, failure, and preview URLs.

## Full Request Flow

### Step 1: Client Sends Request

The client sends:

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

### Step 2: Express Routes The Request

In `demo-service/src/routes/notify.route.js`:

```js
router.post('/notify', notify);
```

The route does not contain business logic. It only connects the URL to the
controller.

### Step 3: Controller Validates And Delegates

In `demo-service/src/controllers/notify.controller.js`, the controller checks:

```text
to
subject
message
```

If any field is missing, it returns:

```json
{
  "error": "Body must include to, subject, and message."
}
```

If the body is valid, it calls the queue layer.

### Step 4: Queue Layer Adds A BullMQ Job

In `demo-service/src/queues/emailQueue.js`:

```js
emailQueue.add('send-email', payload, {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 2000,
  },
});
```

This creates a job in the queue named:

```text
email-notifications
```

The job data is:

```json
{
  "to": "student@example.com",
  "subject": "Hello",
  "message": "Queued email demo"
}
```

### Step 5: Redis Stores The Job

BullMQ uses Redis as the backing store.

Redis stores:

- job data
- job state
- retry count
- timestamps
- completion result
- failure reason

The API does not need to know where the worker is or whether it is currently
online. The job is safely stored in Redis.

### Step 6: API Returns Immediately

The API returns:

```json
{
  "message": "Notification job queued.",
  "jobId": "1",
  "statusUrl": "/notify/1/status"
}
```

This response uses HTTP status:

```text
202 Accepted
```

`202` means:

```text
The request was accepted, but the work may finish later.
```

## Worker Flow

The worker starts from:

```text
notification-service/src/index.js
```

That file imports:

```js
require('./workers/email.worker');
```

In `notification-service/src/workers/email.worker.js`, BullMQ starts listening:

```js
new Worker('email-notifications', async (job) => {
  return sendEmail(job.data);
});
```

The queue name is important:

```text
email-notifications
```

Both producer and worker must use the same queue name.

```mermaid
sequenceDiagram
  participant Client
  participant API as demo-service
  participant Redis
  participant Worker as notification-service
  participant Ethereal

  Client->>API: POST /notify
  API->>Redis: Add job to email-notifications
  API-->>Client: 202 { jobId, statusUrl }

  Worker->>Redis: Wait for next job
  Redis-->>Worker: send-email job
  Worker->>Ethereal: Send email using Nodemailer
  Ethereal-->>Worker: messageId + previewUrl
  Worker->>Redis: Mark job completed
```

## Email Sending Flow

Email sending lives in:

```text
notification-service/src/services/mailer.service.js
```

This service:

1. Creates an Ethereal test account.
2. Creates a Nodemailer transporter.
3. Sends the email.
4. Returns a message ID and preview URL.

Ethereal does not send email to a real inbox. It captures the email and gives a
browser preview link.

Example worker log:

```text
Job 1 completed. Message ID: <example@example.com>
Ethereal preview: https://ethereal.email/message/...
```

## Job Status Flow

After `POST /notify`, the client can call:

```http
GET /notify/:jobId/status
```

Example:

```bash
curl http://localhost:3001/notify/1/status
```

Status lookup flow:

```mermaid
flowchart LR
  Client[Client]
  API[demo-service<br/>Status Endpoint]
  QueueLayer[emailQueue.js]
  Redis[(Redis / BullMQ Job State)]

  Client -->|GET /notify/:jobId/status| API
  API -->|getEmailNotificationStatus(jobId)| QueueLayer
  QueueLayer -->|emailQueue.getJob(jobId)| Redis
  Redis -->|job state + metadata| QueueLayer
  QueueLayer -->|formatted status| API
  API -->|JSON response| Client
```

Possible states:

- `waiting`: job is queued and waiting for a worker.
- `active`: worker is currently processing the job.
- `completed`: job finished successfully.
- `failed`: retries are exhausted or the job failed.
- `delayed`: job is waiting before retrying.

Example completed response:

```json
{
  "id": "1",
  "name": "send-email",
  "state": "completed",
  "attemptsMade": 1,
  "attemptsAllowed": 3,
  "failedReason": null,
  "createdAt": "2026-08-03T18:26:51.618Z",
  "processedAt": "2026-08-03T18:26:51.621Z",
  "finishedAt": "2026-08-03T18:26:55.063Z",
  "result": {
    "messageId": "<example@example.com>",
    "previewUrl": "https://ethereal.email/message/..."
  }
}
```

## Retry And Backoff Flow

The producer adds jobs with retry settings:

```js
attempts: 3,
backoff: {
  type: 'exponential',
  delay: 2000,
}
```

That means:

```text
Try job
If it fails, wait
Try again
If it fails, wait longer
Try again
If it still fails, mark failed
```

```mermaid
flowchart TD
  Start[Worker processes job]
  Success{Email sent?}
  Complete[Mark job completed]
  RetryCheck{Attempts left?}
  Delay[Wait using exponential backoff]
  Failed[Mark job failed]

  Start --> Success
  Success -->|yes| Complete
  Success -->|no| RetryCheck
  RetryCheck -->|yes| Delay
  Delay --> Start
  RetryCheck -->|no| Failed
```

Why this matters:

- Temporary email provider failures do not immediately lose the job.
- The API remains fast even if sending fails.
- The worker owns retry behavior, not the user request.

## Decoupling Explained

The API and worker are decoupled because they communicate through Redis/BullMQ,
not direct HTTP calls.

```text
demo-service does not know if notification-service is busy.
notification-service does not know who called the API.
Redis holds the job until a worker can process it.
```

This gives you:

- better response time
- retry support
- worker scaling
- separation of responsibilities
- less coupling between services

## Queue Model vs Pub/Sub

This project uses a queue model:

```text
Producer -> Queue -> One worker processes each job
```

It is not classic Pub/Sub:

```text
Publisher -> Topic -> All subscribers receive the event
```

If you run multiple workers for this queue, BullMQ will distribute jobs among
them. One email job is processed by one worker, not by every worker.

## What Happens If The Worker Is Down?

If `notification-service` is stopped:

1. `demo-service` can still accept `POST /notify`.
2. BullMQ stores jobs in Redis.
3. Job status will usually show `waiting`.
4. When the worker starts again, it consumes the waiting jobs.

```mermaid
flowchart LR
  API[demo-service] -->|adds job| Redis[(Redis Queue)]
  Redis -->|job waits| Waiting[waiting state]
  Worker[notification-service restarts] -->|claims job| Redis
  Worker --> Completed[completed]
```

This is one of the biggest benefits of using a queue.

## Commands To Run

Start the system:

```bash
docker compose up -d
```

Create a notification:

```bash
curl -X POST http://localhost:3001/notify \
  -H "Content-Type: application/json" \
  -d '{"to":"student@example.com","subject":"Hello","message":"Queued email demo"}'
```

Check status:

```bash
curl http://localhost:3001/notify/1/status
```

Watch worker logs:

```bash
docker compose logs -f notification-service
```

Stop the system:

```bash
docker compose down
```

## Mental Model

Think of this system like a restaurant:

```text
Client = customer
demo-service = cashier taking the order
Redis queue = order ticket rail
notification-service = kitchen staff
Ethereal = completed meal preview
jobId = order number
status endpoint = order tracking screen
```

The cashier does not cook the food. The cashier takes the order, gives you an
order number, and the kitchen processes it asynchronously.

That is the core idea of this notification system.
