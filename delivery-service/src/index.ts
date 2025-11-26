import express, { Express, Request, Response } from 'express';
import amqp, { Connection, Channel, Message as AMQPMessage } from 'amqplib';
import sqlite3 from 'sqlite3';
import axios from 'axios';
import winston, { Logger } from 'winston';
import dotenv from 'dotenv';

dotenv.config();

// Types and Interfaces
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

interface DeliveryAttempt {
  id: number;
  messageId: string;
  attemptNumber: number;
  status: string;
  timestamp: string;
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
    new winston.transports.File({ filename: 'delivery.log' })
  ]
});

// SQLite Database Setup
const db = new sqlite3.Database('./messages.db', (err: Error | null) => {
  if (err) {
    logger.error('Database connection failed:', err.message);
  } else {
    logger.info('Connected to SQLite database');
    initializeDatabase();
  }
});

function initializeDatabase(): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      messageId TEXT UNIQUE NOT NULL,
      traceId TEXT NOT NULL,
      recipient TEXT NOT NULL,
      channel TEXT NOT NULL,
      subject TEXT,
      body TEXT,
      status TEXT DEFAULT 'PENDING',
      deliveredAt DATETIME,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      failureReason TEXT
    )
  `, (err: Error | null) => {
    if (err) logger.error('Table creation failed:', err.message);
    else logger.info('Messages table initialized');
  });

  db.run(`
    CREATE TABLE IF NOT EXISTS delivery_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      messageId TEXT NOT NULL,
      attemptNumber INTEGER,
      status TEXT,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(messageId) REFERENCES messages(messageId)
    )
  `, (err: Error | null) => {
    if (err) logger.error('Attempts table creation failed:', err.message);
    else logger.info('Delivery attempts table initialized');
  });
}

// RabbitMQ Setup
let channel: Channel;

async function initRabbitMQ(): Promise<void> {
  try {
    const connection: Connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672');
    channel = await connection.createChannel();

    await channel.assertQueue('email_queue', { durable: true });
    await channel.assertQueue('sms_queue', { durable: true });
    await channel.assertQueue('whatsapp_queue', { durable: true });
    await channel.assertQueue('logs_queue', { durable: true });

    logger.info('RabbitMQ connection established');

    consumeEmailMessages();
    consumeSmsMessages();
    consumeWhatsappMessages();
  } catch (error: any) {
    logger.error('RabbitMQ connection failed:', error.message);
    setTimeout(initRabbitMQ, 5000);
  }
}

// Delivery Functions
async function deliverEmail(message: DeliveryMessage): Promise<boolean> {
  try {
    logger.info(`[EMAIL] Sending email to ${message.recipient}`, {
      traceId: message.traceId,
      subject: message.subject
    });

    if (Math.random() < 0.9) {
      await storeMessage(message, 'DELIVERED');
      await sendLog(message.traceId, message.messageId, 'EMAIL_DELIVERED');
      return true;
    } else {
      throw new Error('Simulated email delivery failure');
    }
  } catch (error: any) {
    logger.error(`[EMAIL] Delivery failed: ${error.message}`);
    return false;
  }
}

async function deliverSms(message: DeliveryMessage): Promise<boolean> {
  try {
    logger.info(`[SMS] Sending SMS to ${message.recipient}`, {
      traceId: message.traceId
    });

    if (Math.random() < 0.85) {
      await storeMessage(message, 'DELIVERED');
      await sendLog(message.traceId, message.messageId, 'SMS_DELIVERED');
      return true;
    } else {
      throw new Error('Simulated SMS delivery failure');
    }
  } catch (error: any) {
    logger.error(`[SMS] Delivery failed: ${error.message}`);
    return false;
  }
}

async function deliverWhatsapp(message: DeliveryMessage): Promise<boolean> {
  try {
    logger.info(`[WHATSAPP] Sending WhatsApp message to ${message.recipient}`, {
      traceId: message.traceId
    });

    if (Math.random() < 0.95) {
      await storeMessage(message, 'DELIVERED');
      await sendLog(message.traceId, message.messageId, 'WHATSAPP_DELIVERED');
      return true;
    } else {
      throw new Error('Simulated WhatsApp delivery failure');
    }
  } catch (error: any) {
    logger.error(`[WHATSAPP] Delivery failed: ${error.message}`);
    return false;
  }
}

// Database Operations
function storeMessage(message: DeliveryMessage, status: string, failureReason: string | null = null): Promise<void> {
  return new Promise((resolve, reject) => {
    db.run(
      `INSERT OR REPLACE INTO messages 
       (messageId, traceId, recipient, channel, subject, body, status, deliveredAt, failureReason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        message.messageId,
        message.traceId,
        message.recipient,
        message.channel,
        message.subject,
        message.body,
        status,
        status === 'DELIVERED' ? new Date().toISOString() : null,
        failureReason
      ],
      function(err: Error | null) {
        if (err) {
          logger.error('Failed to store message:', err.message);
          reject(err);
        } else {
          resolve();
        }
      }
    );
  });
}

function logDeliveryAttempt(messageId: string, attemptNumber: number, status: string): Promise<void> {
  return new Promise((resolve, reject) => {
    db.run(
      `INSERT INTO delivery_attempts (messageId, attemptNumber, status)
       VALUES (?, ?, ?)`,
      [messageId, attemptNumber, status],
      (err: Error | null) => {
        if (err) reject(err);
        else resolve();
      }
    );
  });
}

async function sendLog(traceId: string, messageId: string, status: string): Promise<void> {
  try {
    await axios.post(`${process.env.LOGGING_SERVICE_URL || 'http://localhost:3003'}/api/logs`, {
      traceId,
      messageId,
      status,
      timestamp: new Date(),
      service: 'delivery-service'
    });
  } catch (error: any) {
    logger.error('Failed to send logs:', error.message);
  }
}

// Message Consumers
async function consumeEmailMessages(): Promise<void> {
  channel.consume('email_queue', async (msg: AMQPMessage | null) => {
    if (msg) {
      const message: DeliveryMessage = JSON.parse(msg.content.toString());
      logger.info('Processing email message', { messageId: message.messageId });

      try {
        const success = await deliverEmail(message);
        if (success) {
          channel.ack(msg);
        } else {
          channel.nack(msg, false, true);
        }
      } catch (error: any) {
        logger.error('Email consumption error:', error.message);
        channel.nack(msg, false, true);
      }
    }
  });
}

async function consumeSmsMessages(): Promise<void> {
  channel.consume('sms_queue', async (msg: AMQPMessage | null) => {
    if (msg) {
      const message: DeliveryMessage = JSON.parse(msg.content.toString());
      logger.info('Processing SMS message', { messageId: message.messageId });

      try {
        const success = await deliverSms(message);
        if (success) {
          channel.ack(msg);
        } else {
          channel.nack(msg, false, true);
        }
      } catch (error: any) {
        logger.error('SMS consumption error:', error.message);
        channel.nack(msg, false, true);
      }
    }
  });
}

async function consumeWhatsappMessages(): Promise<void> {
  channel.consume('whatsapp_queue', async (msg: AMQPMessage | null) => {
    if (msg) {
      const message: DeliveryMessage = JSON.parse(msg.content.toString());
      logger.info('Processing WhatsApp message', { messageId: message.messageId });

      try {
        const success = await deliverWhatsapp(message);
        if (success) {
          channel.ack(msg);
        } else {
          channel.nack(msg, false, true);
        }
      } catch (error: any) {
        logger.error('WhatsApp consumption error:', error.message);
        channel.nack(msg, false, true);
      }
    }
  });
}

// REST API Endpoints
app.get('/health', (req: Request, res: Response): void => {
  res.json({ status: 'healthy', service: 'delivery-service' });
});

app.get('/api/messages', (req: Request, res: Response): void => {
  db.all('SELECT * FROM messages ORDER BY createdAt DESC LIMIT 100', (err: Error | null, rows: DBMessage[]) => {
    if (err) {
      res.status(500).json({ error: err.message });
    } else {
      res.json(rows);
    }
  });
});

app.get('/api/messages/:messageId', (req: Request, res: Response): void => {
  db.get(
    'SELECT * FROM messages WHERE messageId = ?',
    [req.params.messageId],
    (err: Error | null, row: DBMessage) => {
      if (err) {
        res.status(500).json({ error: err.message });
      } else {
        res.json(row);
      }
    }
  );
});

app.get('/api/messages/:messageId/attempts', (req: Request, res: Response): void => {
  db.all(
    'SELECT * FROM delivery_attempts WHERE messageId = ? ORDER BY timestamp DESC',
    [req.params.messageId],
    (err: Error | null, rows: DeliveryAttempt[]) => {
      if (err) {
        res.status(500).json({ error: err.message });
      } else {
        res.json(rows);
      }
    }
  );
});

// Server Initialization
async function startServer(): Promise<void> {
  await initRabbitMQ();

  const PORT = process.env.PORT || 3002;
  app.listen(PORT, () => {
    logger.info(`Delivery Service running on port ${PORT}`);
  });
}

startServer().catch((error: any) => {
  logger.error('Failed to start server:', error);
  process.exit(1);
});
