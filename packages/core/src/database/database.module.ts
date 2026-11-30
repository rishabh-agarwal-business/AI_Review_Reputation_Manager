import { DynamicModule, Global, Inject, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { databaseUrl } from '../config/core-env';

export const DB = Symbol('DB');
export const PG_POOL = Symbol('PG_POOL');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Database = NodePgDatabase<Record<string, any>>;

/** Inject the Drizzle database: `constructor(@InjectDb() private readonly db: Database)`. */
export const InjectDb = () => Inject(DB);

export interface DatabaseModuleOptions {
  /** Full schema (core tables + product tables) so relational queries work across both. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  schema: Record<string, any>;
}

@Global()
@Module({})
export class DatabaseModule implements OnApplicationShutdown {
  private static readonly logger = new Logger('Database');

  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  static forRoot(options: DatabaseModuleOptions): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [
        {
          provide: PG_POOL,
          inject: [ConfigService],
          useFactory: (config: ConfigService) => {
            const pool = new Pool({
              connectionString: databaseUrl({
                DATABASE_URL: config.get('DATABASE_URL'),
                DB_HOST: config.get('DB_HOST'),
                DB_PORT: config.get('DB_PORT'),
                DB_USER: config.get('DB_USER'),
                DB_PASSWORD: config.get('DB_PASSWORD'),
                DB_NAME: config.get('DB_NAME'),
              }),
              max: config.get<number>('DATABASE_POOL_MAX') ?? 10,
              ssl: config.get<boolean>('DATABASE_SSL') ? { rejectUnauthorized: false } : undefined,
            });
            pool.on('error', (err) => DatabaseModule.logger.error(`Idle client error: ${err.message}`));
            return pool;
          },
        },
        {
          provide: DB,
          inject: [PG_POOL],
          useFactory: (pool: Pool) => drizzle(pool, { schema: options.schema, casing: 'snake_case' }),
        },
      ],
      exports: [DB, PG_POOL],
    };
  }

  async onApplicationShutdown() {
    await this.pool.end();
  }
}
