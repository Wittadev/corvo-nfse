import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context';
import type { Request, Response } from 'express';
import { ApiKeyService } from '../auth/application/api-key.service';
import { AuthContextService } from '../auth/application/auth-context.service';
import { McpAuthService } from './mcp-auth.service';
import { McpUrlService } from './mcp-urls.service';

type McpTokenPayload = {
  sub: string;
  tenant_id: string;
  scopes: string[];
  environment?: 'test' | 'live';
  session_id?: string;
  connection_id?: string;
};

const API_KEY_PREFIX = /^(cf|corvo)_(live|test)_/;

@Injectable()
export class McpAuthGuard implements CanActivate {
  // Typed as concrete classes so Nest's DI metadata resolves tokens cleanly.
  constructor(
    private readonly authService: McpAuthService,
    private readonly urls: McpUrlService,
    @Optional() private readonly apiKeyService?: ApiKeyService,
    @Optional() private readonly authContextService?: AuthContextService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<
      Request & {
        authContext?: AuthContext;
        deferredRateLimitReady?: boolean;
      }
    >();

    const rawApiKeyHeader = req.headers['x-api-key'];
    const xApiKey = Array.isArray(rawApiKeyHeader)
      ? rawApiKeyHeader[0]?.trim()
      : rawApiKeyHeader?.trim();
    const authHeader = req.headers['authorization'] ?? '';
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();

    const apiKeyCandidate =
      xApiKey || (API_KEY_PREFIX.test(bearer) ? bearer : '');

    if (apiKeyCandidate && this.apiKeyService && this.authContextService) {
      const apiKey = await this.apiKeyService.validate(apiKeyCandidate);
      const authContext = this.authContextService.buildForApiKey(
        apiKey.tenantId,
        apiKey.scopes?.length ? apiKey.scopes : apiKey.scope,
        apiKey.environment,
      );
      authContext.executionEnvironment = apiKey.environment;
      req.authContext = authContext;
      req.deferredRateLimitReady = true;
      this.apiKeyService
        .touchLastUsed(apiKey.id, apiKey.tenantId)
        .catch(() => {});
      return true;
    }

    let payload: McpTokenPayload;
    try {
      if (!bearer)
        throw new UnauthorizedException({
          code: 'MCP_AUTH_INVALID',
          message: 'Missing authorization header',
        });
      payload = await this.authService.validateAccessToken(bearer);
    } catch (error) {
      // RFC 9728: tell MCP clients where to discover the authorization server.
      ctx
        .switchToHttp()
        .getResponse<Response>()
        .setHeader(
          'WWW-Authenticate',
          `Bearer resource_metadata="${this.urls.resourceMetadataUrl(req)}"`,
        );
      throw error;
    }
    req.authContext = buildMcpAuthContext(payload); // maps JWT payload → minimal AuthContext
    req.deferredRateLimitReady = true;
    return true;
  }
}

export function buildMcpAuthContext(payload: McpTokenPayload): AuthContext {
  return {
    authUserId: payload.sub,
    userId: payload.sub,
    productKey: 'corvo',
    tenantId: payload.tenant_id,
    activeTenantId: payload.tenant_id,
    role: 'admin',
    contextType: 'tenant',
    platformRole: null,
    platformPermissions: [],
    permissions: payload.scopes,
    scope: payload.scopes.join(' '),
    membershipId: undefined,
    isPlatformAdmin: false,
    sessionId: payload.session_id,
    mcpConnectionId: payload.connection_id,
    executionEnvironment: payload.environment ?? 'test',
    clientId: 'corvo-mcp',
  };
}
