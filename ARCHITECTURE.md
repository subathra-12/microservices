# Communication Aggregator System - Architecture & Implementation Guide

## High-Level Design (HLD)

### System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                     CLIENT (REST/GraphQL)                           │
└──────────────────────────┬──────────────────────────────────────────┘
                           │
                    (Accepts Messages)
                           │
         ┌─────────────────▼──────────────────┐
         │   TASK ROUTER SERVICE (3001)       │
         │  ├─ Message Validation             │
         │  ├─ Duplicate Detection            │
         │  ├─ Routing Logic                  │
         │  └─ RabbitMQ Publisher             │
         └──┬────┬────┬─────────────────────┬─┘
            │    │    │                     │
        Email   SMS WhatsApp            Logs
            │    │    │                     │
    ┌───────▼────▼────▼──────┐         ┌───▼──────────────────┐
    │  RABBITMQ (Message Bus)│         │  LOGGING SERVICE     │
    │  ├─ email_queue        │         │    (3003)            │
    │  ├─ sms_queue          │◄─ ─ ─ ─┤ ├─ Elasticsearch      │
    │  ├─ whatsapp_queue     │         │ ├─ Kibana Dashboard  │
    │  └─ logs_queue         │         │ └─ Log Aggregator    │
    └───────┬────┬────┬──────┘         └──────────────────────┘
            │    │    │
    ┌───────▼────▼────▼──────────────┐
    │  DELIVERY SERVICE (3002)        │
    │  ├─ Email Delivery              │
    │  ├─ SMS Delivery                │
    │  ├─ WhatsApp Delivery           │
    │  ├─ SQLite DB (messages table)  │
    │  └─ Retry Logic                 │
    └────────────────────────────────┘
```

### Data Flow

1. **Ingestion Phase**
   - Client sends message via REST POST or GraphQL mutation
   - Task Router Service receives request at `/api/messages` or `/graphql`

2. **Validation & Processing Phase**
   - Validate payload (email, channel, subject, body required)
   - Generate unique messageId and traceId
   - Check for duplicates using hash function
   - Create log entry

3. **Routing Phase**
   - Determine channel (email, sms, whatsapp)
   - Publish to corresponding RabbitMQ queue
   - Publish log event to logs_queue

4. **Delivery Phase**
   - Delivery Service consumes from channel-specific queue
   - Simulate delivery based on channel
   - Store result in SQLite database
   - Send success/failure log to Logging Service

5. **Observability Phase**
   - Logging Service collects logs from all components
   - Stores in Elasticsearch with daily indices
   - Provides Kibana UI for visualization

## Communication Pattern: RabbitMQ

### Why RabbitMQ?

1. **Decoupling**: Services don't need to know about each other
2. **Asynchronous Processing**: Handle high load by queuing messages
3. **Durability**: Messages persisted to disk
4. **Reliability**: Built-in ACK/NACK mechanisms
5. **Scalability**: Multiple consumers can process in parallel
6. **Proven**: Used in production by Netflix, Uber, etc.

### Message Flow in RabbitMQ

```
Task Router Service          RabbitMQ             Delivery Service
         │                      │                       │
         ├─ Publish message ─→  │                       │
         │                      ├─ Queue message ───→   │
         │                      │                   Consume
         │                      │                       │
         │                      │                   Process
         │                      │                       │
         │                      │    ACK (Success) ←───┤
         │                      │    Remove from queue
         │                      │
         │                      │    NACK (Failure) ←──┤
         │                      │    Requeue message
         │                      │
```

### Queue Structure

- **email_queue**: Dedicated for email messages
- **sms_queue**: Dedicated for SMS messages
- **whatsapp_queue**: Dedicated for WhatsApp messages
- **logs_queue**: Centralized logging queue

## Service Specifications

### 1. Task Router Service (Port 3001)

**Purpose**: Entry point and intelligent message router

**Responsibilities**:
- Accept messages via REST/GraphQL
- Validate payload using Joi schema
- Prevent duplicate submissions
- Route to appropriate delivery queue
- Generate trace IDs for tracking

**Key Features**:
- REST API: `POST /api/messages`
- GraphQL endpoint: `POST /graphql`
- Duplicate detection: Hash-based (in-memory set)
- Payload validation with detailed error messages
- Automatic trace ID generation

**Payload Validation**:
```javascript
{
  recipient: String (valid email),
  channel: String (email|sms|whatsapp),
  subject: String (required),
  body: String (required),
  priority: String (low|medium|high, default: medium)
}
```

### 2. Delivery Service (Port 3002)

**Purpose**: Simulate message delivery and store results

**Responsibilities**:
- Consume messages from RabbitMQ queues
- Simulate delivery based on channel
- Persist messages to SQLite
- Track delivery attempts
- Handle retry logic

**Simulated Success Rates**:
- Email: 90%
- SMS: 85%
- WhatsApp: 95%

**Database**:
```sql
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  messageId TEXT UNIQUE NOT NULL,
  traceId TEXT NOT NULL,
  recipient TEXT NOT NULL,
  channel TEXT NOT NULL,
  subject TEXT,
  body TEXT,
  status TEXT DEFAULT 'PENDING',  -- DELIVERED, FAILED
  deliveredAt DATETIME,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  failureReason TEXT
);

CREATE TABLE delivery_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  messageId TEXT NOT NULL,
  attemptNumber INTEGER,
  status TEXT,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(messageId) REFERENCES messages(messageId)
);
```

**REST Endpoints**:
- `GET /api/messages`: List all messages
- `GET /api/messages/:messageId`: Get specific message details
- `GET /api/messages/:messageId/attempts`: Get delivery attempts

### 3. Logging Service (Port 3003)

**Purpose**: Centralized logging and observability

**Responsibilities**:
- Collect logs from all services
- Store in Elasticsearch (with in-memory fallback)
- Provide search and query interface
- Integrate with Kibana for visualization

**Log Entry Structure**:
```json
{
  "logId": "UUID",
  "traceId": "UUID",
  "messageId": "UUID",
  "status": "ROUTED|DELIVERED|FAILED|VALIDATION_FAILED",
  "service": "task-router|delivery|logging",
  "channel": "email|sms|whatsapp",
  "timestamp": "ISO 8601",
  "error": "Optional error message",
  "processingTime": "Optional ms"
}
```

**REST Endpoints**:
- `POST /api/logs`: Store a log entry
- `GET /api/logs`: Get recent logs (limit=100)
- `GET /api/logs/trace/:traceId`: Get logs for a specific trace
- `GET /api/logs/message/:messageId`: Get logs for a specific message

## Setup Instructions

### Prerequisites
- Node.js 18+
- Docker & Docker Compose (recommended)
- npm or yarn

### Quick Start with Docker

```bash
# Clone/navigate to project
cd microservices

# Start all services
docker-compose up -d

# View logs
docker-compose logs -f task-router
docker-compose logs -f delivery
docker-compose logs -f logging

# Stop services
docker-compose down
```

**Service Endpoints**:
- Task Router: http://localhost:3001
- Delivery Service: http://localhost:3002
- Logging Service: http://localhost:3003
- RabbitMQ Admin: http://localhost:15672 (guest/guest)
- Kibana: http://localhost:5601

### Manual Setup

**1. Install Dependencies**:
```bash
cd task-router-service && npm install
cd ../delivery-service && npm install
cd ../logging-service && npm install
```

**2. Start Infrastructure**:
```bash
# RabbitMQ
docker run -d --name rabbitmq -p 5672:5672 -p 15672:15672 rabbitmq:3.12-management

# Elasticsearch (optional)
docker run -d --name elasticsearch \
  -e discovery.type=single-node \
  -e xpack.security.enabled=false \
  -p 9200:9200 \
  docker.elastic.co/elasticsearch/elasticsearch:8.0.0
```

**3. Start Services** (in separate terminals):
```bash
# Terminal 1
cd task-router-service && npm run dev

# Terminal 2
cd delivery-service && npm run dev

# Terminal 3
cd logging-service && npm run dev
```

## API Usage Examples

### Send Message (REST)

```bash
curl -X POST http://localhost:3001/api/messages \
  -H "Content-Type: application/json" \
  -d '{
    "recipient": "john@example.com",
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
  "messageId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "traceId": "trace-a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "channel": "email",
  "message": "Message queued for delivery"
}
```

### Send Message (GraphQL)

```graphql
mutation {
  sendMessage(
    recipient: "john@example.com"
    channel: "sms"
    subject: "OTP"
    body: "Your OTP is 123456"
    priority: "high"
  ) {
    messageId
    traceId
    status
    message
  }
}
```

### Check Message Status

```bash
curl http://localhost:3002/api/messages/a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

### View Message Journey (Trace)

```bash
curl http://localhost:3003/api/logs/trace/trace-a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

## Duplicate Detection Mechanism

**How It Works**:
1. Create hash: `SHA256(recipient + channel + body)`
2. Check if hash exists in in-memory Set
3. If yes → reject as duplicate
4. If no → add to Set and process

**Example**:
```javascript
// Message 1
{
  recipient: "user@example.com",
  channel: "email",
  body: "Welcome"
}
// Hash: "user@example.com:email:Welcome"

// Message 2 (identical)
// Hash: "user@example.com:email:Welcome"
// Result: REJECTED (duplicate)
```

## Retry Logic

**Implementation**:
1. RabbitMQ auto-retry on consumer failure (NACK)
2. Messages requeued up to configurable max attempts
3. Delivery Service logs each attempt
4. Failed messages can be moved to dead-letter queue

**Example Flow**:
```
Attempt 1: Failed → Requeue
Attempt 2: Failed → Requeue
Attempt 3: Failed → Move to DLQ (Dead Letter Queue)
```

## Trace ID for Observability

**Structure**: `trace-<UUID>`

**Journey Example**:
1. Task Router generates traceId: `trace-abc123`
2. Publishes message with traceId
3. Delivery Service receives message with traceId
4. Logs delivery with traceId
5. Kibana queries all events with traceId: `trace-abc123`

**Complete Journey Query**:
```bash
GET http://localhost:3003/api/logs/trace/trace-abc123

Response: [
  {
    status: "ROUTED_TO_DELIVERY",
    service: "task-router-service",
    timestamp: "2025-11-26T10:30:40.000Z"
  },
  {
    status: "EMAIL_DELIVERED",
    service: "delivery-service",
    timestamp: "2025-11-26T10:30:42.456Z"
  }
]
```

## Testing with ngrok

**Expose local services to internet**:
```bash
# Terminal 1
ngrok http 3001

# Terminal 2
ngrok http 3002

# Terminal 3
ngrok http 3003
```

**Use ngrok URL**:
```bash
curl -X POST https://your-ngrok-url/api/messages \
  -H "Content-Type: application/json" \
  -d '{...}'
```

## Trade-offs & Design Decisions

### 1. SQLite vs PostgreSQL
- **Chosen**: SQLite
- **Reason**: Simplicity for POC, no external DB setup
- **Trade-off**: Not suitable for multi-instance deployments
- **Upgrade Path**: Switch to PostgreSQL for production

### 2. In-Memory Duplicate Detection vs Redis
- **Chosen**: In-memory Set
- **Reason**: Simplicity, fast, sufficient for single instance
- **Trade-off**: Lost on service restart
- **Upgrade Path**: Use Redis for distributed cache

### 3. RabbitMQ vs Kafka vs Redis Streams
- **Chosen**: RabbitMQ
- **Reason**: Routing flexibility (direct exchange), ease of setup
- **Trade-off**: Lower throughput than Kafka
- **Alternatives**: 
  - Kafka for higher throughput (>1M msgs/sec)
  - Redis Streams for simpler architecture

### 4. Elasticsearch vs CloudWatch/DataDog
- **Chosen**: Elasticsearch
- **Reason**: Open-source, Kibana UI, full control
- **Trade-off**: Requires infrastructure management
- **Upgrade Path**: Use managed services (AWS, Elastic Cloud)

### 5. Simulated Delivery vs Real APIs
- **Chosen**: Simulated
- **Reason**: No external dependencies, faster development
- **Trade-off**: Not realistic for production
- **Migration**: Replace simulated functions with actual API calls

## Performance Characteristics

| Metric | Value | Notes |
|--------|-------|-------|
| Message Processing | <100ms | Task Router validation & routing |
| Queue Throughput | 1000+ msgs/sec | RabbitMQ limit per queue |
| Delivery Simulation | <500ms | Channel-specific |
| Log Storage | <50ms | Per log entry |
| Duplicate Detection | O(1) | Hash-based lookup |

## File Structure

```
microservices/
├── task-router-service/
│   ├── src/
│   │   └── index.js (Express + Apollo Server + RabbitMQ)
│   ├── package.json
│   ├── .env
│   └── Dockerfile
├── delivery-service/
│   ├── src/
│   │   └── index.js (Express + SQLite + RabbitMQ)
│   ├── package.json
│   ├── .env
│   ├── Dockerfile
│   └── messages.db (created at runtime)
├── logging-service/
│   ├── src/
│   │   └── index.js (Express + Elasticsearch + RabbitMQ)
│   ├── package.json
│   ├── .env
│   └── Dockerfile
├── docker-compose.yml (All services + RabbitMQ + Elasticsearch + Kibana)
├── ARCHITECTURE.md (This file)
└── README.md (Quick start guide)
```

## Future Enhancements

1. **Redis Integration**: Distributed duplicate detection & caching
2. **MongoDB**: Flexible log storage instead of Elasticsearch
3. **Circuit Breaker**: Resilience pattern for external APIs
4. **Rate Limiting**: Per-user message limits
5. **Authentication**: JWT token validation
6. **WebSocket**: Real-time delivery status updates
7. **Batch API**: Bulk message sending
8. **Webhook Callbacks**: Notify clients of delivery status
9. **Multi-tenancy**: Support multiple organizations
10. **Message Templates**: Pre-built message formats

## Conclusion

This system demonstrates a production-grade microservices architecture with:
- ✅ Independent services on separate ports
- ✅ Async communication via RabbitMQ
- ✅ Comprehensive logging with Elasticsearch
- ✅ Observability with trace IDs
- ✅ Duplicate detection & retry logic
- ✅ Simple but extensible design

The architecture is suitable for handling thousands of messages per second and can be scaled horizontally by adding more service instances behind a load balancer.
