import { Injectable, Inject, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DRIZZLE, DrizzleDB } from '../../db/db.token';
import * as schema from '../../db/schema/schema';
import { inArray } from 'drizzle-orm';
import * as nodemailer from 'nodemailer';
import i18next from 'i18next';

@Injectable()
export class EmailChannel implements OnModuleInit {
  private readonly logger = new Logger(EmailChannel.name);
  private transporter: nodemailer.Transporter;
  private readonly fromAddress: string;
  private readonly host: string;
  private readonly port: number;
  private readonly hasAuth: boolean;

  constructor(
    private readonly configService: ConfigService,
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
  ) {
    const host = this.configService.get<string>('SMTP_HOST') || '127.0.0.1';
    const port = this.configService.get<number>('SMTP_PORT') || 1025;
    const secure =
      this.configService.get<boolean>('SMTP_SECURE') ?? port === 465;
    const production =
      this.configService.get<string>('NODE_ENV') === 'production';

    const smtpUser = this.configService.get<string>('SMTP_USER') || '';
    const smtpPass = this.configService.get<string>('SMTP_PASS') || '';
    // Some mail providers only offer TLS 1.2; the default stays 1.3.
    const minVersion =
      this.configService.get<string>('SMTP_TLS_MIN_VERSION') === 'TLSv1.2'
        ? ('TLSv1.2' as const)
        : ('TLSv1.3' as const);
    this.host = host;
    this.port = port;
    this.hasAuth = Boolean(smtpUser);
    this.fromAddress =
      this.configService.get<string>('SMTP_FROM') || 'noreply@example.com';

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      requireTLS: production && !secure,
      ...(production || secure ? { tls: { minVersion } } : {}),
      ...(smtpUser ? { auth: { user: smtpUser, pass: smtpPass } } : {}),
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });
  }

  /** Logs once at start-up whether real email can work (no network call). */
  onModuleInit() {
    const local = ['localhost', '127.0.0.1'].includes(this.host);
    if (local && this.configService.get<string>('NODE_ENV') === 'production') {
      this.logger.warn(
        `Email is not configured for production (SMTP_HOST is ${this.host}); activation and password-reset emails will not be delivered.`,
      );
    } else {
      this.logger.log(
        `Email goes through ${this.host}:${this.port}${this.hasAuth ? ' (authenticated)' : ''} as ${this.fromAddress}.`,
      );
    }
  }

  /** Checks the connection and login to the mail server, without sending. */
  async verifyConnection(): Promise<{
    ok: boolean;
    host: string;
    port: number;
    from: string;
    error?: string;
  }> {
    const info = { host: this.host, port: this.port, from: this.fromAddress };
    try {
      await this.transporter.verify();
      return { ok: true, ...info };
    } catch (error: any) {
      // The message never contains the password.
      return { ok: false, ...info, error: error?.message ?? String(error) };
    }
  }

  async send(userIds: string[], type: string, params: Record<string, any>) {
    if (!userIds || userIds.length === 0) return;

    try {
      const targetUsers = await this.db
        .select({
          email: schema.users.email,
          preferredLanguage: schema.users.preferredLanguage,
        })
        .from(schema.users)
        .where(inArray(schema.users.id, userIds));

      for (const user of targetUsers) {
        const lang = user.preferredLanguage || 'en';
        const subject = i18next.t(`${type}_title`, { ...params, lng: lang });
        const text = i18next.t(`${type}_body`, { ...params, lng: lang });

        await this.transporter.sendMail({
          from: `"Cost Buildup System" <${this.fromAddress}>`,
          to: user.email,
          subject,
          text,
        });

        this.logger.log(`Sent email to ${user.email} in ${lang}`);
      }
    } catch (error) {
      this.logger.error(
        `Failed to send email notifications for type ${type}`,
        error,
      );
    }
  }

  /** Sends one message to an address (not tied to a user), e.g. an activation link. */
  async sendTo(to: string, subject: string, text: string): Promise<boolean> {
    try {
      await this.transporter.sendMail({
        from: `"Cost Buildup System" <${this.fromAddress}>`,
        to,
        subject,
        text,
      });
      return true;
    } catch (error) {
      this.logger.error(`Failed to send email to ${to}`, error);
      return false;
    }
  }
}
