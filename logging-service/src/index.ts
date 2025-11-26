import express, { Express, Request, Response } from 'express';
import amqp, { Connection, Channel, Message as AMQPMessage } from 'amqplib';
import { Client } from '@elastic/elasticsearch';
import winston, { Logger } from 'winston';
import { v4 as uuidv4 } from 'uuid';
import dotenv from 'dotenv';

dotenv.config();

// Types and Interfaces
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

// Application Setup
const app: Express = express();
app.use(express.json());

// Logger Configuration
const logger: Logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logging.log' })
  ]
});

// In-memory Fallback Storage
const logsStore: LogEntry[] = [];

// Elasticsearch Client
let esClient: Client | null = null;

// Initialize Elasticsearch
async function initElasticsearch(): Promise<void> {
  try {
    esClient = new Client({
      node: process.env.ELASTICSEARCH_URL || 'http://localhost:9200'
    });
    const health = await esClient.cluster.health({});
    logger.info('Elasticsearch connected:', JSON.stringify(health));
  } catch (error: any) {
    logger.warn('Elasticsearch not available, using in-memory storage:', error.message);
    esClient = null;
  }
}

// Store Log Function
async function storeLog(logData: LogEntry): Promise<StoredLog> {
  try {
    const storedLog: StoredLog = {
      ...logData,
      logId: logData.logId || uuidv4(),
      timestamp: logData.timestamp || new Date()
    };

    if (esClient) {
      await esClient.index({
        index: `logs-${new Date().toISOString().split('T')[0]}`,
        body: storedLog
      });
      logger.info('Log stored in Elasticsearch', { logId: storedLog.logId });
      return storedLog;
    } else {
      logsStore.push(storedLog);
      if (logsStore.length > 10000) {
        logsStore.shift();
      }
      logger.info('Log stored in memory', { logId: storedLog.logId });
      return storedLog;
    }
  } catch (error: any) {
    logger.error('Failed to store log:', error.message);
    logsStore.push(logData);
    return { ...logData, logId: uuidv4(), timestamp: new Date() };
  }
}

// RabbitMQ Setup
let channel: Channel;

async function initRabbitMQ(): Promise<void> {
  try {
    const connection: Connection = await amqp.connect(
    'amqp://guest:guest@localhost:5672'
    );
    channel = await connection.createChannel();

    await channel.assertQueue('logs_queue', { durable: true });

    logger.info('RabbitMQ connection established');
    consumeLogs();
  } catch (error: any) {
    logger.error('RabbitMQ connection failed:', error.message);
    setTimeout(initRabbitMQ, 5000);
  }
}

// Consume Logs
async function consumeLogs(): Promise<void> {
  channel.consume('logs_queue', async (msg: AMQPMessage | null) => {
    if (msg) {
      try {
        const logData: LogEntry = JSON.parse(msg.content.toString());
        await storeLog(logData);
        channel.ack(msg);
      } catch (error: any) {
        logger.error('Log consumption error:', error.message);
        channel.nack(msg, false, true);
      }
    }
  });
}

// REST API Endpoints

app.post('/api/logs', async (req: Request, res: Response): Promise<void> => {
  try {
    const logData: LogEntry = req.body;
    const stored = await storeLog(logData);
    res.status(201).json({
      success: true,
      message: 'Log stored successfully',
      logId: stored.logId
    });
  } catch (error: any) {
    logger.error('Error storing log:', error.message);
    res.status(500).json({ error: error.message });
  }
});

app.get('/health', async (req: Request, res: Response): Promise<void> => {
  res.json({
    status: 'healthy',
    service: 'logging-service',
    elasticsearch: esClient ? 'connected' : 'using in-memory storage'
  });
});

app.get('/api/logs/trace/:traceId', async (req: Request, res: Response): Promise<void> => {
  try {
    const { traceId } = req.params;

    if (esClient) {
      const result = await esClient.search({
        index: 'logs-*',
        body: {
          query: {
            match: {
              traceId: traceId
            }
          }
        }
      });
      const logs = result.hits.hits.map((hit: any) => hit._source);
      res.json(logs);
    } else {
      const logs = logsStore.filter((log: LogEntry) => log.traceId === traceId);
      res.json(logs);
    }
  } catch (error: any) {
    logger.error('Error fetching logs:', error.message);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/logs', async (req: Request, res: Response): Promise<void> => {
  try {
    const limit = parseInt(req.query.limit as string) || 100;

    if (esClient) {
      const result = await esClient.search({
        index: 'logs-*',
        body: {
          size: limit,
          sort: [{ timestamp: { order: 'desc' } }]
        }
      });
      const logs = result.hits.hits.map((hit: any) => hit._source);
      res.json(logs);
    } else {
      res.json(logsStore.slice(-limit).reverse());
    }
  } catch (error: any) {
    logger.error('Error fetching logs:', error.message);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/logs/message/:messageId', async (req: Request, res: Response): Promise<void> => {
  try {
    const { messageId } = req.params;

    if (esClient) {
      const result = await esClient.search({
        index: 'logs-*',
        body: {
          query: {
            match: {
              messageId: messageId
            }
          }
        }
      });
      const logs = result.hits.hits.map((hit: any) => hit._source);
      res.json(logs);
    } else {
      const logs = logsStore.filter((log: LogEntry) => log.messageId === messageId);
      res.json(logs);
    }
  } catch (error: any) {
    logger.error('Error fetching logs:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Server Initialization
async function startServer(): Promise<void> {
  await initElasticsearch();
  await initRabbitMQ();

  const PORT = process.env.PORT || 3003;
  app.listen(PORT, () => {
    logger.info(`Logging Service running on port ${PORT}`);
  });
}

startServer().catch((error: any) => {
  logger.error('Failed to start server:', error);
  process.exit(1);
});
