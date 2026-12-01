import winston from 'winston'
import 'winston-daily-rotate-file'
import { join } from 'node:path'
import { LOGS_DIR, ensureDirs } from './paths'

ensureDirs()

const customLevels = { error: 0, warn: 1, info: 2, debug: 3, trace: 4 }

export const logger = winston.createLogger({
  levels: customLevels,
  level: process.env.SOSSEGO_LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
    winston.format.errors({ stack: true }),
    winston.format.printf(({ level, message, timestamp, stack }) =>
      `${timestamp} [${level.toUpperCase()}] ${stack || message}`
    )
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.DailyRotateFile({
      dirname: LOGS_DIR,
      filename: 'sossego-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxFiles: '14d',
      zippedArchive: true
    })
  ]
}) as winston.Logger & { trace: winston.LeveledLogMethod }

export function setLogLevel(level: string): void {
  logger.level = level
  logger.info(`nível de log: ${level}`)
}

export const LOG_FILE_DIR = join(LOGS_DIR)
