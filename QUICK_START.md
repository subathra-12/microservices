# Quick Start Guide - Communication Aggregator System

## 🚀 Get Started in 5 Minutes

### Option 1: Docker Compose (Recommended)

**Prerequisites**: Docker and Docker Compose installed

```bash
# Navigate to project
cd microservices

# Start all services
docker-compose up -d

# Check if all services are running
docker-compose ps

# View logs
docker-compose logs -f

# Wait for services to be ready (~30 seconds)
```

**Services are now available at**:
- Task Router API: `http://localhost:3001`
- Task Router GraphQL: `http://localhost:3001/graphql`
- Delivery Service: `http://localhost:3002`
- Logging Service: `http://localhost:3003`
- RabbitMQ Management: `http://localhost:15672` (guest/guest)
- Kibana: `http://localhost:5601`

### Option 2: Local Installation

**Prerequisites**: Node.js 18+, RabbitMQ running locally

**1. Install Dependencies**:
```bash
# Install for each service
cd task-router-service && npm install
cd ../delivery-service && npm install
cd ../logging-service && npm install
cd ..
```

**2. Start RabbitMQ**:
```bash
docker run -d --name rabbitmq -p 5672:5672 -p 15672:15672 rabbitmq:3.12-management
```

**3. Start Services** (in separate terminals):
```bash
# Terminal 1: Task Router
cd task-router-service && npm run dev

# Terminal 2: Delivery Service
cd delivery-service && npm run dev

# Terminal 3: Logging Service
cd logging-service && npm run dev
```

---

## 📤 Send Your First Message

### Using cURL (REST)

```bash
curl -X POST http://localhost:3001/api/messages \
  -H "Content-Type: application/json" \
  -d '{
    "recipient": "john@example.com",
    "channel": "email",
    "subject": "Welcome",
    "body": "Hello, welcome to our service!",
    "priority": "high"
  }'
```

**Expected Response**:
```json
{
  "success": true,
  "messageId": "550e8400-e29b-41d4-a716-446655440000",
  "traceId": "trace-550e8400-e29b-41d4-a716-446655440001",
  "channel": "email",
  "message": "Message queued for delivery"
}
```

### Using Postman

1. Import `postman-collection.json` into Postman
2. Set variables:
   - `task_router_url` = `http://localhost:3001`
   - `delivery_url` = `http://localhost:3002`
   - `logging_url` = `http://localhost:3003`
3. Run "Send Email Message" request
4. Copy `messageId` and `traceId` from response

### Using GraphQL

```bash
curl -X POST http://localhost:3001/graphql \
  -H "Content-Type: application/json" \
  -d '{
    "query": "mutation { sendMessage(recipient: \"user@example.com\", channel: \"sms\", subject: \"OTP\", body: \"Your code: 123456\", priority: \"high\") { messageId traceId status message } }"
  }'
```

---

## 🔍 Track Your Message

### Check Delivery Status

```bash
# Replace with your messageId
curl http://localhost:3002/api/messages/550e8400-e29b-41d4-a716-446655440000
```

### View Complete Journey

```bash
# Replace with your traceId
curl http://localhost:3003/api/logs/trace/trace-550e8400-e29b-41d4-a716-446655440001
```

---

## 🧪 Test Scenarios

### 1. Test Duplicate Detection

```bash
# Send first message
curl -X POST http://localhost:3001/api/messages \
  -H "Content-Type: application/json" \
  -d '{
    "recipient": "duplicate@example.com",
    "channel": "email",
    "subject": "Test",
    "body": "Same message",
    "priority": "high"
  }'

# Send identical message again
curl -X POST http://localhost:3001/api/messages \
  -H "Content-Type: application/json" \
  -d '{
    "recipient": "duplicate@example.com",
    "channel": "email",
    "subject": "Test",
    "body": "Same message",
    "priority": "high"
  }'
```

**Expected**: Second request should be rejected with error `"Duplicate message rejected"`

### 2. Test Validation

```bash
# Missing required 'body' field
curl -X POST http://localhost:3001/api/messages \
  -H "Content-Type: application/json" \
  -d '{
    "recipient": "invalid@example.com",
    "channel": "email",
    "subject": "Test"
  }'
```

**Expected**: Error with message `"body" is required`

### 3. Test All Channels

```bash
# Email
curl -X POST http://localhost:3001/api/messages \
  -H "Content-Type: application/json" \
  -d '{"recipient": "test@example.com", "channel": "email", "subject": "Test", "body": "Email message"}'

# SMS
curl -X POST http://localhost:3001/api/messages \
  -H "Content-Type: application/json" \
  -d '{"recipient": "test@example.com", "channel": "sms", "subject": "Test", "body": "SMS message"}'

# WhatsApp
curl -X POST http://localhost:3001/api/messages \
  -H "Content-Type: application/json" \
  -d '{"recipient": "test@example.com", "channel": "whatsapp", "subject": "Test", "body": "WhatsApp message"}'
```

### 4. View All Messages

```bash
curl http://localhost:3002/api/messages
```

### 5. View Recent Logs

```bash
curl http://localhost:3003/api/logs?limit=20
```

---

## 📊 Monitoring & Observability

### RabbitMQ Management UI
- URL: http://localhost:15672
- Username: `guest`
- Password: `guest`
- View: Queues, connections, messages

### Kibana Dashboard (if Elasticsearch running)
- URL: http://localhost:5601
- Create index pattern: `logs-*`
- View logs in real-time

### Service Health Check

```bash
curl http://localhost:3001/health
curl http://localhost:3002/health
curl http://localhost:3003/health
```

---

## 🛑 Stop Services

### Docker Compose
```bash
docker-compose down

# Remove volumes as well
docker-compose down -v
```

### Manual Stop
- Press `Ctrl+C` in each terminal

---

## 📝 Common Issues

### RabbitMQ Connection Failed
```bash
# Check if RabbitMQ is running
docker ps | grep rabbitmq

# If not, start it
docker run -d --name rabbitmq -p 5672:5672 -p 15672:15672 rabbitmq:3.12-management
```

### Port Already in Use
```bash
# Find process using port
lsof -i :3001

# Kill process (Linux/Mac)
kill -9 <PID>

# Windows PowerShell
Get-Process -Id (Get-NetTCPConnection -LocalPort 3001).OwningProcess | Stop-Process
```

### Database Already Locked
```bash
# Delete database and restart
rm delivery-service/messages.db
docker-compose restart delivery
```

### Elasticsearch Not Connecting
- Logging service will use in-memory storage (still works)
- Logs won't be searchable in Kibana
- Optional service - not required for basic functionality

---

## 📚 Next Steps

1. **Import Postman Collection**: `postman-collection.json`
2. **Read Architecture**: Check `ARCHITECTURE.md` for design details
3. **Test with ngrok**: Expose services to internet for testing
4. **Scale Up**: Add multiple service instances behind load balancer
5. **Real Integration**: Replace simulated delivery with real APIs

---

## 💡 Tips

- Use `traceId` to follow a message's journey across services
- Check logs for detailed error information
- Monitor RabbitMQ queues to detect bottlenecks
- Test duplicate detection with identical messages
- Verify delivery status in Delivery Service DB

---

## 🆘 Need Help?

Check the logs for detailed information:
```bash
docker-compose logs task-router
docker-compose logs delivery
docker-compose logs logging
```

Review `ARCHITECTURE.md` for design decisions and details.
