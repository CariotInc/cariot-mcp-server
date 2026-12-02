import { API_BASE } from '../api/api-utils.js';
import { getEnvironment } from './env.js';
import {
  DEFAULT_TIMEOUT_MS,
  FetchClient,
  FetchClientError,
  FetchRequestConfig,
  FetchResponse,
} from './http-client.js';
import { logger } from './logger.js';
import { ApiAuthResponse, ApiCredentials } from './types.js';

type AuthConfig =
  | { type: 'id_token'; idToken: string; loginUrl: string }
  | { type: 'api_key'; credentials: ApiCredentials; loginUrl: string };

/**
 * Authenticated HTTP client that wraps FetchClient with token management
 */
export class AuthenticatedFetchClient extends FetchClient {
  private authProvider: CariotApiAuthProvider;

  constructor(authProvider: CariotApiAuthProvider) {
    super({
      timeout: DEFAULT_TIMEOUT_MS,
      headers: {
        'Content-Type': 'application/json',
      },
    });
    this.authProvider = authProvider;
  }

  private async executeWithAuth<T>(
    method: 'GET' | 'POST',
    url: string,
    data?: unknown,
    config: FetchRequestConfig = {},
  ): Promise<FetchResponse<T>> {
    const token = await this.authProvider.getValidToken();
    const headers = {
      ...config.headers,
      'x-auth-token': token,
      'Content-Type': 'application/json',
    };

    logger.info('HTTP request', {
      url,
      method,
    });

    try {
      if (method === 'GET') {
        return await super.get<T>(url, { ...config, headers });
      } else {
        return await super.post<T>(url, data, { ...config, headers });
      }
    } catch (error) {
      if (error instanceof FetchClientError && error.status === 401 && !config._retry) {
        logger.warn('Received 401, attempting re-authentication');
        this.authProvider.clearToken(token);
        const newToken = await this.authProvider.getValidToken();

        const retryHeaders = {
          ...config.headers,
          'x-auth-token': newToken,
          'Content-Type': 'application/json',
        };

        try {
          if (method === 'GET') {
            return await super.get<T>(url, { ...config, headers: retryHeaders, _retry: true });
          } else {
            return await super.post<T>(url, data, {
              ...config,
              headers: retryHeaders,
              _retry: true,
            });
          }
        } catch (retryError) {
          logger.error('API request failed after retry', {
            error: retryError instanceof Error ? retryError.message : String(retryError),
          });
          throw retryError;
        }
      }

      logger.error('API request failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  async get<T>(url: string, config?: FetchRequestConfig): Promise<FetchResponse<T>> {
    return this.executeWithAuth<T>('GET', url, undefined, config ?? {});
  }

  async post<T>(
    url: string,
    data?: unknown,
    config?: FetchRequestConfig,
  ): Promise<FetchResponse<T>> {
    return this.executeWithAuth<T>('POST', url, data, config ?? {});
  }
}

export class CariotApiAuthProvider {
  private token: string | null = null;
  private authConfig: AuthConfig;
  private client: AuthenticatedFetchClient | null = null;
  /** In-flight token request shared by concurrent callers */
  private pendingToken: Promise<string> | null = null;

  constructor(authConfig: AuthConfig) {
    this.authConfig = authConfig;
  }

  async getValidToken(): Promise<string> {
    if (this.token) {
      return this.token;
    }

    // Share one login request among concurrent callers (e.g. parallel daily report fetches)
    if (!this.pendingToken) {
      this.pendingToken = this.fetchToken().finally(() => {
        this.pendingToken = null;
      });
    }
    return this.pendingToken;
  }

  /**
   * Clears the cached token.
   * When staleToken is given, clears only if it is still the cached one,
   * so a token refreshed by another concurrent request is not discarded.
   */
  clearToken(staleToken?: string): void {
    if (staleToken !== undefined && this.token !== staleToken) {
      return;
    }
    this.token = null;
  }

  private async fetchToken(): Promise<string> {
    const controller = new AbortController();
    const timeoutId = globalThis.setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

    try {
      logger.debug('Fetching authentication token', { authType: this.authConfig.type });

      let response: Response;

      if (this.authConfig.type === 'id_token') {
        response = await fetch(this.authConfig.loginUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.authConfig.idToken}`,
          },
          body: JSON.stringify({}),
          signal: controller.signal,
        });
      } else {
        response = await fetch(this.authConfig.loginUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(this.authConfig.credentials),
          signal: controller.signal,
        });
      }

      if (!response.ok) {
        const errorBody = await response.text().catch(() => 'Unable to read response body');
        // Truncate body to avoid leaking sensitive data in logs
        const truncatedBody =
          errorBody.length > 100 ? `${errorBody.substring(0, 100)}...[truncated]` : errorBody;
        logger.error('Authentication failed', {
          status: response.status,
          statusText: response.statusText,
          body: truncatedBody,
        });
        // Throw sanitized error to prevent sensitive data from being logged again in catch block
        throw new Error(`Authentication request failed with status ${response.status}`);
      }

      const data = (await response.json()) as ApiAuthResponse;
      this.token = data.api_token;

      logger.debug('Authentication token fetched successfully');
      return this.token;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error fetching token', {
        error: errorMessage,
        authType: this.authConfig.type,
      });
      throw new Error('Failed to authenticate with external API');
    } finally {
      globalThis.clearTimeout(timeoutId);
    }
  }

  static createCariotAuthProvider(): CariotApiAuthProvider {
    const env = getEnvironment();

    switch (env.authType) {
      case 'api_key':
        logger.info('Using API key authentication');
        return new CariotApiAuthProvider({
          type: 'api_key',
          credentials: {
            api_access_key: env.apiAccessKey,
            api_access_secret: env.apiAccessSecret,
          },
          loginUrl: `${API_BASE}/login`,
        });
      case 'id_token':
        logger.info('Using ID_TOKEN authentication');
        return new CariotApiAuthProvider({
          type: 'id_token',
          idToken: env.idToken,
          loginUrl: `${API_BASE}/login/cariot`,
        });
    }
  }

  getAuthedClient(): FetchClient {
    if (!this.client) {
      this.client = new AuthenticatedFetchClient(this);
    }
    return this.client;
  }
}
