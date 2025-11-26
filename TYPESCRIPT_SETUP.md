# TypeScript Setup & Development Guide

## Project Structure (TypeScript)

```
microservices/
├── task-router-service/
│   ├── src/
│   │   └── index.ts              (Main application - TypeScript)
│   ├── dist/                     (Compiled JavaScript - auto-generated)
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env
│   └── Dockerfile
├── delivery-service/
│   ├── src/
│   │   └── index.ts              (Main application - TypeScript)
│   ├── dist/                     (Compiled JavaScript - auto-generated)
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env
│   └── Dockerfile
├── logging-service/
│   ├── src/
│   │   └── index.ts              (Main application - TypeScript)
│   ├── dist/                     (Compiled JavaScript - auto-generated)
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env
│   └── Dockerfile
├── docker-compose.yml
└── README.md
```

## Development Setup

### Prerequisites
- Node.js 18+
- npm or yarn
- TypeScript 5.1+

### Installation

**1. Install Dependencies for All Services**:
```bash
# Task Router
cd task-router-service
npm install
cd ..

# Delivery Service
cd delivery-service
npm install
cd ..

# Logging Service
cd logging-service
npm install
cd ..
```

### Development Commands

**Compile TypeScript**:
```bash
# Each service
cd task-router-service
npm run build

# Watch mode (auto-compile on file changes)
npm run watch
```

**Run Services**:
```bash
# Development (with ts-node - no build needed)
cd task-router-service
npm run dev

# Production (uses compiled JavaScript)
npm run build
npm start
```

### TypeScript Configuration

Each service has a `tsconfig.json` with:
- **Target**: ES2020
- **Module**: CommonJS
- **Strict Mode**: Enabled
- **ESM Interop**: Enabled
- **Source Maps**: Generated

### Key TypeScript Features Used

#### 1. Interfaces and Types

**Task Router Service**:
```typescript
interface Message {
  recipient: string;
  channel: 'email' | 'sms' | 'whatsapp';
  subject: string;
  body: string;
  priority?: 'low' | 'medium' | 'high';
}

interface ApiResponse {
  success: boolean;
  messageId?: string;
  traceId?: string;
  channel?: string;
  message?: string;
  error?: string;
}
```

**Delivery Service**:
```typescript
interface DeliveryMessage {
  messageId: string;
  traceId: string;
  recipient: string;
  channel: 'email' | 'sms' | 'whatsapp';
  subject: string;
  body: string;
  priority: string;
  timestamp: Date;
  status: string;
}

interface DBMessage {
  id: number;
  messageId: string;
  traceId: string;
  recipient: string;
  channel: string;
  subject: string;
  body: string;
  status: string;
  deliveredAt: string | null;
  createdAt: string;
  failureReason: string | null;
}
```

**Logging Service**:
```typescript
interface LogEntry {
  logId?: string;
  traceId: string;
  messageId?: string;
  status: string;
  service?: string;
  channel?: string;
  timestamp?: Date;
  error?: string;
  processingTime?: number;
}

interface StoredLog extends LogEntry {
  logId: string;
  timestamp: Date;
}
```

#### 2. Express Types

```typescript
import express, { Express, Request, Response } from 'express';

// Type-safe routes
app.post('/api/messages', async (req: Request, res: Response): Promise<void> => {
  const result: ApiResponse = await routeMessage(req.body);
  if (result.success) {
    res.status(202).json(result);
  } else {
    res.status(400).json(result);
  }
});
```

#### 3. RabbitMQ Types

```typescript
import amqp, { Connection, Channel, Message as AMQPMessage } from 'amqplib';

let channel: Channel;

async function initRabbitMQ(): Promise<void> {
  const connection: Connection = await amqp.connect(url);
  channel = await connection.createChannel();
}
```

#### 4. Logger Types

```typescript
import winston, { Logger } from 'winston';

const logger: Logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  transports: [...]
});
```

#### 5. Async/Await with Promise Types

```typescript
async function storeMessage(
  message: DeliveryMessage,
  status: string,
  failureReason: string | null = null
): Promise<void> {
  return new Promise((resolve, reject) => {
    db.run(sql, params, (err: Error | null) => {
      if (err) reject(err);
      else resolve();
    });
  });
}
```

#### 6. Union and Optional Types

```typescript
// Union type for channels
channel: 'email' | 'sms' | 'whatsapp'

// Optional properties
priority?: 'low' | 'medium' | 'high'
error?: string
deliveredAt: string | null

// Function return union
async function routeMessage(message: any): Promise<ApiResponse>
```

### Type Safety Benefits

1. **Compile-Time Error Detection**: Catches errors before runtime
2. **IDE Autocomplete**: Better IntelliSense support
3. **Self-Documenting Code**: Types serve as documentation
4. **Refactoring Safety**: TypeScript helps prevent breaking changes
5. **Better Team Collaboration**: Clear contracts between modules

### Running with Docker

Build and run with Docker (TypeScript automatically compiled during build):

```bash
# Build images
docker-compose build

# Run services
docker-compose up -d

# View logs
docker-compose logs -f task-router
docker-compose logs -f delivery
docker-compose logs -f logging
```

### Production Deployment

**For Production**:

1. Build all services:
```bash
npm run build
```

2. Run compiled JavaScript (no TypeScript needed):
```bash
npm start
```

3. Or use Docker (handles build automatically)

### Debugging

**Enable Source Maps**:
- TypeScript generates `.js.map` files
- Use Node debugger with source maps
- VSCode debugging works with source maps

**Debug Configuration** (VSCode `.vscode/launch.json`):
```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "launch",
      "name": "Launch Task Router",
      "program": "${workspaceFolder}/task-router-service/src/index.ts",
      "outFiles": ["${workspaceFolder}/task-router-service/dist/**/*.js"],
      "preLaunchTask": "npm: build"
    }
  ]
}
```

### Type Checking Without Building

Run TypeScript type checker without emitting JavaScript:

```bash
npx tsc --noEmit
```

### Benefits of This TypeScript Implementation

✅ **Full Type Safety**: All APIs have strict types
✅ **Better IDE Support**: Full autocomplete and error detection
✅ **Cleaner Error Messages**: TypeScript errors caught early
✅ **Easier Maintenance**: Clear interfaces and contracts
✅ **Production Ready**: Builds to optimized JavaScript
✅ **Source Maps**: Debugging with original TypeScript code
✅ **Self-Documenting**: Types replace verbose comments

### Migration from JavaScript

The codebase has been completely migrated:
- ✅ All `.js` files converted to `.ts`
- ✅ All interfaces and types defined
- ✅ Full type annotations on functions
- ✅ Promise/async typing
- ✅ Library types (`@types/*`)

### Package Dependencies Added

```json
"devDependencies": {
  "@types/express": "^4.17.17",
  "@types/node": "^20.3.1",
  "@types/uuid": "^9.0.2",
  "@types/amqplib": "^0.10.1",
  "typescript": "^5.1.3",
  "ts-node": "^10.9.1"
}
```

### Quick Start Guide

```bash
# 1. Install dependencies
npm install

# 2. Run in development (with ts-node)
npm run dev

# 3. Or build and run for production
npm run build
npm start

# 4. Watch mode for development
npm run watch
```

## Architecture Benefits with TypeScript

1. **Service Interfaces**: Clear contracts between services
2. **Type Safety**: Prevent message malformation
3. **Database Types**: SQLite results are properly typed
4. **API Types**: Request/response types validated
5. **Error Handling**: Proper error type handling

---

**Version**: 1.0.0  
**Language**: TypeScript 5.1  
**Node**: 18+  
**Runtime**: Node.js
