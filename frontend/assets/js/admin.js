(() => {
    const SECTION_META = {
        overview: { title: 'Overview', eyebrow: 'Admin dashboard' },
        users: { title: 'Users', eyebrow: 'Identity and access' },
        files: { title: 'Files', eyebrow: 'Storage browser' },
        shares: { title: 'Shares', eyebrow: 'Secure links' },
        activity: { title: 'Activity', eyebrow: 'Audit timeline' },
        backups: { title: 'Backups', eyebrow: 'Backup channel' },
        health: { title: 'Health', eyebrow: 'System status' },
        settings: { title: 'Settings', eyebrow: 'Admin controls' }
    };

    const state = {
        active: 'overview',
        cache: {},
        loading: {},
        errors: {},
        search: '',
        adminChecked: false,
        adminDenied: false,
        preflightStats: null,
        userPage: 1,
        pageSize: 8,
        pendingConfirm: null,
        searchTimer: null
    };

    const els = {};

    document.addEventListener('DOMContentLoaded', () => {
        if (!Auth.requireAuth()) return;
        cacheElements();
        bindShellEvents();
        routeToHash();
    });

    function cacheElements() {
        Object.assign(els, {
            shell: document.getElementById('adminShell'),
            view: document.getElementById('adminView'),
            viewTitle: document.getElementById('viewTitle'),
            viewEyebrow: document.getElementById('viewEyebrow'),
            collapseBtn: document.getElementById('collapseBtn'),
            mobileMenuBtn: document.getElementById('mobileMenuBtn'),
            mobileOverlay: document.getElementById('mobileOverlay'),
            topbar: document.querySelector('.admin-topbar'),
            topbarActions: document.querySelector('.topbar-actions'),
            logoutBtn: document.getElementById('logoutBtn'),
            refreshBtn: document.getElementById('refreshBtn'),
            fullHistoryBtn: document.getElementById('fullHistoryBtn'),
            fileServerBtn: document.getElementById('fileServerBtn'),
            exportLogsBtn: document.getElementById('exportLogsBtn'),
            globalSearch: document.getElementById('globalSearch'),
            modal: document.getElementById('adminModal'),
            modalTitle: document.getElementById('modalTitle'),
            modalMessage: document.getElementById('modalMessage'),
            modalExtra: document.getElementById('modalExtra'),
            modalCancel: document.getElementById('modalCancel'),
            modalConfirm: document.getElementById('modalConfirm')
        });
    }

    function bindShellEvents() {
        const collapsed = localStorage.getItem('nexshare_admin_sidebar_collapsed') === 'true';
        els.shell.classList.toggle('sidebar-collapsed', collapsed);
        updateSidebarButton();
        initMobileAdminChrome();

        els.logoutBtn.addEventListener('click', () => {
            Auth.logout();
            window.location.href = 'login.html';
        });

        els.collapseBtn.addEventListener('click', toggleDesktopSidebar);
        els.mobileMenuBtn.addEventListener('click', openMobileSidebar);
        els.mobileOverlay.addEventListener('click', closeMobileSidebar);
        els.refreshBtn.addEventListener('click', () => loadSection(state.active, { force: true }));
        els.fullHistoryBtn.addEventListener('click', () => setHash('activity'));
        els.fileServerBtn.addEventListener('click', async () => {
            const data = await ensureSectionData('health');
            const online = Boolean(data?.system?.services?.file_server);
            Notify[online ? 'success' : 'warning'](online ? 'File server is online' : 'File server status is unavailable');
        });
        els.exportLogsBtn.addEventListener('click', exportLogs);
        els.globalSearch.addEventListener('input', () => {
            clearTimeout(state.searchTimer);
            state.searchTimer = setTimeout(() => {
                state.search = els.globalSearch.value.trim().toLowerCase();
                renderActive();
            }, 180);
        });

        document.querySelectorAll('.side-link').forEach((link) => {
            link.addEventListener('click', (event) => {
                event.preventDefault();
                setHash(link.dataset.section || 'overview');
                closeMobileSidebar();
            });
        });

        els.view.addEventListener('click', handleViewClick);
        els.view.addEventListener('input', handleViewInput);
        els.view.addEventListener('change', handleViewChange);
        window.addEventListener('hashchange', routeToHash);
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && els.shell.classList.contains('sidebar-open')) {
                closeMobileSidebar();
            }
        });
        els.modalCancel.addEventListener('click', () => closeConfirm(false));
        els.modalConfirm.addEventListener('click', () => closeConfirm(true));
        els.modal.addEventListener('click', (event) => {
            if (event.target === els.modal) closeConfirm(false);
        });
    }

    function initMobileAdminChrome() {
        if (els.mobileMenuBtn) {
            els.mobileMenuBtn.classList.add('mobile-sidebar-toggle');
            els.mobileMenuBtn.innerHTML = '<span aria-hidden="true"></span>';
            document.body.appendChild(els.mobileMenuBtn);
        }

        if (els.topbar && !els.topbar.querySelector('.mobile-topbar-brand')) {
            const brand = document.createElement('div');
            brand.className = 'mobile-topbar-brand';
            brand.innerHTML = '<span class="mobile-brand-mark" aria-hidden="true">NX</span><span>Admin</span>';
            els.topbar.insertBefore(brand, els.topbar.firstChild);
        }

        if (els.topbarActions && !els.topbarActions.querySelector('.admin-upload-shortcut')) {
            const uploadShortcut = document.createElement('a');
            uploadShortcut.className = 'secondary-btn admin-upload-shortcut';
            uploadShortcut.href = 'dashboard.html';
            uploadShortcut.textContent = 'Upload';
            els.topbarActions.insertBefore(uploadShortcut, els.refreshBtn);

            const menu = document.createElement('details');
            menu.className = 'mobile-secondary-menu admin-mobile-secondary-menu';
            menu.innerHTML = `
                <summary aria-label="More admin actions">More</summary>
                <div class="mobile-secondary-panel">
                    <button type="button" data-admin-mobile-action="history">Full history</button>
                    <button type="button" data-admin-mobile-action="server">File server</button>
                    <button type="button" data-admin-mobile-action="export">Export logs</button>
                    <button type="button" data-admin-mobile-action="logout">Logout</button>
                </div>
            `;
            menu.addEventListener('click', (event) => {
                const action = event.target.closest('[data-admin-mobile-action]')?.dataset.adminMobileAction;
                if (!action) return;
                if (action === 'history') els.fullHistoryBtn.click();
                if (action === 'server') els.fileServerBtn.click();
                if (action === 'export') els.exportLogsBtn.click();
                if (action === 'logout') els.logoutBtn.click();
                menu.removeAttribute('open');
            });
            els.topbarActions.appendChild(menu);
        }

        if (!document.querySelector('.mobile-fab-stack.admin-mobile-fabs')) {
            const fabStack = document.createElement('div');
            fabStack.className = 'mobile-fab-stack admin-mobile-fabs';
            fabStack.innerHTML = `
                <button class="mobile-fab mobile-fab-refresh" type="button" aria-label="Refresh admin section">R</button>
                <a class="mobile-fab mobile-fab-upload" href="dashboard.html" aria-label="Open upload dashboard">+</a>
            `;
            fabStack.querySelector('.mobile-fab-refresh').addEventListener('click', () => loadSection(state.active, { force: true }));
            document.body.appendChild(fabStack);
        }
    }

    function toggleDesktopSidebar() {
        const collapsed = !els.shell.classList.contains('sidebar-collapsed');
        els.shell.classList.toggle('sidebar-collapsed', collapsed);
        localStorage.setItem('nexshare_admin_sidebar_collapsed', String(collapsed));
        updateSidebarButton();
    }

    function updateSidebarButton() {
        const collapsed = els.shell.classList.contains('sidebar-collapsed');
        els.collapseBtn.setAttribute('aria-expanded', String(!collapsed));
        els.collapseBtn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    }

    function openMobileSidebar() {
        const shouldOpen = !els.shell.classList.contains('sidebar-open');
        els.shell.classList.toggle('sidebar-open', shouldOpen);
        document.body.classList.toggle('admin-sidebar-open', shouldOpen);
        document.documentElement.classList.toggle('mobile-scroll-lock', shouldOpen);
        document.body.style.overflow = shouldOpen ? 'hidden' : '';
        els.mobileMenuBtn.setAttribute('aria-expanded', String(shouldOpen));
        els.mobileMenuBtn.setAttribute('aria-label', shouldOpen ? 'Close menu' : 'Open menu');
    }

    function closeMobileSidebar() {
        els.shell.classList.remove('sidebar-open');
        document.body.classList.remove('admin-sidebar-open');
        document.documentElement.classList.remove('mobile-scroll-lock');
        document.body.style.overflow = '';
        els.mobileMenuBtn.setAttribute('aria-expanded', 'false');
        els.mobileMenuBtn.setAttribute('aria-label', 'Open menu');
    }

    function setHash(section) {
        window.location.hash = `#${section}`;
    }

    function routeToHash() {
        const section = (window.location.hash || '#overview').replace('#', '');
        state.active = SECTION_META[section] ? section : 'overview';
        state.search = '';
        els.globalSearch.value = '';
        updateChrome();
        loadSection(state.active);
    }

    function updateChrome() {
        const meta = SECTION_META[state.active];
        els.viewTitle.textContent = meta.title;
        els.viewEyebrow.textContent = meta.eyebrow;
        document.querySelectorAll('.side-link').forEach((link) => {
            link.classList.toggle('active', link.dataset.section === state.active);
        });
    }

    async function ensureSectionData(section) {
        if (!state.cache[section] && !state.loading[section]) {
            await loadSection(section);
        }
        return state.cache[section];
    }

    async function loadSection(section, options = {}) {
        if (!SECTION_META[section]) return;
        if (state.cache[section] && !options.force) {
            renderActive();
            return;
        }

        state.loading[section] = true;
        state.errors[section] = null;
        if (section === state.active) renderLoading(section);

        try {
            await verifyAdminAccess();
            const data = await sectionLoaders[section]();
            state.cache[section] = data;
        } catch (error) {
            state.errors[section] = normalizeError(error);
        } finally {
            state.loading[section] = false;
            if (section === state.active) renderActive();
        }
    }

    function renderActive() {
        const section = state.active;
        if (state.loading[section]) {
            renderLoading(section);
            return;
        }
        if (state.errors[section]) {
            renderError(section, state.errors[section]);
            return;
        }
        els.view.innerHTML = sectionRenderers[section](state.cache[section] || {});
        drawSectionCharts(section);
    }

    function renderLoading(section) {
        els.view.innerHTML = `
            <div class="view-loading">
                <div class="skeleton-card"></div>
                <div class="skeleton-card"></div>
                <div class="skeleton-card"></div>
            </div>
            <div class="empty-state">Loading ${escapeHtml(SECTION_META[section].title.toLowerCase())}...</div>
        `;
    }

    function renderError(section, error) {
        els.view.innerHTML = `
            <section class="panel view-error">
                <p class="eyebrow">${escapeHtml(SECTION_META[section].title)}</p>
                <h2>${escapeHtml(error.title)}</h2>
                <p>${escapeHtml(error.message)}</p>
                <button class="primary-btn" data-action="retry-section" type="button">Retry</button>
            </section>
        `;
    }

    const sectionLoaders = {
        overview: async () => {
            const [stats, history, health, system, files] = await Promise.all([
                state.preflightStats || fetchJson('/admin/stats'),
                fetchJson('/admin/history?limit=12'),
                fetchHealth(),
                fetchJson('/admin/system'),
                fetchJson('/files')
            ]);
            return {
                stats: stats.stats || {},
                onlineUsers: stats.online_users || [],
                history: history.history || [],
                health,
                system,
                files: files.files || []
            };
        },
        users: async () => {
            const [users, files, history, online] = await Promise.all([
                fetchJson('/admin/users'),
                fetchJson('/files'),
                fetchJson('/admin/history?limit=150'),
                fetchJson('/admin/online')
            ]);
            return {
                users: users.users || [],
                files: files.files || [],
                history: history.history || [],
                onlineUsers: online.online || []
            };
        },
        files: async () => {
            const files = await fetchJson('/files');
            return { files: files.files || [] };
        },
        shares: async () => {
            const shares = await fetchJson('/admin/shares');
            return { shares: shares.shares || [] };
        },
        activity: async () => {
            const history = await fetchJson('/admin/history?limit=200');
            return { history: history.history || [] };
        },
        backups: async () => {
            const [backups, system] = await Promise.all([
                fetchJson('/admin/backups'),
                fetchJson('/admin/system')
            ]);
            return { backups: backups.backups || [], latest: backups.latest || null, system };
        },
        health: async () => {
            const [health, system, stats] = await Promise.all([
                fetchHealth(),
                fetchJson('/admin/system'),
                fetchJson('/admin/stats')
            ]);
            return { health, system, stats: stats.stats || {}, onlineUsers: stats.online_users || [] };
        },
        settings: async () => {
            const [system, health] = await Promise.all([
                fetchJson('/admin/system'),
                fetchHealth()
            ]);
            return { system, health };
        }
    };

    const sectionRenderers = {
        overview: renderOverview,
        users: renderUsersView,
        files: renderFilesView,
        shares: renderSharesView,
        activity: renderActivityView,
        backups: renderBackupsView,
        health: renderHealthView,
        settings: renderSettingsView
    };

    async function fetchJson(endpoint, options = {}) {
        try {
            const response = await API.request(endpoint, options);
            return await parseJson(response);
        } catch (error) {
            throw normalizeError(error);
        }
    }

    async function verifyAdminAccess() {
        if (state.adminDenied) {
            throw {
                title: 'Admin permissions required',
                message: 'This dashboard is restricted to admin accounts. Sign in with an admin role to continue.'
            };
        }

        if (state.adminChecked) return;
        try {
            state.preflightStats = await fetchJson('/admin/stats');
            state.adminChecked = true;
            renderAuthDebug();
        } catch (error) {
            state.adminDenied = true;
            throw error;
        }
    }

    function renderAuthDebug() {
        const isDevelopment = window.location.hostname === '' || window.location.hostname.endsWith('.local') || window.location.hostname.includes(':');
        if (!isDevelopment || document.getElementById('adminAuthDebug')) return;

        const info = Auth.getSessionInfo ? Auth.getSessionInfo() : {};
        const debug = document.createElement('div');
        debug.id = 'adminAuthDebug';
        debug.className = 'auth-debug';
        debug.textContent = `dev auth: ${info.username || 'unknown'} | role=${info.role || 'unknown'} | admin=${info.isAdmin ? 'yes' : 'no'}`;
        document.body.appendChild(debug);
        console.info('[NexShare admin auth]', info);
    }

    async function fetchHealth() {
        try {
            const healthUrl = `${API.getBaseUrl ? API.getBaseUrl() : API_BASE}/health`;
            console.log('[NexShare admin] Health check URL:', healthUrl);
            const response = await fetch(healthUrl);
            const data = await response.json().catch(() => ({}));
            return { ok: response.ok, data };
        } catch (_error) {
            console.log('[NexShare admin] Health check failed', _error);
            return { ok: false, data: {} };
        }
    }

    async function parseJson(response) {
        const type = response.headers.get('content-type') || '';
        return type.includes('application/json') ? response.json() : {};
    }

    function normalizeError(error) {
        if (error && typeof error === 'object' && error.title && error.message) {
            return error;
        }
        const message = String(error?.message || error || '');
        if (message.includes('Admin access required') || message.includes('403')) {
            return {
                title: 'Admin permissions required',
                message: 'This section is restricted to admin accounts. Sign in with an admin role, then refresh this section.'
            };
        }
        if (message.includes('Please login again') || message.includes('401')) {
            return {
                title: 'Session expired',
                message: 'Your admin session expired. Sign in again to continue.'
            };
        }
        if (message.includes('Cannot connect')) {
            return {
                title: 'Backend unavailable',
                message: 'NexShare could not reach the API server. Check that the backend is running, then retry.'
            };
        }
        return {
            title: 'Section unavailable',
            message: message || 'This admin section could not be loaded.'
        };
    }

    function renderOverview(data) {
        const files = data.files || [];
        const history = data.history || [];
        const storage = Number(data.stats?.storage || totalStorage(files));
        const recentUploads = files.slice(0, 5);
        const healthStatus = data.health?.ok ? 'Online' : 'Offline';

        return `
            <section class="hero-panel">
                <div>
                    <p class="eyebrow">NexShare command center</p>
                    <h2>Monitor the most important admin signals without loading every section.</h2>
                </div>
                <div class="hero-status"><span class="live-dot"></span><span>${escapeHtml(healthStatus)} API</span></div>
            </section>
            <section class="metric-grid">
                ${metricCard('Users', data.stats?.users || 0, 'Identity base')}
                ${metricCard('Files', data.stats?.files || files.length, 'Managed uploads')}
                ${metricCard('Storage used', formatBytes(storage), 'Current footprint', false)}
                ${metricCard('Online users', data.onlineUsers?.length || 0, 'Active sessions')}
                ${metricCard('Recent events', history.length, 'Audit sample')}
                ${metricCard('Daily uploads', files.filter((file) => isRecent(file.created_at, 1)).length, 'Last 24 hours')}
            </section>
            <section class="dashboard-grid">
                <article class="panel">
                    <div class="panel-head"><div><p class="eyebrow">Recent uploads</p><h2>Fresh files</h2></div></div>
                    ${renderMiniFileList(recentUploads)}
                </article>
                <article class="panel">
                    <div class="panel-head"><div><p class="eyebrow">Recent activity</p><h2>Audit pulse</h2></div></div>
                    ${renderMiniActivity(history)}
                </article>
                <article class="panel">
                    <div class="panel-head"><div><p class="eyebrow">Health summary</p><h2>System pulse</h2></div></div>
                    <div class="health-grid one">
                        ${healthCard('API', healthStatus, data.health?.ok)}
                        ${healthCard('Database', data.health?.data?.database || 'Unknown', data.health?.data?.database === 'OK')}
                        ${healthCard('Storage', data.system?.storage_mode || 'Supabase', true)}
                        ${healthCard('Maintenance', data.system?.maintenance ? 'Enabled' : 'Disabled', !data.system?.maintenance)}
                    </div>
                </article>
            </section>
            <section class="dashboard-grid two">
                <article class="panel chart-panel">
                    <div class="panel-head"><div><p class="eyebrow">Storage summary</p><h2>Usage profile</h2></div></div>
                    <canvas id="overviewStorageChart" height="140"></canvas>
                </article>
                <article class="panel">
                    <div class="panel-head"><div><p class="eyebrow">System summary</p><h2>Configuration</h2></div></div>
                    <div class="settings-list">
                        ${summaryRow('Storage backend', data.system?.storage_mode || 'Unknown')}
                        ${summaryRow('Bucket', data.system?.bucket || 'Not available')}
                        ${summaryRow('Max upload size', formatBytes(Number(data.system?.max_file_size || 0)))}
                    </div>
                </article>
            </section>
        `;
    }

    function renderUsersView(data) {
        const query = state.search;
        const users = (data.users || []).map((user) => enrichUser(user, data)).filter((user) => {
            return !query || `${user.username} ${user.email} ${user.role}`.toLowerCase().includes(query);
        });
        const totalPages = Math.max(1, Math.ceil(users.length / state.pageSize));
        state.userPage = Math.min(state.userPage, totalPages);
        const page = users.slice((state.userPage - 1) * state.pageSize, state.userPage * state.pageSize);

        return `
            ${viewHeader('User management', 'Manage accounts, roles, session signals, and user-level analytics.', [
                '<button class="secondary-btn" data-action="reset-user-page" type="button">First page</button>'
            ])}
            <section class="metric-grid">
                ${metricCard('Users', users.length, 'Filtered accounts')}
                ${metricCard('Admins', users.filter((user) => user.role === 'admin').length, 'Elevated access')}
                ${metricCard('Online', users.filter((user) => user.online).length, 'Active sessions')}
                ${metricCard('Uploads', users.reduce((sum, user) => sum + user.uploads, 0), 'User files')}
            </section>
            <section class="panel">
                ${page.length ? `
                    <div class="table-wrap">
                        <table class="data-table">
                            <thead><tr><th>User</th><th>Email</th><th>Role</th><th>Storage</th><th>Uploads</th><th>Downloads</th><th>Logs</th><th>Sessions</th><th>Status</th><th>Actions</th></tr></thead>
                            <tbody>
                                ${page.map((user) => `
                                    <tr>
                                        <td data-label="User"><div class="user-cell"><span class="avatar">${escapeHtml(getInitials(user.username))}</span><strong>${escapeHtml(user.username)}</strong></div></td>
                                        <td data-label="Email">${escapeHtml(user.email || '-')}</td>
                                        <td data-label="Role"><span class="badge badge-${escapeAttribute(user.role || 'user')}">${escapeHtml(user.role || 'user')}</span></td>
                                        <td data-label="Storage">${escapeHtml(formatBytes(user.storage))}</td>
                                        <td data-label="Uploads">${user.uploads}</td>
                                        <td data-label="Downloads">${user.downloads}</td>
                                        <td data-label="Logs">${user.logs}</td>
                                        <td data-label="Sessions">${user.sessions}</td>
                                        <td data-label="Status"><span class="status-pill ${user.online ? 'status-online' : 'status-idle'}">${user.online ? 'Online' : 'Idle'}</span></td>
                                        <td data-label="Actions"><div class="row-actions">
                                            <button class="action-btn" data-action="user-analytics" data-username="${escapeAttribute(user.username)}">Analytics</button>
                                            <button class="action-btn" data-action="${user.role === 'admin' ? 'demote-user' : 'promote-user'}" data-username="${escapeAttribute(user.username)}">${user.role === 'admin' ? 'Demote' : 'Promote'}</button>
                                            <button class="action-btn" data-action="reset-password" data-username="${escapeAttribute(user.username)}">Reset</button>
                                            <button class="action-btn danger" data-action="delete-user" data-username="${escapeAttribute(user.username)}">Delete</button>
                                        </div></td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                    <div class="pagination"><span>Page ${state.userPage} of ${totalPages}</span><div><button class="secondary-btn" data-action="prev-users" ${state.userPage <= 1 ? 'disabled' : ''}>Previous</button><button class="secondary-btn" data-action="next-users" ${state.userPage >= totalPages ? 'disabled' : ''}>Next</button></div></div>
                ` : emptyState('No users match the current search.')}
            </section>
        `;
    }

    function renderFilesView(data) {
        const files = (data.files || []).filter((file) => {
            return !state.search || `${getDisplayName(file)} ${file.owner || ''} ${file.visibility || ''}`.toLowerCase().includes(state.search);
        });
        return `
            ${viewHeader('File management', 'Inspect uploaded files, storage footprint, previews, and delete actions.')}
            <section class="metric-grid">
                ${metricCard('Files', files.length, 'Visible files')}
                ${metricCard('Public', files.filter((file) => file.visibility === 'public').length, 'Public assets')}
                ${metricCard('Private', files.filter((file) => file.visibility === 'private').length, 'Private assets')}
                ${metricCard('Storage', formatBytes(totalStorage(files)), 'Filtered usage', false)}
            </section>
            <section class="dashboard-grid two">
                <article class="panel chart-panel"><div class="panel-head"><div><p class="eyebrow">Storage usage</p><h2>File footprint</h2></div></div><canvas id="filesStorageChart" height="140"></canvas></article>
                <article class="panel"><div class="panel-head"><div><p class="eyebrow">File analytics</p><h2>Visibility profile</h2></div></div>${renderVisibilityStats(files)}</article>
            </section>
            <section class="panel">
                <div class="file-grid">
                    ${files.length ? files.slice(0, 80).map(renderFileCard).join('') : emptyState('No files found for this view.')}
                </div>
            </section>
        `;
    }

    function renderSharesView(data) {
        const shares = (data.shares || []).filter((share) => {
            return !state.search || `${share.filename || ''} ${share.owner || ''}`.toLowerCase().includes(state.search);
        });
        return `
            ${viewHeader('Share management', 'Manage active, expired, public, and login-required share links.')}
            <section class="metric-grid">
                ${metricCard('Shares', shares.length, 'All links')}
                ${metricCard('Active', shares.filter((share) => !share.revoked && !share.expired).length, 'Usable links')}
                ${metricCard('Expired', shares.filter((share) => share.expired).length, 'Expired links')}
                ${metricCard('Login required', shares.filter((share) => share.require_login).length, 'Protected links')}
            </section>
            <section class="panel">
                <div class="share-list">
                    ${shares.length ? shares.map(renderShareItem).join('') : emptyState('No share links are available.')}
                </div>
            </section>
        `;
    }

    function renderActivityView(data) {
        const history = (data.history || []).filter((item) => !state.search || `${item.action || ''} ${item.user_name || ''} ${item.file || ''}`.toLowerCase().includes(state.search));
        return `
            ${viewHeader('Activity timeline', 'Audit uploads, downloads, deletions, auth events, and failed attempts.')}
            <section class="activity-lanes">
                ${activityLane('Uploads', history, ['upload'])}
                ${activityLane('Downloads', history, ['download'])}
                ${activityLane('Deletes', history, ['delete', 'deleted'])}
                ${activityLane('Failed logins', history, ['failed_login', 'login_failed', 'failed login'])}
            </section>
            <section class="panel">
                <div class="panel-head"><div><p class="eyebrow">Timeline</p><h2>Recent actions</h2></div></div>
                <div class="activity-feed timeline">
                    ${history.length ? history.map(renderActivityItem).join('') : emptyState('No activity records found.')}
                </div>
            </section>
        `;
    }

    function renderBackupsView(data) {
        const backups = (data.backups || []).filter((item) => !state.search || `${item.status || ''} ${item.filename || ''} ${item.error || ''}`.toLowerCase().includes(state.search));
        const latest = data.latest || backups[0] || {};
        return `
            ${viewHeader('Backup management', 'Review backup history, retry failed runs, and trigger new backups.', [
                '<button class="secondary-btn" data-action="refresh-section" type="button">Refresh backups</button>',
                '<button class="primary-btn" data-action="run-backup" type="button">Run backup</button>'
            ])}
            <section class="metric-grid">
                ${metricCard('Backup logs', backups.length, 'Recorded events')}
                ${metricCard('Latest size', latest.size ? formatBytes(Number(latest.size)) : 'None', latest.status || 'No backup yet', false)}
                ${metricCard('Telegram', latest.telegram?.sent ? 'Uploaded' : latest.telegram?.configured === false ? 'Not configured' : 'Pending', `Retries: ${latest.retry_count || 0}`, false)}
                ${metricCard('Channel', data.system?.services?.backup_channel ? 'Online' : 'Offline', 'Storage target', false)}
            </section>
            <section class="panel">
                <div class="panel-head split"><div><p class="eyebrow">Restore preview</p><h2>Archive contents</h2></div><span class="status-pill ${latest.status === 'success' ? 'status-online' : 'status-warning'}">${escapeHtml(latest.status || 'No backup')}</span></div>
                <div class="settings-list backup-preview">
                    ${summaryRow('Latest backup', latest.filename || 'No archive created yet')}
                    ${summaryRow('Last upload time', latest.telegram?.last_upload_time ? formatDate(latest.telegram.last_upload_time) : 'Not uploaded')}
                    ${summaryRow('Storage stats', latest.storage_stats ? `${latest.storage_stats.file_count || 0} files / ${formatBytes(Number(latest.storage_stats.total_bytes || 0))}` : 'Pending')}
                    ${summaryRow('Supabase archive', latest.storage_path || 'Pending')}
                </div>
            </section>
            <section class="panel">
                <div class="backup-list">
                    ${backups.length ? backups.map(renderBackupItem).join('') : emptyState('No backup logs yet. Run a backup to create the first entry.')}
                </div>
            </section>
        `;
    }

    function renderHealthView(data) {
        const services = data.system?.services || {};
        return `
            ${viewHeader('System health', 'Live service indicators for API, database, Supabase, storage, and uptime.')}
            <section class="health-grid">
                ${healthCard('API status', data.health?.ok ? 'Online' : 'Offline', data.health?.ok)}
                ${healthCard('Database status', data.health?.data?.database || 'Unknown', data.health?.data?.database === 'OK')}
                ${healthCard('Supabase status', services.database ? 'Connected' : 'Unavailable', services.database)}
                ${healthCard('Storage status', services.storage ? 'Online' : 'Offline', services.storage)}
                ${healthCard('File server', services.file_server ? 'Online' : 'Offline', services.file_server)}
                ${healthCard('Backup channel', services.backup_channel ? 'Online' : 'Offline', services.backup_channel)}
                ${healthCard('Google Drive', services.google_drive ? 'Connected' : 'Not configured', services.google_drive)}
                ${healthCard('Uptime', data.health?.data?.timestamp ? 'Responding' : 'Unknown', Boolean(data.health?.data?.timestamp))}
            </section>
            <section class="dashboard-grid two">
                <article class="panel chart-panel"><div class="panel-head"><div><p class="eyebrow">Health chart</p><h2>Service profile</h2></div></div><canvas id="healthChart" height="140"></canvas></article>
                <article class="panel"><div class="panel-head"><div><p class="eyebrow">System details</p><h2>Runtime</h2></div></div><div class="settings-list">${summaryRow('Storage mode', data.system?.storage_mode || 'Unknown')}${summaryRow('Bucket', data.system?.bucket || '-')}${summaryRow('Online users', data.onlineUsers?.length || 0)}</div></article>
            </section>
        `;
    }

    function renderSettingsView(data) {
        const system = data.system || {};
        const maintenance = system.maintenance_state || {};
        return `
            ${viewHeader('Admin settings', 'Maintenance mode, upload limits, storage quotas, branding, and controls.')}
            <section class="dashboard-grid two">
                <article class="panel">
                    <div class="panel-head"><div><p class="eyebrow">System controls</p><h2>Access and limits</h2></div></div>
                    <div class="settings-list">
                        <label class="setting-row"><span><strong>Server state</strong><small>${data.health?.ok ? 'Live health endpoint is responding.' : 'Health endpoint unavailable.'}</small></span><span class="status-pill ${data.health?.ok ? 'status-online' : 'status-danger'}">${data.health?.ok ? 'Live' : 'Offline'}</span></label>
                        <label class="setting-row"><span><strong>Maintenance mode</strong><small>Pause normal app access during operations.</small></span><span class="status-pill ${system.maintenance ? 'status-warning' : 'status-online'}">${system.maintenance ? 'Enabled' : 'Disabled'}</span><input id="maintenanceToggle" type="checkbox" ${system.maintenance ? 'checked' : ''}></label>
                        <label class="setting-row stacked"><span><strong>Maintenance reason</strong><small>Shown to blocked users on the maintenance screen.</small></span><textarea class="settings-input" id="maintenanceReasonInput" rows="3">${escapeHtml(maintenance.reason || '')}</textarea></label>
                        <label class="setting-row"><span><strong>Estimated downtime</strong><small>Displayed on the maintenance page.</small></span><input class="settings-input" id="maintenanceEstimateInput" type="text" value="${escapeAttribute(maintenance.estimated_downtime || 'A few minutes')}"></label>
                        <label class="setting-row"><span><strong>Max upload size</strong><small>Review and save upload size controls.</small></span><input class="settings-input" id="maxUploadSizeInput" type="text" value="${escapeAttribute(formatBytes(Number(system.max_file_size || 104857600)))}"></label>
                        <label class="setting-row"><span><strong>User storage quota</strong><small>Per-user quota control.</small></span><input class="settings-input" id="userQuotaInput" type="text" value="${escapeAttribute(formatBytes(Number(system.max_user_storage || 1073741824)))}"></label>
                        <label class="setting-row"><span><strong>Allowed upload constraints</strong><small>Current blocked extensions.</small></span><input class="settings-input" id="allowedTypesInput" type="text" value="${escapeAttribute((system.allowed_upload_constraints?.blocked_extensions || []).join(', '))}"></label>
                        <label class="setting-row"><span><strong>Save limits</strong><small>Send the current storage controls to the admin API.</small></span><button class="primary-btn" data-action="save-limits" type="button">Save limits</button></label>
                    </div>
                </article>
                <article class="panel">
                    <div class="panel-head"><div><p class="eyebrow">Branding settings</p><h2>Console identity</h2></div></div>
                    <div class="settings-list">
                        <label class="setting-row"><span><strong>App name</strong><small>Display name for admin surfaces.</small></span><input class="settings-input" type="text" value="NexShare" readonly></label>
                        <label class="setting-row"><span><strong>Theme</strong><small>Premium dark neon theme.</small></span><input class="settings-input" type="text" value="Dark glass" readonly></label>
                        <label class="setting-row"><span><strong>Admin controls</strong><small>Role checks enforced by backend.</small></span><span class="status-pill status-online">Protected</span></label>
                    </div>
                </article>
            </section>
        `;
    }

    function handleViewInput(event) {
        if (event.target.matches('#maintenanceToggle')) return;
    }

    async function handleViewChange(event) {
        if (event.target.matches('#maintenanceToggle')) {
            await toggleMaintenance(event.target.checked);
        }
    }

    async function handleViewClick(event) {
        const button = event.target.closest('[data-action]');
        if (!button) return;
        const action = button.dataset.action;
        const username = button.dataset.username;
        const filename = button.dataset.filename;
        const token = button.dataset.token;

        if (action === 'retry-section' || action === 'refresh-section') await loadSection(state.active, { force: true });
        if (action === 'prev-users') { state.userPage = Math.max(1, state.userPage - 1); renderActive(); }
        if (action === 'next-users') { state.userPage += 1; renderActive(); }
        if (action === 'reset-user-page') { state.userPage = 1; renderActive(); }
        if (action === 'promote-user' || action === 'demote-user') await updateRole(username, action === 'promote-user' ? 'promote' : 'demote');
        if (action === 'reset-password') await resetPassword(username);
        if (action === 'delete-user') await deleteUser(username);
        if (action === 'user-analytics') showUserAnalytics(username);
        if (action === 'preview-file' || action === 'open-file') openFile(filename);
        if (action === 'file-analytics') showFileAnalytics(filename);
        if (action === 'delete-file') await deleteFile(filename);
        if (action === 'copy-share') await copyShare(token);
        if (action === 'open-share') window.open(getShareUrl(token), '_blank');
        if (action === 'revoke-share') await revokeShare(token);
        if (action === 'run-backup') await runBackup();
        if (action === 'retry-backup') await runBackup();
        if (action === 'restore-backup') Notify.warning('Restore requires a dedicated backend restore endpoint.');
        if (action === 'save-limits') await saveLimits();
    }

    async function updateRole(username, action) {
        const confirmed = await confirmAction(`${action === 'promote' ? 'Promote' : 'Demote'} user`, `${action === 'promote' ? 'Promote' : 'Demote'} ${username}?`);
        if (!confirmed) return;
        await mutate(() => fetchJson(`/admin/${action}?username=${encodeURIComponent(username)}`, { method: 'POST' }), `${username} ${action === 'promote' ? 'promoted' : 'demoted'}`);
        invalidate('users');
    }

    async function resetPassword(username) {
        const confirmed = await confirmAction('Reset password', `Generate a temporary password for ${username}?`);
        if (!confirmed) return;
        try {
            const data = await fetchJson(`/admin/users/${encodeURIComponent(username)}/reset-password`, { method: 'POST' });
            await infoModal('Temporary password', `Temporary password for ${username}:`, data.temporary_password || 'Generated');
            invalidate('users');
        } catch (error) {
            showErrorToast(error);
        }
    }

    async function deleteUser(username) {
        const confirmed = await confirmAction('Delete user', `Delete ${username}? This removes the account record and cannot be undone.`);
        if (!confirmed) return;
        await mutate(() => fetchJson(`/admin/users/${encodeURIComponent(username)}`, { method: 'DELETE' }), `${username} deleted`);
        invalidate('users');
    }

    async function deleteFile(filename) {
        const confirmed = await confirmAction('Delete file', `Delete ${filename}? This cannot be undone.`);
        if (!confirmed) return;
        await mutate(() => fetchJson(`/files/${encodeURIComponent(filename)}`, { method: 'DELETE' }), 'File deleted');
        invalidate('files');
        invalidate('overview');
    }

    async function revokeShare(token) {
        const confirmed = await confirmAction('Revoke share', 'Revoke this share link immediately?');
        if (!confirmed) return;
        await mutate(() => fetchJson(`/shares/${encodeURIComponent(token)}`, { method: 'DELETE' }), 'Share revoked');
        invalidate('shares');
        invalidate('overview');
    }

    async function toggleMaintenance(mode) {
        const reason = document.getElementById('maintenanceReasonInput')?.value || '';
        const estimate = document.getElementById('maintenanceEstimateInput')?.value || '';
        const query = new URLSearchParams({ mode: String(mode), reason, estimated_downtime: estimate });
        await mutate(() => fetchJson(`/admin/maintenance?${query.toString()}`, { method: 'POST' }), `Maintenance mode ${mode ? 'enabled' : 'disabled'}`);
        invalidate('settings');
        invalidate('health');
        invalidate('overview');
    }

    async function saveLimits() {
        const maxUploadSize = parseSize(document.getElementById('maxUploadSizeInput')?.value);
        const userStorageQuota = parseSize(document.getElementById('userQuotaInput')?.value);
        await mutate(() => fetchJson(`/admin/limits?max_upload_size=${maxUploadSize}&user_storage_quota=${userStorageQuota}`, { method: 'POST' }), 'Storage limits saved');
        invalidate('settings');
    }

    async function runBackup() {
        const confirmed = await confirmAction('Run backup', 'Trigger a backend backup now?');
        if (!confirmed) return;
        await mutate(() => fetchJson('/admin/backup', { method: 'POST' }), 'Backup completed');
        invalidate('backups');
        invalidate('activity');
    }

    async function mutate(task, successMessage) {
        try {
            await task();
            Notify.success(successMessage);
            await loadSection(state.active, { force: true });
        } catch (error) {
            showErrorToast(error);
        }
    }

    function invalidate(section) {
        delete state.cache[section];
    }

    function showErrorToast(error) {
        const normalized = normalizeError(error);
        Notify.error(normalized.message);
    }

    function showUserAnalytics(username) {
        const data = state.cache.users;
        const user = (data?.users || []).map((item) => enrichUser(item, data)).find((item) => item.username === username);
        if (!user) return;
        infoModal('User analytics', `${username}: ${user.uploads} uploads, ${formatBytes(user.storage)} storage, ${user.downloads} downloads, ${user.logs} logs.`);
    }

    function showFileAnalytics(filename) {
        const file = (state.cache.files?.files || []).find((item) => item.filename === filename);
        if (!file) return;
        infoModal('File analytics', `${getDisplayName(file)}: ${formatBytes(Number(file.size || 0))}, ${file.visibility || 'public'}, owner ${file.owner || 'unknown'}.`);
    }

    function openFile(filename) {
        const file = (state.cache.files?.files || []).find((item) => item.filename === filename);
        const url = file?.preview_url || file?.download_url;
        if (url) window.open(url, '_blank');
        else Notify.error('Preview URL unavailable');
    }

    async function copyShare(token) {
        const url = getShareUrl(token);
        if (navigator.clipboard) await navigator.clipboard.writeText(url);
        Notify.success('Share link copied');
    }

    async function exportLogs() {
        const data = state.cache.activity || await ensureSectionData('activity');
        const blob = new Blob([JSON.stringify(data?.history || [], null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `nexshare-admin-logs-${Date.now()}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        Notify.success('Logs exported');
    }

    function drawSectionCharts(section) {
        if (section === 'overview') drawBarChart(document.getElementById('overviewStorageChart'), storageBuckets(state.cache.overview?.files || []));
        if (section === 'files') drawBarChart(document.getElementById('filesStorageChart'), storageBuckets(state.cache.files?.files || []));
        if (section === 'health') {
            const services = state.cache.health?.system?.services || {};
            drawBarChart(document.getElementById('healthChart'), Object.values(services).map((value) => value ? 1 : 0));
        }
    }

    function drawBarChart(canvas, values) {
        if (!canvas) return;
        const ratio = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * ratio;
        canvas.height = rect.height * ratio;
        canvas.style.width = `${rect.width}px`;
        canvas.style.height = `${rect.height}px`;
        const ctx = canvas.getContext('2d');
        ctx.scale(ratio, ratio);
        const width = rect.width;
        const height = rect.height;
        ctx.clearRect(0, 0, width, height);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        for (let i = 1; i < 4; i += 1) {
            const y = (height / 4) * i;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }
        const max = Math.max(1, ...values);
        const barWidth = Math.max(8, (width - 32) / values.length - 8);
        values.forEach((value, index) => {
            const barHeight = (value / max) * (height - 36);
            const x = 16 + index * (barWidth + 8);
            const y = height - 18 - barHeight;
            const gradient = ctx.createLinearGradient(0, y, 0, height);
            gradient.addColorStop(0, '#a78bfa');
            gradient.addColorStop(1, '#22d3ee');
            ctx.fillStyle = gradient;
            ctx.fillRect(x, y, barWidth, barHeight);
        });
    }

    function confirmAction(title, message) {
        els.modalTitle.textContent = title;
        els.modalMessage.textContent = message;
        els.modalExtra.innerHTML = '';
        els.modalConfirm.hidden = false;
        els.modal.hidden = false;
        return new Promise((resolve) => {
            state.pendingConfirm = resolve;
        });
    }

    async function infoModal(title, message, code = '') {
        els.modalTitle.textContent = title;
        els.modalMessage.textContent = message;
        els.modalExtra.innerHTML = code ? `<div class="code-box">${escapeHtml(code)}</div>` : '';
        els.modalConfirm.hidden = true;
        els.modal.hidden = false;
    }

    function closeConfirm(result) {
        els.modal.hidden = true;
        els.modalConfirm.hidden = false;
        if (state.pendingConfirm) state.pendingConfirm(result);
        state.pendingConfirm = null;
    }

    function metricCard(label, value, note, animate = true) {
        return `<article class="metric-card"><span class="metric-label">${escapeHtml(label)}</span><strong class="metric-value">${escapeHtml(value)}</strong><small class="metric-trend ${animate ? 'positive' : ''}">${escapeHtml(note)}</small></article>`;
    }

    function viewHeader(title, text, actions = []) {
        return `<section class="view-header"><div><p class="eyebrow">${escapeHtml(title)}</p><h2>${escapeHtml(text)}</h2></div>${actions.length ? `<div class="toolbar">${actions.join('')}</div>` : ''}</section>`;
    }

    function healthCard(label, value, ok) {
        return `<article class="health-card"><strong>${escapeHtml(label)}</strong><span class="status-pill ${ok ? 'status-online' : 'status-idle'}">${escapeHtml(value)}</span></article>`;
    }

    function summaryRow(label, value) {
        return `<div class="setting-row"><span><strong>${escapeHtml(label)}</strong></span><span class="status-pill status-idle">${escapeHtml(value)}</span></div>`;
    }

    function renderMiniFileList(files) {
        return files.length ? `<div class="mini-list">${files.map((file) => `<div class="mini-item"><strong>${escapeHtml(getDisplayName(file))}</strong><span>${escapeHtml(file.owner || 'unknown')} | ${escapeHtml(formatBytes(Number(file.size || 0)))}</span></div>`).join('')}</div>` : emptyState('No recent uploads.');
    }

    function renderMiniActivity(history) {
        return history.length ? `<div class="activity-feed">${history.map(renderActivityItem).join('')}</div>` : emptyState('No recent activity.');
    }

    function renderActivityItem(item) {
        return `<article class="activity-item"><span class="activity-dot"></span><div class="activity-main"><strong>${escapeHtml(formatAction(item.action))}</strong><span>${escapeHtml(item.user_name || item.username || 'system')} ${item.file ? 'on ' + item.file : ''}</span></div><time class="activity-time">${escapeHtml(formatDate(item.created_at))}</time></article>`;
    }

    function activityLane(title, history, keys) {
        const items = history.filter((item) => includesAny(item.action, keys)).slice(0, 6);
        return `<article class="activity-lane"><div class="lane-head"><strong>${escapeHtml(title)}</strong><span class="panel-pill">${items.length}</span></div><div class="lane-list">${items.length ? items.map((item) => `<div class="lane-item"><span>${escapeHtml(item.user_name || item.username || 'system')}</span><small>${escapeHtml(item.file || formatAction(item.action))}</small><time>${escapeHtml(formatDate(item.created_at))}</time></div>`).join('') : '<div class="empty-mini">No matching events</div>'}</div></article>`;
    }

    function renderFileCard(file) {
        return `<article class="file-card"><div class="file-icon">${escapeHtml(getExtension(getDisplayName(file)))}</div><div class="file-name">${escapeHtml(getDisplayName(file))}</div><div class="file-meta"><span>${escapeHtml(file.owner || 'unknown')}</span><span>${escapeHtml(file.visibility || 'public')}</span><span>${escapeHtml(formatBytes(Number(file.size || 0)))}</span></div><div class="row-actions"><button class="action-btn" data-action="preview-file" data-filename="${escapeAttribute(file.filename)}">Preview</button><button class="action-btn" data-action="file-analytics" data-filename="${escapeAttribute(file.filename)}">Analytics</button><button class="action-btn danger" data-action="delete-file" data-filename="${escapeAttribute(file.filename)}">Delete</button></div></article>`;
    }

    function renderShareItem(share) {
        const status = share.revoked ? 'Revoked' : share.expired ? 'Expired' : 'Active';
        return `<article class="share-item"><div class="panel-head"><strong>${escapeHtml(share.original_name || share.filename || 'Shared file')}</strong><span class="status-pill ${status === 'Active' ? 'status-online' : 'status-idle'}">${status}</span></div><div class="share-url">${escapeHtml(getShareUrl(share.share_token))}</div><div class="file-meta"><span>${escapeHtml(share.owner || 'unknown')}</span><span>${share.require_login ? 'Login required' : 'Public link'}</span><span>${share.expires_at ? 'Expires ' + escapeHtml(formatDate(share.expires_at)) : 'No expiry shown'}</span></div><div class="row-actions"><button class="action-btn" data-action="copy-share" data-token="${escapeAttribute(share.share_token)}">Copy</button><button class="action-btn" data-action="open-share" data-token="${escapeAttribute(share.share_token)}">Open</button><button class="action-btn danger" data-action="revoke-share" data-token="${escapeAttribute(share.share_token)}" ${share.revoked ? 'disabled' : ''}>Revoke</button></div></article>`;
    }

    function renderBackupItem(item) {
        const failed = item.status === 'failed';
        const partial = item.status === 'partial';
        const statusClass = failed ? 'retry-status' : partial ? 'warning-status' : 'success-status';
        return `<details class="backup-item"><summary><span>${escapeHtml(item.filename || 'backup archive')}</span><strong class="${statusClass}">${escapeHtml(item.status || 'unknown')}</strong></summary><div class="backup-body"><span>Time: ${escapeHtml(formatDate(item.timestamp))}</span><span>Size: ${escapeHtml(formatBytes(Number(item.size || 0)))}</span><span>Telegram: ${escapeHtml(item.telegram?.sent ? 'uploaded' : item.telegram?.error || 'pending')}</span><span>Storage: ${escapeHtml(item.storage_path || 'not uploaded')}</span><div class="row-actions"><button class="action-btn" data-action="restore-backup">Preview restore</button>${failed ? '<button class="action-btn" data-action="retry-backup">Retry</button>' : ''}</div></div></details>`;
    }

    function renderVisibilityStats(files) {
        return `<div class="settings-list">${summaryRow('Public files', files.filter((file) => file.visibility === 'public').length)}${summaryRow('Private files', files.filter((file) => file.visibility === 'private').length)}${summaryRow('Largest file', formatBytes(Math.max(0, ...files.map((file) => Number(file.size || 0)))))}</div>`;
    }

    function emptyState(message) {
        return `<div class="empty-state">${escapeHtml(message)}</div>`;
    }

    function enrichUser(user, data) {
        const files = (data.files || []).filter((file) => file.owner === user.username);
        const history = (data.history || []).filter((item) => (item.user_name || item.username) === user.username);
        return {
            ...user,
            storage: totalStorage(files),
            uploads: user.files ?? files.length,
            downloads: history.filter((item) => includesAny(item.action, ['download'])).length,
            logs: history.length,
            sessions: history.filter((item) => includesAny(item.action, ['login', 'logout'])).length,
            online: (data.onlineUsers || []).includes(user.username)
        };
    }

    function storageBuckets(files) {
        const buckets = [0, 0, 0, 0, 0, 0];
        files.forEach((file, index) => {
            buckets[index % buckets.length] += Number(file.size || 0);
        });
        return buckets;
    }

    function totalStorage(files) {
        return files.reduce((sum, file) => sum + Number(file.size || 0), 0);
    }

    function getDisplayName(file) {
        return file.original_name || file.filename || 'Untitled file';
    }

    function getExtension(filename) {
        const clean = String(filename || '').split(/[\\/]/).pop();
        const dot = clean.lastIndexOf('.');
        return dot >= 0 ? clean.slice(dot + 1).toUpperCase() : 'FILE';
    }

    function getInitials(value) {
        return String(value || 'U').slice(0, 2).toUpperCase();
    }

    function formatAction(action) {
        return String(action || 'activity').replace(/_/g, ' ');
    }

    function getShareUrl(token) {
        const url = new URL('share.html', window.location.href);
        url.searchParams.set('token', token || '');
        return url.href;
    }

    function isRecent(dateString, days) {
        const time = new Date(dateString).getTime();
        return Number.isFinite(time) && Date.now() - time < days * 86400000;
    }

    function includesAny(value, keys) {
        const text = String(value || '').toLowerCase();
        return keys.some((key) => text.includes(String(key).toLowerCase()));
    }

    function parseSize(value) {
        const match = String(value || '').trim().match(/^([\d.]+)\s*(b|kb|mb|gb|tb)?$/i);
        if (!match) return 0;
        const amount = Number(match[1]);
        const unit = (match[2] || 'b').toLowerCase();
        const multipliers = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 };
        return Math.round(amount * (multipliers[unit] || 1));
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function escapeAttribute(value) {
        return escapeHtml(value);
    }
})();
