(() => {
    const Auth = {
        TOKEN_KEY: 'nexshare_token',
        USERNAME_KEY: 'nexshare_username',
        ROLE_KEY: 'nexshare_role',

        login(token, username, role = 'user') {
            localStorage.setItem(this.TOKEN_KEY, token);
            localStorage.setItem(this.USERNAME_KEY, username);
            localStorage.setItem(this.ROLE_KEY, this.normalizeRole(role));
        },

        logout() {
            localStorage.removeItem(this.TOKEN_KEY);
            localStorage.removeItem(this.USERNAME_KEY);
            localStorage.removeItem(this.ROLE_KEY);
        },

        getToken() { return localStorage.getItem(this.TOKEN_KEY); },
        getUsername() { return localStorage.getItem(this.USERNAME_KEY); },
        normalizeRole(role) { return String(role || 'user').trim().toLowerCase(); },
        getRole() {
            const storedRole = localStorage.getItem(this.ROLE_KEY);
            const tokenRole = this.getTokenPayload()?.role;
            return this.normalizeRole(tokenRole || storedRole);
        },
        isLoggedIn() { return Boolean(this.getToken()); },
        isAdmin() { return this.getRole() === 'admin'; },

        getTokenPayload() {
            const token = this.getToken();
            if (!token || token.split('.').length !== 3) return null;
            try {
                const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
                const padded = payload + '='.repeat((4 - payload.length % 4) % 4);
                return JSON.parse(atob(padded));
            } catch (_error) {
                return null;
            }
        },

        getSessionInfo() {
            const payload = this.getTokenPayload() || {};
            return {
                username: payload.username || payload.sub || this.getUsername(),
                role: this.getRole(),
                exp: payload.exp || null,
                tokenPresent: Boolean(this.getToken()),
                isAdmin: this.isAdmin()
            };
        },

        requireAuth() {
            if (!this.isLoggedIn()) {
                window.location.href = 'login.html';
                return false;
            }
            return true;
        }
    };

    function initLoginPage() {
        if (Auth.isLoggedIn()) {
            window.location.href = 'dashboard.html';
            return;
        }

        const form = document.getElementById('loginForm');
        if (!form) return;
        const loginBtn = document.getElementById('loginBtn');
        const errorMessage = document.getElementById('errorMessage');
        const diagnosticsEnabled = isDebugMode();
        const diagnosticsFab = document.getElementById('diagnosticsFab');
        const connectivityTestBtn = document.getElementById('connectivityTestBtn');
        const connectivityPanel = document.getElementById('connectivityPanel');
        const diagEls = {
            status: document.getElementById('connectivityStatus'),
            apiBase: document.getElementById('diagApiBase'),
            health: document.getElementById('diagHealth'),
            latency: document.getElementById('diagLatency'),
            host: document.getElementById('diagHost'),
            online: document.getElementById('diagOnline'),
            reason: document.getElementById('diagReason'),
            note: document.getElementById('diagNote')
        };
        if (diagnosticsEnabled) {
            diagnosticsFab.hidden = false;
            diagnosticsFab.addEventListener('click', () => toggleDiagnosticsPanel());
            connectivityTestBtn?.addEventListener('click', () => runLoginHealthCheck({ manual: true }));
            renderDiagnosticsShell();
        } else {
            connectivityPanel.hidden = true;
        }

        form.addEventListener('submit', async (e) => {
            e.preventDefault();

            const username = document.getElementById('username').value.trim();
            const password = document.getElementById('password').value;

            if (!username || !password) {
                showError('Please enter username and password');
                return;
            }

            setLoginLoading(true, 'Signing in...');
            hideError();

            try {
                const response = await API.post('/login', { username, password }, { timeoutMs: 45000 });
                const data = await response.json();

                if (!response.ok) {
                    const errorMsg = data.detail || 'Login failed';

                    if (errorMsg.includes('verify')) {
                        showError('Please verify your email first');
                    } else if (errorMsg.includes('Too many')) {
                        showError('Too many login attempts. Please wait 60 seconds.');
                    } else {
                        showError(errorMsg);
                    }

                    setLoginLoading(false);
                    return;
                }

                Auth.login(data.access_token, data.username, data.role || 'user');
                window.NexShare?.resilience?.clearNetworkFailure?.();
                window.location.href = 'dashboard.html';
            } catch (error) {
                showError(error.message || 'Login failed. Please try again.');
                setLoginLoading(false);
            }
        });

        function isDebugMode() {
            return window.NEXSHARE_DEBUG === true || new URLSearchParams(window.location.search).get('debug') === '1';
        }

        function toggleDiagnosticsPanel() {
            connectivityPanel.hidden = !connectivityPanel.hidden;
            diagnosticsFab.classList.toggle('active', !connectivityPanel.hidden);
            if (!connectivityPanel.hidden) {
                runLoginHealthCheck({ manual: true });
            }
        }

        function setLoginLoading(isLoading, label = 'Sign In') {
            loginBtn.disabled = isLoading;
            loginBtn.classList.toggle('loading', isLoading);
            loginBtn.textContent = isLoading ? label : 'Sign In';
        }

        function showError(msg) {
            errorMessage.textContent = msg;
            errorMessage.classList.add('show');
        }

        function hideError() {
            errorMessage.classList.remove('show');
            errorMessage.textContent = '';
        }

        function renderDiagnosticsShell() {
            if (!diagEls.apiBase) return;
            const hostname = String(window.location.hostname || '').trim().toLowerCase();
            const fallbackApiBase = hostname.endsWith('trycloudflare.com')
                ? 'https://apnic-iowa-guide-antibody.trycloudflare.com/api'
                : (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '')
                    ? 'http://127.0.0.1:8000/api'
                    : `${window.location.protocol}//${window.location.hostname}:8000/api`;
            diagEls.apiBase.textContent = window.NexShare?.config?.getApiBase
                ? window.NexShare.config.getApiBase()
                : fallbackApiBase;
            diagEls.host.textContent = window.location.hostname || '-';
            diagEls.online.textContent = navigator.onLine ? 'online' : 'offline';
            diagEls.health.textContent = '-';
            diagEls.latency.textContent = '-';
            diagEls.reason.textContent = '-';
        }

        function renderDiagnosticsResult(result) {
            if (!diagEls.apiBase || !result) return;
            const last = result.attempts?.[result.attempts.length - 1] || {};
            connectivityPanel?.classList.toggle('ok', Boolean(result.ok));
            connectivityPanel?.classList.toggle('fail', !result.ok);
            diagEls.status.textContent = result.ok ? 'Connected' : 'Needs attention';
            diagEls.apiBase.textContent = result.apiBase || '-';
            diagEls.health.textContent = result.ok ? 'Connected' : 'Not connected';
            diagEls.latency.textContent = last.latencyMs != null ? `${last.latencyMs} ms` : '-';
            diagEls.host.textContent = `${result.pageHostname || '-'}${result.apiHostOverride ? ` -> ${result.apiHostOverride}` : ''}`;
            diagEls.online.textContent = result.online ? 'online' : 'offline';
            diagEls.reason.textContent = result.ok ? `${result.attempts.length} attempt${result.attempts.length === 1 ? '' : 's'}` : result.reason || '-';
            diagEls.note.textContent = result.ok
                ? `Health endpoint reached after ${result.attempts.length} attempt${result.attempts.length === 1 ? '' : 's'}.`
                : `${last.errorName || result.reason || 'Network failure'}: ${last.errorMessage || 'Check LAN IP, firewall, or router client isolation.'}`;
        }

        async function runLoginHealthCheck(options = {}) {
            const diagnostics = window.NexShare?.resilience?.runConnectivityDiagnostics;
            if (!diagnostics || !diagnosticsEnabled) return;

            if (connectivityTestBtn) connectivityTestBtn.disabled = true;
            const originalDiagText = connectivityTestBtn?.textContent || '';
            if (connectivityTestBtn) connectivityTestBtn.textContent = 'Testing...';
            if (diagEls.status) diagEls.status.textContent = 'Testing...';

            const result = await diagnostics({ attempts: 3, timeoutMs: 10000, baseDelay: 450 });
            const connected = result.ok;
            renderDiagnosticsResult(result);
            console.log('[NexShare login] Health check before login', {
                connected,
                healthUrl: window.NexShare.resilience.getHealthUrl?.(),
                diagnostics: result
            });

            if (connectivityTestBtn) {
                connectivityTestBtn.disabled = false;
                connectivityTestBtn.textContent = originalDiagText || 'Test connection';
            }

            if (connected) {
                window.NexShare.resilience.clearNetworkFailure?.();
            } else if (options.manual) {
                showError('NexShare API is not responding from this browser. Check WiFi and retry login.');
            }
        }
    }

    function initRegisterPage() {
        if (Auth.isLoggedIn()) {
            window.location.href = 'dashboard.html';
            return;
        }

        const form = document.getElementById('registerForm');
        if (!form) return;
        const registerBtn = document.getElementById('registerBtn');
        const message = document.getElementById('message');

        form.addEventListener('submit', async (e) => {
            e.preventDefault();

            const username = document.getElementById('username').value.trim();
            const email = document.getElementById('email').value.trim();
            const password = document.getElementById('password').value;
            const phone = document.getElementById('phone').value.trim();

            if (!username || username.length < 3 || username.length > 20) {
                showMessage('Username must be 3-20 characters', 'error');
                return;
            }

            if (!email || !email.includes('@')) {
                showMessage('Please enter a valid email', 'error');
                return;
            }

            if (password.length < 8) {
                showMessage('Password must be at least 8 characters', 'error');
                return;
            }

            if (phone && !/^\d{10}$/.test(phone.replace(/\D/g, ''))) {
                showMessage('Phone must be 10 digits', 'error');
                return;
            }

            registerBtn.disabled = true;
            registerBtn.textContent = 'Creating account...';
            hideMessage();

            try {
                const response = await API.post('/register', { username, email, password, phone });
                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.detail || 'Registration failed');
                }

                showMessage('Account created! Check your email to verify.', 'success');
                registerBtn.textContent = 'Account created!';

                setTimeout(() => {
                    window.location.href = 'login.html';
                }, 2000);
            } catch (error) {
                showMessage(error.message || 'Registration failed. Please try again.', 'error');
                registerBtn.disabled = false;
                registerBtn.textContent = 'Create Account';
            }
        });

        function showMessage(msg, type) {
            message.textContent = msg;
            message.className = 'message ' + type + ' show';
        }

        function hideMessage() {
            message.classList.remove('show');
        }
    }

    window.Auth = Auth;
    window.NexShare = window.NexShare || {};
    window.NexShare.auth = { initLoginPage, initRegisterPage };

    document.addEventListener('DOMContentLoaded', () => {
        if (document.getElementById('loginForm')) {
            initLoginPage();
        }

        if (document.getElementById('registerForm')) {
            initRegisterPage();
        }
    });
})();
