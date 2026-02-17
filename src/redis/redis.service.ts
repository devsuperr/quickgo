import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis;
  private readonly logger = new Logger(RedisService.name);

  // Pre-loaded Lua scripts (SHA cache)
  private luaScripts: Map<string, string> = new Map();

  constructor(private readonly config: ConfigService) {
    this.client = new Redis({
      host: config.get<string>('redis.host'),
      port: config.get<number>('redis.port'),
      maxRetriesPerRequest: 3,
    });

    this.client.on('connect', () => this.logger.log('Redis connected'));
    this.client.on('error', (err) => this.logger.error('Redis error', err));
  }

  getClient(): Redis {
    return this.client;
  }

  /**
   * Load and cache a Lua script from the lua/ directory.
   * Returns the SHA for use with EVALSHA.
   */
  async loadScript(scriptName: string): Promise<string> {
    if (this.luaScripts.has(scriptName)) {
      return this.luaScripts.get(scriptName)!;
    }

    const scriptPath = path.join(__dirname, '..', 'modules', 'capacity', 'lua', `${scriptName}.lua`);
    const script = fs.readFileSync(scriptPath, 'utf-8');
    const sha = await this.client.script('LOAD', script) as string;
    this.luaScripts.set(scriptName, sha);
    return sha;
  }

  /**
   * Execute a cached Lua script by name.
   */
  async evalScript(
    scriptName: string,
    keys: string[],
    args: (string | number)[],
  ): Promise<unknown> {
    const sha = await this.loadScript(scriptName);
    return this.client.evalsha(sha, keys.length, ...keys, ...args);
  }

  async onModuleDestroy() {
    await this.client.quit();
  }
}
