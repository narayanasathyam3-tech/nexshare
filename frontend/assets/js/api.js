(() => {
    const API = {
        getBaseUrl() {
            if (window.NexShare?.config?.getApiBase) {
                return window.NexShare.config.getApiBase();
            }
            const hostname = String(window.location.hostname || '').trim().toLowerCase();
            if (hostname.endsWith('trycloudflare.com')) {
                return 'https://apnic-iowa-guide-antibody.trycloudflare.com/api';
            }
            if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '') {
                return 'http://127.0.0.1:8000/api';
            }
            const apiPort = window.NEXSHARE_API_PORT || '8000';
            return `${window.location.protocol}//${window.location.hostname}:${apiPort}/api`;
        },

        getHeaders() {
            const token = Auth.getToken();
            if (!token) return {};
            return { Authorization: `Bearer ${token}` };
        },

        async request(endpoint, options = {}) {
            const url = `${this.getBaseUrl()}${endpoint}`;
            const timeoutMs = Number(options.timeoutMs || 15000);
            const controller = options.signal ? null : new AbortController();
            const timeout = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
            const headers = {
                ...this.getHeaders(),
                ...options.headers
            };

            if (options.body instanceof FormData) {
                delete headers['Content-Type'];
            }

            try {
                console.log('[NexShare API] Request', {
                    apiBase: this.getBaseUrl(),
                    hostname: window.location.hostname,
                    fetchTarget: url,
                    method: options.method || 'GET',
                    connectivityStatus: navigator.onLine ? 'browser-online' : 'browser-offline'
                });
                const requestOptions = { ...options, headers };
                delete requestOptions.timeoutMs;
                if (controller) requestOptions.signal = controller.signal;
                const response = await fetch(url, requestOptions);
                if (timeout) clearTimeout(timeout);
                console.log('[NexShare API] Response', {
                    fetchTarget: url,
                    status: response.status,
                    ok: response.ok,
                    connectivityStatus: response.ok ? 'api-reachable' : 'api-error'
                });

                if (response.status === 401 && endpoint !== '/login') {
                    Auth.logout();
                    window.location.href = 'login.html';
                    throw new Error('Please login again');
                }

                if (response.status === 403) {
                    const error = new Error('Admin access required');
                    error.status = 403;
                    throw error;
                }

                if (response.status === 503) {
                    const data = await response.clone().json().catch(() => ({}));
                    if (data?.error === 'maintenance_mode') {
                        try {
                            sessionStorage.setItem('nexshare_maintenance_state', JSON.stringify(data.maintenance || {}));
                        } catch (_error) {}
                        if (!window.location.pathname.endsWith('/maintenance.html')) {
                            window.location.href = 'maintenance.html';
                        }
                        const error = new Error('Maintenance mode active');
                        error.status = 503;
                        throw error;
                    }
                }

                window.NexShare?.resilience?.clearNetworkFailure?.();
                return response;
            } catch (error) {
                if (timeout) clearTimeout(timeout);
                const isTimeout = error.name === 'AbortError';
                const isNetworkError = error.name === 'TypeError';
                console.log('[NexShare API] Fetch failed', {
                    url,
                    endpoint,
                    name: error.name,
                    message: error.message,
                    elapsedTimeoutMs: timeoutMs,
                    timeout: isTimeout,
                    networkFailure: isNetworkError
                });

                if (isTimeout) {
                    const nextError = new Error('NexShare API request timed out. Please retry.');
                    nextError.status = 0;
                    nextError.code = 'request_timeout';
                    nextError.cause = error;
                    window.NexShare?.logger?.warn?.('API request timed out without marking API offline', {
                        endpoint,
                        url,
                        timeoutMs
                    });
                    throw nextError;
                }

                if (isNetworkError) {
                    const nextError = new Error('Cannot connect to the NexShare server on this network.');
                    nextError.status = 0;
                    nextError.code = 'network_unreachable';
                    nextError.cause = error;
                    window.NexShare?.resilience?.reportNetworkFailure(nextError, { endpoint, method: options.method || 'GET', apiBase: this.getBaseUrl(), host: window.location.hostname, reason: error.message || error.name });
                    throw nextError;
                }

                if (!error.status || ![401, 403, 422, 503].includes(error.status)) {
                    window.NexShare?.logger?.error(error.message || 'API request failed', { endpoint, method: options.method || 'GET', error });
                }
                throw error;
            }
        },

        get(endpoint) { return this.request(endpoint, { method: 'GET' }); },

        post(endpoint, body, options = {}) {
            options = { ...options, method: 'POST' };
            if (body) {
                options.body = body instanceof FormData ? body : JSON.stringify(body);
                if (!(body instanceof FormData)) {
                    options.headers = { ...options.headers, 'Content-Type': 'application/json' };
                }
            }
            return this.request(endpoint, options);
        },

        put(endpoint, body, options = {}) {
            options = { ...options, method: 'PUT' };
            if (body) {
                options.body = body instanceof FormData ? body : JSON.stringify(body);
                if (!(body instanceof FormData)) {
                    options.headers = { ...options.headers, 'Content-Type': 'application/json' };
                }
            }
            return this.request(endpoint, options);
        },

        delete(endpoint) { return this.request(endpoint, { method: 'DELETE' }); }
    };

    window.API = API;
    window.NexShare = window.NexShare || {};
    window.NexShare.api = API;
})();
