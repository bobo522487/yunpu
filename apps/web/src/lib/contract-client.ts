import { apiRequest } from './api';
import type {
  OpenApiMethodForPath,
  OpenApiOperations,
  OpenApiPath,
} from './openapi.generated';

type Operation<
  P extends OpenApiPath,
  M extends OpenApiMethodForPath<P>,
> = OpenApiOperations[P][M] extends {
  params: infer TParams;
  query: infer TQuery;
  body: infer TBody;
  response: infer TResponse;
}
  ? {
      params: TParams;
      query: TQuery;
      body: TBody;
      response: TResponse;
    }
  : never;

type QueryOption<TQuery> = [TQuery] extends [undefined]
  ? { query?: never }
  : undefined extends TQuery
    ? { query?: Exclude<TQuery, undefined> }
    : Record<never, never> extends TQuery
      ? { query?: TQuery }
      : { query: TQuery };

export type ContractRequestOptions<
  TOp extends { params: unknown; query: unknown; body: unknown },
> = ([TOp['params']] extends [undefined]
  ? { params?: never }
  : { params: TOp['params'] }) &
  QueryOption<TOp['query']> &
  ([TOp['body']] extends [undefined]
    ? { body?: never }
    : { body: TOp['body'] }) & {
    headers?: Record<string, string>;
    timeoutMs?: number;
  };

type HasRequiredPart<
  TOp extends { params: unknown; query: unknown; body: unknown },
> = [TOp['params']] extends [undefined]
  ? [TOp['body']] extends [undefined]
    ? [TOp['query']] extends [undefined]
      ? false
      : undefined extends TOp['query']
        ? false
        : Record<never, never> extends TOp['query']
          ? false
          : true
    : true
  : true;

export type ContractRequestArgs<
  P extends OpenApiPath,
  M extends OpenApiMethodForPath<P>,
> = HasRequiredPart<Operation<P, M>> extends true
  ? [options: ContractRequestOptions<Operation<P, M>>]
  : [options?: ContractRequestOptions<Operation<P, M>>];

export function buildContractPath(
  template: string,
  params?: Record<string, unknown>,
  query?: Record<string, unknown>,
): string {
  const path = template.replace(
    /\{([a-zA-Z0-9_]+)\}/g,
    (_match, key: string) => {
      const value = params?.[key];
      if (value === undefined || value === null || value === '') {
        throw new Error(`缺少路径参数：${key}（${template}）`);
      }
      return encodeURIComponent(String(value));
    },
  );

  if (!query) {
    return path;
  }

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null) {
          search.append(key, String(item));
        }
      }
      continue;
    }
    search.set(key, String(value));
  }

  const qs = search.toString();
  return qs.length > 0 ? `${path}?${qs}` : path;
}

/**
 * 强类型 OpenAPI 契约请求客户端（ADR-0120）。
 * 编译期校验 method / path 模板 / params / query / body / response；
 * 运行期统一委托 `apiRequest` 完成凭据与信封解包。
 */
export async function contractRequest<
  P extends OpenApiPath,
  M extends OpenApiMethodForPath<P>,
>(
  method: M,
  template: P,
  ...args: ContractRequestArgs<P, M>
): Promise<Operation<P, M>['response']> {
  const options = args[0] as
    | {
        params?: Record<string, unknown>;
        query?: Record<string, unknown>;
        body?: unknown;
        headers?: Record<string, string>;
        timeoutMs?: number;
      }
    | undefined;

  const url = buildContractPath(template, options?.params, options?.query);
  return apiRequest<Operation<P, M>['response']>(url, {
    method: method as 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    body: options?.body,
    headers: options?.headers,
    timeoutMs: options?.timeoutMs,
  });
}
