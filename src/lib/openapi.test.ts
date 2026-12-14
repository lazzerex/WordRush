import { describe, expect, it } from 'vitest';
import { getApiDocs } from './openapi';

interface OpenApiDocument {
  openapi?: string;
  info?: { title?: string; version?: string };
  paths?: Record<
    string,
    Record<string, { operationId?: string; responses?: Record<string, unknown> }>
  >;
  components?: { securitySchemes?: Record<string, unknown> };
}

describe('getApiDocs OpenAPI contract', () => {
  it('outputs valid OpenAPI 3.0.0 schema with expected security schemes and unique operationIds', () => {
    const spec = getApiDocs() as OpenApiDocument;

    expect(spec.openapi).toBe('3.0.0');
    expect(spec.info?.title).toBe('WordRush API');
    expect(spec.components?.securitySchemes).toHaveProperty('supabaseSession');
    expect(spec.components?.securitySchemes).toHaveProperty('cronSecret');

    const paths = spec.paths ?? {};
    const pathKeys = Object.keys(paths);
    expect(pathKeys.length).toBeGreaterThanOrEqual(15);
    expect(paths).toHaveProperty('/api/typing-session');
    expect(paths).toHaveProperty('/api/multiplayer/matches/{matchId}/progress');

    const seenOperationIds = new Set<string>();
    const validMethods = new Set(['get', 'post', 'put', 'patch', 'delete', 'options', 'head']);

    for (const [routePath, methods] of Object.entries(paths)) {
      expect(routePath.startsWith('/api/')).toBe(true);
      for (const [method, operation] of Object.entries(methods)) {
        expect(validMethods.has(method.toLowerCase())).toBe(true);
        expect(operation.responses && Object.keys(operation.responses).length).toBeGreaterThan(0);
        if (operation.operationId) {
          expect(seenOperationIds.has(operation.operationId)).toBe(false);
          seenOperationIds.add(operation.operationId);
        }
      }
    }
  });
});
