import express, { Express, Request, Response } from 'express';
import { ApolloServer, gql } from 'apollo-server-express';
import amqp, { Connection, Channel } from 'amqplib';
import { v4 as uuidv4 } from 'uuid';
import axios from 'axios';
import Joi from 'joi';
import winston, { Logger } from 'winston';
import dotenv from 'dotenv';

dotenv.config();

// Types and Interfaces
interface Message {
  recipient: string;
  channel: 'email' | 'sms' | 'whatsapp';
  subject: string;
  body: string;
  priority?: 'low' | 'medium' | 'high';
}

interface RouteMessage extends Message {
  messageId: string;
  traceId: string;
  timestamp: Date;
  status: string;
}

interface ApiResponse {
  success: boolean;
  messageId?: string;
  traceId?: string;
  channel?: string;
  message?: string;
  error?: string;
}

interface LogData {
  traceId: string;
  messageId?: string;
  status: string;
  error?: string;
  timestamp: Date;
  channel?: string;
  processingTime?: number;
}

// Application Setup
const app: Express = express();
app.use(express.json());

// Logger Configuration
const logger: Logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'router.log' })
  ]
});

// In-memory Storage for Duplicate Detection
const processedMessages: Set<string> = new Set();
const messageRetries: Map<string, number> = new Map();
const MAX_RETRIES = 3;

// Validation Schema
const messageSchema = Joi.object<Message>({
  recipient: Joi.string().email().required(),
  channel: Joi.string().valid('email', 'sms', 'whatsapp').required(),
  subject: Joi.string().required(),
  body: Joi.string().required(),
  priority: Joi.string().valid('low', 'medium', 'high').default('medium')
});

// RabbitMQ Connection
let channel: Channel;

async function initRabbitMQ(): Promise<void> {
  try {
    const connection: Connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672');
    channel = await connection.createChannel();

    // Assert Exchanges and Queues
    await channel.assertExchange('messages', 'direct', { durable: true });
    await channel.assertQueue('email_queue', { durable: true });
    await channel.assertQueue('sms_queue', { durable: true });
    await channel.assertQueue('whatsapp_queue', { durable: true });
    await channel.assertQueue('logs_queue', { durable: true });

    // Bind Queues to Exchange
    await channel.bindQueue('email_queue', 'messages', 'email');
    await channel.bindQueue('sms_queue', 'messages', 'sms');
    await channel.bindQueue('whatsapp_queue', 'messages', 'whatsapp');
    await channel.bindQueue('logs_queue', 'messages', 'log');

    logger.info('RabbitMQ connection established');
  } catch (error: any) {
    logger.error('RabbitMQ connection failed:', error.message);
    setTimeout(initRabbitMQ, 5000);
  }
}

// Utility Functions
function generateTraceId(): string {
  return `trace-${uuidv4()}`;
}

function validateMessage(message: any): { error: any; value: Message } {
  return messageSchema.validate(message);
}

function isDuplicate(messageHash: string): boolean {
  return processedMessages.has(messageHash);
}

function createMessageHash(message: Message): string {
  return `${message.recipient}:${message.channel}:${message.body}`;
}

async function publishToQueue(
  exchange: string,
  routingKey: string,
  message: any
): Promise<void> {
  try {
    await channel.publish(
      exchange,
      routingKey,
      Buffer.from(JSON.stringify(message)),
      { persistent: true }
    );
    logger.info(`Message published to ${routingKey} queue`, {
      traceId: message.traceId,
      messageId: message.messageId
    });
  } catch (error: any) {
    logger.error('Failed to publish message:', error.message);
    throw error;
  }
}

async function sendLogs(logData: LogData): Promise<void> {
  try {
    await axios.post(`${process.env.LOGGING_SERVICE_URL || 'http://localhost:3003'}/api/logs`, logData);
  } catch (error: any) {
    logger.error('Failed to send logs:', error.message);
  }
}

async function routeMessage(message: any): Promise<ApiResponse> {
  const messageId: string = uuidv4();
  const traceId: string = generateTraceId();
  const startTime: number = Date.now();

  try {
    // Validate Payload
    const { error, value } = validateMessage(message);
    if (error) {
      const logData: LogData = {
        traceId,
        messageId,
        status: 'VALIDATION_FAILED',
        error: error.details[0].message,
        timestamp: new Date(),
        channel: message.channel || 'unknown'
      };
      await sendLogs(logData);
      return { success: false, error: error.details[0].message, traceId };
    }

    // Check for Duplicates
    const messageHash: string = createMessageHash(value);
    if (isDuplicate(messageHash)) {
      const logData: LogData = {
        traceId,
        messageId,
        status: 'DUPLICATE_REJECTED',
        timestamp: new Date(),
        channel: value.channel
      };
      await sendLogs(logData);
      return { success: false, error: 'Duplicate message rejected', traceId };
    }

    // Mark as Processed
    processedMessages.add(messageHash);

    // Prepare Routing Message
    const routingMessage: RouteMessage = {
      messageId,
      traceId,
      ...value,
      timestamp: new Date(),
      status: 'ROUTED'
    };

    // Route Based on Channel
    const routingKey: string = value.channel.toLowerCase();

    await publishToQueue('messages', routingKey, routingMessage);
    await publishToQueue('messages', 'log', {
      traceId,
      messageId,
      status: 'ROUTED_TO_DELIVERY',
      channel: value.channel,
      timestamp: new Date(),
      processingTime: Date.now() - startTime
    });

    logger.info('Message routed successfully', {
      traceId,
      messageId,
      channel: value.channel
    });

    return {
      success: true,
      messageId,
      traceId,
      channel: value.channel,
      message: 'Message queued for delivery'
    };
  } catch (error: any) {
    logger.error('Routing failed:', error.message);

    const logData: LogData = {
      traceId,
      messageId,
      status: 'ROUTING_FAILED',
      error: error.message,
      timestamp: new Date()
    };
    await sendLogs(logData);

    return { success: false, error: error.message, traceId };
  }
}

// GraphQL Schema and Resolvers
const typeDefs = gql`
  type Message {
    messageId: String
    traceId: String
    status: String
    message: String
  }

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
`;

interface MutationArgs {
  recipient: string;
  channel: string;
  subject: string;
  body: string;
  priority?: string;
}

const resolvers = {
  Query: {
    health: (): string => 'Task Router Service is running'
  },
  Mutation: {
    sendMessage: async (_: any, args: MutationArgs): Promise<ApiResponse> => {
      return await routeMessage(args);
    }
  }
};

// REST API Endpoints
app.post('/api/messages', async (req: Request, res: Response): Promise<void> => {
  const result = await routeMessage(req.body);
  if (result.success) {
    res.status(202).json(result);
  } else {
    res.status(400).json(result);
  }
});

app.get('/health', (req: Request, res: Response): void => {
  res.json({ status: 'healthy', service: 'task-router' });
});

// Server Initialization
async function startServer(): Promise<void> {
  await initRabbitMQ();

  const server = new ApolloServer({
    typeDefs,
    resolvers,
    context: () => ({ logger })
  });

  await server.start();
  server.applyMiddleware({ app });

  const PORT = process.env.PORT || 3001;
  app.listen(PORT, () => {
    logger.info(`Task Router Service running on port ${PORT}`);
    logger.info(`GraphQL endpoint: http://localhost:${PORT}/graphql`);
  });
}

startServer().catch((error: any) => {
  logger.error('Failed to start server:', error);
  process.exit(1);
});
