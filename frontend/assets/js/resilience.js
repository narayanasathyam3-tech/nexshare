(() => {
    const NexShare = window.NexShare = window.NexShare || {};
    const MAX_LOGS = 120;
    const NETWORK_BANNER_ID = 'nexshareNetworkBanner';
    const STYLE_ID = 'nexshareResilienceStyles';
    let reconnectTimer = null;
    let bannerHideTimer = null;
    let lastNetworkFailure = null;

    const Logger = {
        entries: [],

        write(level, message, context = {}) {
            const entry = {
                level,
                message: String(message || 'Unknown frontend event'),
                context,
                time: new Date().toISOString()
            };

            this.entries.push(entry);
            if (this.entries.length > MAX_LOGS) {
                this.entries.shift();
            }

            const method = level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log';
            console[method](`[NexShare:${level}] ${entry.message}`, context);
            return entry;
        },

        info(message, context) { return this.write('info', message, context); },
        warn(message, context) { return this.write('warn', message, context); },
        error(message, context) { return this.write('error', message, context); }
    };

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;

        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            .toast-info {
                background: linear-gradient(135deg, #0ea5e9, #2563eb);
            }

            .network-banner {
                position: fixed;
                left: 50%;
                top: 18px;
                z-index: 12000;
                display: flex;
                align-items: center;
                gap: 10px;
                max-width: min(520px, calc(100vw - 28px));
                padding: 11px 16px;
                color: #e5f9ff;
                background: rgba(8, 15, 30, 0.84);
                border: 1px solid rgba(34, 211, 238, 0.28);
                border-radius: 999px;
                box-shadow: 0 18px 60px rgba(0, 0, 0, 0.34), 0 0 24px rgba(34, 211, 238, 0.12);
                backdrop-filter: blur(18px);
                transform: translate(-50%, -18px);
                opacity: 0;
                pointer-events: none;
                transition: transform 220ms ease, opacity 220ms ease, border-color 220ms ease;
            }

            .network-banner.show {
                transform: translate(-50%, 0);
                opacity: 1;
                pointer-events: auto;
            }

            .network-banner.error {
                border-color: rgba(248, 113, 113, 0.35);
                box-shadow: 0 18px 60px rgba(0, 0, 0, 0.34), 0 0 24px rgba(248, 113, 113, 0.12);
            }

            .network-banner.success {
                border-color: rgba(45, 212, 191, 0.38);
            }

            .network-dot {
                width: 9px;
                height: 9px;
                flex: 0 0 auto;
                border-radius: 999px;
                background: #22d3ee;
                box-shadow: 0 0 14px rgba(34, 211, 238, 0.75);
            }

            .network-banner.error .network-dot {
                background: #fb7185;
                box-shadow: 0 0 14px rgba(251, 113, 133, 0.7);
            }

            .network-banner.success .network-dot {
                background: #2dd4bf;
                box-shadow: 0 0 14px rgba(45, 212, 191, 0.7);
            }

            .network-message {
                font-size: 13px;
                line-height: 1.35;
                white-space: normal;
            }

            .network-retry {
                min-height: 30px;
                padding: 0 10px;
                border: 1px solid rgba(226, 232, 240, 0.22);
                border-radius: 999px;
                color: #e5f9ff;
                background: rgba(255, 255, 255, 0.08);
                cursor: pointer;
                font-size: 12px;
                font-weight: 800;
            }

            .network-retry:hover {
                background: rgba(34, 211, 238, 0.14);
            }

            @media (max-width: 560px) {
                .network-banner {
                    top: 12px;
                    width: calc(100vw - 24px);
                    justify-content: space-between;
                    border-radius: 18px;
                    text-align: left;
                }

                .network-retry {
                    flex: 0 0 auto;
                }
            }
        `;
        document.head.appendChild(style);
    }

    function ensureBanner() {
        injectStyles();
        let banner = document.getElementById(NETWORK_BANNER_ID);
        if (banner) return banner;

        banner = document.createElement('div');
        banner.id = NETWORK_BANNER_ID;
        banner.className = 'network-banner';
        banner.setAttribute('role', 'status');
        banner.setAttribute('aria-live', 'polite');
        banner.innerHTML = '<span class="network-dot" aria-hidden="true"></span><span class="network-message"></span><button class="network-retry" type="button">Retry</button>';
        banner.querySelector('.network-retry').addEventListener('click', async () => {
            showNetworkBanner('Retrying NexShare API...', 'error');
            const connected = await checkConnection();
            if (connected) {
                stopReconnectMonitor();
                showNetworkBanner('Back online. NexShare reconnected.', 'success', { autoHide: 2600 });
                window.dispatchEvent(new CustomEvent('nexshare:reconnected'));
            } else {
                startReconnectMonitor();
            }
        });
        document.body.appendChild(banner);
        return banner;
    }

    function showNetworkBanner(message, type = 'info', options = {}) {
        if (!document.body) return;

        clearTimeout(bannerHideTimer);
        const banner = ensureBanner();
        banner.classList.remove('error', 'success');
        if (type === 'error' || type === 'success') {
            banner.classList.add(type);
        }
        banner.querySelector('.network-message').textContent = message;
        requestAnimationFrame(() => banner.classList.add('show'));

        if (options.autoHide) {
            bannerHideTimer = setTimeout(() => {
                banner.classList.remove('show');
            }, options.autoHide);
        }
    }

    function hideNetworkBanner() {
        const banner = document.getElementById(NETWORK_BANNER_ID);
        if (banner) banner.classList.remove('show');
    }

    function isOffline() {
        return typeof navigator !== 'undefined' && navigator.onLine === false;
    }

    function getApiBase() {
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
        return `${window.location.protocol}//${window.location.hostname}:8000/api`;
    }

    function getHealthUrl() {
        const apiBase = getApiBase();
        return apiBase ? `${apiBase}/health` : '';
    }

    function wait(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function classifyFetchError(error) {
        if (!error) return 'unknown';
        if (error.name === 'AbortError') return 'timeout';
        const message = String(error.message || '').toLowerCase();
        if (window.location.protocol === 'https:' && getApiBase().startsWith('http:')) return 'mixed_content_blocked';
        if (message.includes('failed to fetch')) {
            return navigator.onLine ? 'cors_or_lan_unreachable' : 'offline';
        }
        if (message.includes('networkerror')) return 'network_error';
        if (message.includes('load failed')) return 'load_failed';
        return error.name || 'fetch_error';
    }

    async function fetchHealthOnce(options = {}) {
        const healthUrl = getHealthUrl();
        const timeoutMs = Number(options.timeoutMs || 9000);
        const started = performance.now();
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);

        console.log('[NexShare diagnostics] Health attempt start', {
            fetchTarget: healthUrl,
            healthUrl,
            timeoutMs,
            apiBase: getApiBase(),
            hostname: window.location.hostname,
            online: navigator.onLine,
            connectivityStatus: navigator.onLine ? 'browser-online' : 'browser-offline'
        });

        try {
            const response = await fetch(`${healthUrl}?_=${Date.now()}`, {
                method: 'GET',
                cache: 'no-store',
                signal: controller.signal,
                headers: { Accept: 'application/json' }
            });
            const latencyMs = Math.round(performance.now() - started);
            const body = await response.clone().json().catch(() => ({}));
            console.log('[NexShare diagnostics] Health attempt result', {
                fetchTarget: healthUrl,
                status: response.status,
                ok: response.ok,
                latencyMs,
                connectivityStatus: response.ok ? 'api-reachable' : 'api-error'
            });
            return {
                ok: response.ok,
                status: response.status,
                latencyMs,
                reason: response.ok ? 'ok' : `http_${response.status}`,
                body
            };
        } catch (error) {
            const latencyMs = Math.round(performance.now() - started);
            const reason = classifyFetchError(error);
            console.log('[NexShare diagnostics] Health attempt failed', {
                fetchTarget: healthUrl,
                hostname: window.location.hostname,
                reason,
                name: error.name,
                message: error.message,
                likelyCause: reason === 'cors_or_lan_unreachable'
                    ? 'CORS rejection, firewall block, router isolation, wrong LAN host, or backend not bound to LAN'
                    : reason,
                latencyMs,
                connectivityStatus: 'api-unreachable'
            });
            return {
                ok: false,
                status: 0,
                latencyMs,
                reason,
                errorName: error.name,
                errorMessage: error.message
            };
        } finally {
            clearTimeout(timeout);
        }
    }

    async function runConnectivityDiagnostics(options = {}) {
        const attempts = Number(options.attempts || 3);
        const baseDelay = Number(options.baseDelay || 350);
        const diagnostics = {
            apiBase: getApiBase(),
            healthUrl: getHealthUrl(),
            pageProtocol: window.location.protocol,
            pageHostname: window.location.hostname,
            hostname: window.location.hostname,
            online: navigator.onLine,
            userAgent: navigator.userAgent,
            effectiveType: navigator.connection?.effectiveType || 'unknown',
            downlink: navigator.connection?.downlink || null,
            dnsInfo: 'Browser APIs do not expose resolved IP; compare hostname with your LAN backend IP.',
            attempts: [],
            ok: false,
            reason: 'not_run'
        };

        console.log('[NexShare diagnostics] Starting connectivity diagnostics', diagnostics);

        for (let index = 0; index < attempts; index += 1) {
            const attempt = await fetchHealthOnce({ timeoutMs: options.timeoutMs || 9000 });
            diagnostics.attempts.push({ ...attempt, attempt: index + 1 });
            diagnostics.ok = attempt.ok;
            diagnostics.reason = attempt.reason;
            if (attempt.ok) break;
            if (index < attempts - 1) {
                const delay = baseDelay * Math.pow(2, index);
                console.log('[NexShare diagnostics] Backoff before retry', { delay, nextAttempt: index + 2 });
                await wait(delay);
            }
        }

        console.log('[NexShare diagnostics] Finished connectivity diagnostics', diagnostics);
        return diagnostics;
    }

    function toUserMessage(error, fallback = 'Something went wrong. Please try again.') {
        const raw = String(error?.message || error || '').trim();
        const normalized = raw.toLowerCase();

        if (isOffline()) {
            return 'You are offline. NexShare will reconnect automatically.';
        }
        if (normalized.includes('failed to fetch') || normalized.includes('cannot connect') || normalized.includes('networkerror') || normalized.includes('timed out')) {
            const host = window.location.hostname || 'this device';
            const port = window.NexShare?.config?.API_PORT || window.NEXSHARE_API_PORT || '8000';
            return `NexShare cannot reach the API at ${host}:${port}. Keep this device on the same WiFi and confirm the backend is running.`;
        }
        if (normalized.includes('please login') || normalized.includes('unauthorized')) {
            return 'Your session expired. Please log in again.';
        }
        if (normalized.includes('admin access')) {
            return 'You do not have permission to perform this action.';
        }
        if (raw && raw.length <= 180) {
            return raw;
        }
        return fallback;
    }

    async function safeAsync(action, options = {}) {
        try {
            return await action();
        } catch (error) {
            const message = toUserMessage(error, options.fallbackMessage);
            Logger.error(message, {
                error,
                context: options.context || 'safeAsync'
            });

            if (options.notify !== false && window.Notify) {
                Notify.error(message);
            }

            if (typeof options.onError === 'function') {
                options.onError(error, message);
            }

            return options.fallbackValue ?? null;
        }
    }

    function reportNetworkFailure(error, context = {}) {
        const message = toUserMessage(error, 'Connection issue detected. NexShare will retry when the network returns.');
        lastNetworkFailure = { error, context, time: Date.now() };
        console.log('[NexShare reconnect] Network failure', {
            apiBase: getApiBase(),
            healthUrl: getHealthUrl(),
            message: error?.message || String(error),
            context
        });
        Logger.warn(message, context);
        showNetworkBanner(message, 'error');
        startReconnectMonitor();
    }

    function clearNetworkFailure() {
        lastNetworkFailure = null;
        stopReconnectMonitor();
        hideNetworkBanner();
        console.log('[NexShare reconnect] Cleared network failure state');
    }

    async function checkConnection() {
        const result = await runConnectivityDiagnostics({ attempts: 2, timeoutMs: 8000, baseDelay: 300 });
        return result.ok;
    }

    function startReconnectMonitor() {
        if (reconnectTimer) return;

        console.log('[NexShare reconnect] Starting monitor', { healthUrl: getHealthUrl(), lastNetworkFailure });
        showNetworkBanner(isOffline() ? 'You are offline. Waiting for your connection to return.' : 'Connection issue detected. Retrying the NexShare API...', 'error');
        reconnectTimer = setInterval(async () => {
            const connected = await checkConnection();
            if (!connected) return;

            clearInterval(reconnectTimer);
            reconnectTimer = null;
            lastNetworkFailure = null;
            showNetworkBanner('Back online. NexShare reconnected.', 'success', { autoHide: 2600 });
            window.dispatchEvent(new CustomEvent('nexshare:reconnected'));
        }, 5000);
    }

    function stopReconnectMonitor() {
        if (reconnectTimer) {
            clearInterval(reconnectTimer);
            reconnectTimer = null;
            console.log('[NexShare reconnect] Stopped monitor');
        }
    }

    function handleGlobalError(error, context) {
        const message = toUserMessage(error, 'NexShare recovered from a frontend error.');
        Logger.error(message, { error, context });

        if (window.Notify) {
            Notify.error(message);
        }
    }

    window.addEventListener('error', (event) => {
        handleGlobalError(event.error || event.message, {
            type: 'window.error',
            filename: event.filename,
            line: event.lineno,
            column: event.colno
        });
        event.preventDefault();
    });

    window.addEventListener('unhandledrejection', (event) => {
        handleGlobalError(event.reason, { type: 'unhandledrejection' });
        event.preventDefault();
    });

    window.addEventListener('offline', () => {
        Logger.warn('Browser reported offline mode');
        console.log('[NexShare reconnect] Browser offline event observed; waiting for a real request failure before showing banner');
    });

    window.addEventListener('online', async () => {
        Logger.info('Browser reported online mode');
        if (!lastNetworkFailure && !reconnectTimer) return;
        const connected = await checkConnection();
        if (connected) {
            stopReconnectMonitor();
            lastNetworkFailure = null;
            showNetworkBanner('Back online. NexShare reconnected.', 'success', { autoHide: 2600 });
            window.dispatchEvent(new CustomEvent('nexshare:reconnected'));
        } else {
            startReconnectMonitor();
        }
    });

    document.addEventListener('DOMContentLoaded', () => {
        injectStyles();
        console.log('[NexShare reconnect] Startup state', { apiBase: getApiBase(), healthUrl: getHealthUrl(), browserOnline: !isOffline() });
    });

    window.Logger = Logger;
    NexShare.logger = Logger;
    NexShare.safeAsync = safeAsync;
    NexShare.resilience = {
        Logger,
        safeAsync,
        toUserMessage,
        reportNetworkFailure,
        clearNetworkFailure,
        showNetworkBanner,
        hideNetworkBanner,
        checkConnection,
        isOffline,
        getHealthUrl,
        runConnectivityDiagnostics
    };
})();
