# API Reference - Communication Aggregator System

## Base URLs

```
Task Router Service:    http://localhost:3001
Delivery Service:       http://localhost:3002
Logging Service:        http://localhost:3003
```

---

## Task Router Service (Port 3001)

### REST Endpoints

#### 1. Send Message
**Endpoint**: `POST /api/messages`

**Request Body**:
```json
{
  "recipient": "user@example.com",      // Required: valid email
  "channel": "email",                   // Required: email|sms|whatsapp
  "subject": "Welcome",                 // Required: message subject
  "body": "Welcome to service!",        // Required: message content
  "priority": "high"                    // Optional: low|medium|high (default: medium)
}
```

**Success Response** (HTTP 202):
```json
{
  "success": true,
  "messageId": "550e8400-e29b-41d4-a716-446655440000",
  "traceId": "trace-550e8400-e29b-41d4-a716-446655440001",
  "channel": "email",
  "message": "Message queued for delivery"
}
```

**Error Response** (HTTP 400):
```json
{
  "success": false,
  "error": "recipient must be a valid email",
  "traceId": "trace-550e8400-e29b-41d4-a716-446655440002"
}
```

**Duplicate Response** (HTTP 400):
```json
{
  "success": false,
  "error": "Duplicate message rejected",
  "traceId": "trace-550e8400-e29b-41d4-a716-446655440003"
}
```

**Example**:
```bash
curl -X POST http://localhost:3001/api/messages \
  -H "Content-Type: application/json" \
  -d '{
    "recipient": "john@example.com",
    "channel": "email",
    "subject": "Welcome",
    "body": "Hello John!",
    "priority": "high"
  }'
```

#### 2. Health Check
**Endpoint**: `GET /health`

**Response** (HTTP 200):
```json
{
  "status": "healthy",
  "service": "task-router"
}
```

**Example**:
```bash
curl http://localhost:3001/health
```

### GraphQL Endpoints

#### GraphQL Query
**Endpoint**: `POST /graphql`

**Schema**:
```graphql
type Query {
  health: String
}

type Mutation {
  sendMessage(
    recipient: String!
    channel: String!
    subject: String!
    body: String!
    priority: String
  ): Message
}

type Message {
  messageId: String
  traceId: String
  status: String
  message: String
}
```

**Example Query**:
```graphql
query {
  health
}
```

**Example Mutation**:
```graphql
mutation {
  sendMessage(
    recipient: "jane@example.com"
    channel: "sms"
    subject: "OTP"
    body: "Your code is 123456"
    priority: "high"
  ) {
    messageId
    traceId
    status
    message
  }
}
```

**cURL Example**:
```bash
curl -X POST http://localhost:3001/graphql \
  -H "Content-Type: application/json" \
  -d '{
    "query": "mutation { sendMessage(recipient: \"test@example.com\", channel: \"email\", subject: \"Test\", body: \"Test message\", priority: \"medium\") { messageId traceId status message } }"
  }'
```

---

## Delivery Service (Port 3002)

### REST Endpoints

#### 1. Get All Messages
**Endpoint**: `GET /api/messages`

**Query Parameters**:
- `limit` (optional): Number of messages to return (default: 100)

**Response** (HTTP 200):
```json
[
  {
    "id": 1,
    "messageId": "550e8400-e29b-41d4-a716-446655440000",
    "traceId": "trace-550e8400-e29b-41d4-a716-446655440001",
    "recipient": "john@example.com",
    "channel": "email",
    "subject": "Welcome",
    "body": "Welcome to our service!",
    "status": "DELIVERED",
    "deliveredAt": "2025-11-26T10:30:45.123Z",
    "createdAt": "2025-11-26T10:30:40.000Z",
    "failureReason": null
  }
]
```

**Example**:
```bash
curl "http://localhost:3002/api/messages?limit=50"
```

#### 2. Get Message by ID
**Endpoint**: `GET /api/messages/:messageId`

**Path Parameters**:
- `messageId` (required): UUID of the message

**Response** (HTTP 200):
```json
{
  "id": 1,
  "messageId": "550e8400-e29b-41d4-a716-446655440000",
  "traceId": "trace-550e8400-e29b-41d4-a716-446655440001",
  "recipient": "john@example.com",
  "channel": "email",
  "subject": "Welcome",
  "body": "Welcome to our service!",
  "status": "DELIVERED",
  "deliveredAt": "2025-11-26T10:30:45.123Z",
  "createdAt": "2025-11-26T10:30:40.000Z",
  "failureReason": null
}
```

**Error Response** (HTTP 404):
```json
null
```

**Example**:
```bash
curl http://localhost:3002/api/messages/550e8400-e29b-41d4-a716-446655440000
```

#### 3. Get Delivery Attempts
**Endpoint**: `GET /api/messages/:messageId/attempts`

**Path Parameters**:
- `messageId` (required): UUID of the message

**Response** (HTTP 200):
```json
[
  {
    "id": 1,
    "messageId": "550e8400-e29b-41d4-a716-446655440000",
    "attemptNumber": 1,
    "status": "DELIVERED",
    "timestamp": "2025-11-26T10:30:42.456Z"
  },
  {
    "id": 2,
    "messageId": "550e8400-e29b-41d4-a716-446655440000",
    "attemptNumber": 2,
    "status": "FAILED",
    "timestamp": "2025-11-26T10:30:43.789Z"
  }
]
```

**Example**:
```bash
curl http://localhost:3002/api/messages/550e8400-e29b-41d4-a716-446655440000/attempts
```

#### 4. Health Check
**Endpoint**: `GET /health`

**Response** (HTTP 200):
```json
{
  "status": "healthy",
  "service": "delivery-service"
}
```

**Example**:
```bash
curl http://localhost:3002/health
```

---

## Logging Service (Port 3003)

### REST Endpoints

#### 1. Store Log Entry
**Endpoint**: `POST /api/logs`

**Request Body**:
```json
{
  "traceId": "trace-550e8400-e29b-41d4-a716-446655440001",
  "messageId": "550e8400-e29b-41d4-a716-446655440000",
  "status": "DELIVERED",
  "service": "delivery-service",
  "channel": "email",
  "timestamp": "2025-11-26T10:30:42.456Z",
  "error": null,
  "processingTime": 2345
}
```

**Response** (HTTP 201):
```json
{
  "success": true,
  "message": "Log stored successfully",
  "logId": "log-uuid-12345"
}
```

**Example**:
```bash
curl -X POST http://localhost:3003/api/logs \
  -H "Content-Type: application/json" \
  -d '{
    "traceId": "trace-abc123",
    "messageId": "msg-123",
    "status": "DELIVERED",
    "service": "delivery-service",
    "channel": "email",
    "timestamp": "2025-11-26T10:30:42.456Z"
  }'
```

#### 2. Get Recent Logs
**Endpoint**: `GET /api/logs`

**Query Parameters**:
- `limit` (optional): Number of logs to return (default: 100)

**Response** (HTTP 200):
```json
[
  {
    "logId": "log-1",
    "traceId": "trace-550e8400-e29b-41d4-a716-446655440001",
    "messageId": "550e8400-e29b-41d4-a716-446655440000",
    "status": "ROUTED_TO_DELIVERY",
    "channel": "email",
    "service": "task-router-service",
    "timestamp": "2025-11-26T10:30:40.123Z"
  },
  {
    "logId": "log-2",
    "traceId": "trace-550e8400-e29b-41d4-a716-446655440001",
    "messageId": "550e8400-e29b-41d4-a716-446655440000",
    "status": "EMAIL_DELIVERED",
    "channel": "email",
    "service": "delivery-service",
    "timestamp": "2025-11-26T10:30:42.456Z"
  }
]
```

**Example**:
```bash
curl "http://localhost:3003/api/logs?limit=20"
```

#### 3. Get Logs by Trace ID
**Endpoint**: `GET /api/logs/trace/:traceId`

**Path Parameters**:
- `traceId` (required): Trace ID to search

**Response** (HTTP 200):
```json
[
  {
    "logId": "log-1",
    "traceId": "trace-550e8400-e29b-41d4-a716-446655440001",
    "messageId": "550e8400-e29b-41d4-a716-446655440000",
    "status": "ROUTED_TO_DELIVERY",
    "channel": "email",
    "service": "task-router-service",
    "timestamp": "2025-11-26T10:30:40.123Z"
  },
  {
    "logId": "log-2",
    "traceId": "trace-550e8400-e29b-41d4-a716-446655440001",
    "messageId": "550e8400-e29b-41d4-a716-446655440000",
    "status": "EMAIL_DELIVERED",
    "channel": "email",
    "service": "delivery-service",
    "timestamp": "2025-11-26T10:30:42.456Z"
  }
]
```

**Example**:
```bash
curl http://localhost:3003/api/logs/trace/trace-550e8400-e29b-41d4-a716-446655440001
```

#### 4. Get Logs by Message ID
**Endpoint**: `GET /api/logs/message/:messageId`

**Path Parameters**:
- `messageId` (required): Message ID to search

**Response** (HTTP 200):
```json
[
  {
    "logId": "log-1",
    "traceId": "trace-550e8400-e29b-41d4-a716-446655440001",
    "messageId": "550e8400-e29b-41d4-a716-446655440000",
    "status": "VALIDATION_COMPLETE",
    "service": "task-router-service",
    "timestamp": "2025-11-26T10:30:40.123Z"
  }
]
```

**Example**:
```bash
curl http://localhost:3003/api/logs/message/550e8400-e29b-41d4-a716-446655440000
```

#### 5. Health Check
**Endpoint**: `GET /health`

**Response** (HTTP 200):
```json
{
  "status": "healthy",
  "service": "logging-service",
  "elasticsearch": "connected"
}
```

Alternative response if Elasticsearch is unavailable:
```json
{
  "status": "healthy",
  "service": "logging-service",
  "elasticsearch": "using in-memory storage"
}
```

**Example**:
```bash
curl http://localhost:3003/health
```

---

## Error Codes

### Task Router Service

| Code | Message | Cause |
|------|---------|-------|
| 400 | recipient must be a valid email | Invalid email format |
| 400 | channel must be one of email, sms, whatsapp | Invalid channel |
| 400 | subject is required | Missing subject field |
| 400 | body is required | Missing body field |
| 400 | Duplicate message rejected | Hash matches previous message |

### Delivery Service

| Code | Message | Cause |
|------|---------|-------|
| 200 | Message data | Success (returns message object) |
| 500 | Database error | Internal database error |

### Logging Service

| Code | Message | Cause |
|------|---------|-------|
| 201 | Log stored successfully | Success |
| 500 | Elasticsearch error | Storage failure |

---

## Status Values

### Message Status (Delivery Service)
- `PENDING`: Message received, awaiting delivery
- `DELIVERED`: Successfully delivered
- `FAILED`: Delivery failed

### Log Status (Logging Service)
- `VALIDATION_FAILED`: Message validation failed
- `DUPLICATE_REJECTED`: Duplicate message detected
- `ROUTED_TO_DELIVERY`: Routed to delivery queue
- `EMAIL_DELIVERED`: Email successfully delivered
- `SMS_DELIVERED`: SMS successfully delivered
- `WHATSAPP_DELIVERED`: WhatsApp successfully delivered
- `DELIVERY_FAILED`: Delivery attempt failed
- `ROUTING_FAILED`: Routing error occurred

---

## Message Priority Levels

- `low`: Standard priority
- `medium`: Normal priority (default)
- `high`: Urgent priority

---

## Channel Types

- `email`: Email delivery
- `sms`: SMS delivery
- `whatsapp`: WhatsApp delivery

---

## Request/Response Headers

**Recommended Headers**:
```
Content-Type: application/json
Accept: application/json
```

---

## Rate Limiting

Currently not implemented. Future enhancement planned.

---

## Authentication

Currently not implemented. Future enhancement planned.

---

## Pagination

APIs support `limit` parameter for pagination. Default limit: 100, Max: 1000.

---

## Complete Workflow Example

### 1. Send Message
```bash
curl -X POST http://localhost:3001/api/messages \
  -H "Content-Type: application/json" \
  -d '{
    "recipient": "test@example.com",
    "channel": "email",
    "subject": "Welcome",
    "body": "Welcome to our service!",
    "priority": "high"
  }'
```

**Response**:
```json
{
  "success": true,
  "messageId": "abc123",
  "traceId": "trace-abc123",
  "channel": "email",
  "message": "Message queued for delivery"
}
```

### 2. Check Status
```bash
curl http://localhost:3002/api/messages/abc123
```

**Response**:
```json
{
  "id": 1,
  "messageId": "abc123",
  "traceId": "trace-abc123",
  "recipient": "test@example.com",
  "channel": "email",
  "subject": "Welcome",
  "body": "Welcome to our service!",
  "status": "DELIVERED",
  "deliveredAt": "2025-11-26T10:30:45.123Z",
  "createdAt": "2025-11-26T10:30:40.000Z",
  "failureReason": null
}
```

### 3. View Complete Journey
```bash
curl http://localhost:3003/api/logs/trace/trace-abc123
```

**Response**:
```json
[
  {
    "logId": "log-1",
    "traceId": "trace-abc123",
    "messageId": "abc123",
    "status": "ROUTED_TO_DELIVERY",
    "service": "task-router-service",
    "timestamp": "2025-11-26T10:30:40.000Z"
  },
  {
    "logId": "log-2",
    "traceId": "trace-abc123",
    "messageId": "abc123",
    "status": "EMAIL_DELIVERED",
    "service": "delivery-service",
    "timestamp": "2025-11-26T10:30:42.456Z"
  }
]
```

---

## Notes

- All timestamps are in ISO 8601 format (UTC)
- All UUIDs are version 4 (random)
- Message IDs are unique across the system
- Trace IDs enable end-to-end tracking
- Duplicate detection is based on hash (recipient:channel:body)
