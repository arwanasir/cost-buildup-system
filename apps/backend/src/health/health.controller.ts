import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  OnApplicationShutdown,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as net from 'net';
import { Pool, PoolClient } from 'pg';
import { pgSsl } from '../db/ssl';

export interface HealthCheckResponse {
  status: 'ok' | 'degraded' | 'down';
  timestamp: string;
  version: '1.0.0-dev';
  dependencies: {
    db: 'up' | 'down';
    minio: 'up' | 'down';
    smtp: 'up' | 'down';
  };
}
@ApiTags('Health')
@ApiBearerAuth()
@Controller('health')
export class HealthController implements OnApplicationShutdown {
  private readonly dbPool: Pool;

  constructor(private readonly configService: ConfigService) {
    this.dbPool = new Pool({
      connectionString: this.configService.get<string>('database.url'),
      ssl: pgSsl(),
      connectionTimeoutMillis: 3000,
    });
  }

  @Get()
  async checkHealth(): Promise<HealthCheckResponse> {
    const [dbUp, minioUp, smtpUp] = await Promise.all([
      this.checkDatabase(),
      this.checkMinio(),
      this.checkSmtp(),
    ]);

    const allUp = dbUp && minioUp && smtpUp;
    const anyUp = dbUp || minioUp || smtpUp;
    const status = allUp ? 'ok' : anyUp ? 'degraded' : 'down';
    const response: HealthCheckResponse = {
      status,
      timestamp: new Date().toISOString(),
      version: '1.0.0-dev',
      dependencies: {
        db: dbUp ? 'up' : 'down',
        minio: minioUp ? 'up' : 'down',
        smtp: smtpUp ? 'up' : 'down',
      },
    };
    if (status === 'down') {
      throw new ServiceUnavailableException(response);
    }
    return response;
  }

  async onApplicationShutdown() {
    await this.dbPool.end();
  }

  private async checkDatabase(): Promise<boolean> {
    let client: PoolClient | undefined;
    try {
      client = await this.dbPool.connect();
      await client.query('SELECT 1');
      return true;
    } catch {
      return false;
    } finally {
      client?.release();
    }
  }

  private async checkMinio(): Promise<boolean> {
    const host = this.configService.get<string>('minio.endpoint');
    const port = this.configService.get<number>('minio.port');
    const useSSL = this.configService.get<boolean>('minio.useSSL');
    const protocol = useSSL ? 'https' : 'http';
    const baseUrl = host?.startsWith('http')
      ? host
      : `${protocol}://${host}:${port}`;
    try {
      // Any HTTP answer below 500 means the storage endpoint is reachable.
      // (S3-compatible hosts such as Supabase have no /minio/health route.)
      const res = await fetch(baseUrl, { signal: AbortSignal.timeout(3000) });
      return res.status < 500;
    } catch {
      return false;
    }
  }

  private checkSmtp(): Promise<boolean> {
    return new Promise((resolve) => {
      const host = this.configService.get<string>('smtp.host') || 'localhost';
      const port = this.configService.get<number>('smtp.port') || 1025;

      const socket = new net.Socket();
      socket.setTimeout(3000);

      socket.on('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.on('error', () => {
        socket.destroy();
        resolve(false);
      });
      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });

      socket.connect(port, host);
    });
  }
}
