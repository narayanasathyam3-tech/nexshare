document.addEventListener('DOMContentLoaded', () => {
            if (!Auth.requireAuth()) return;

            const Uploads = window.NexShare.uploads;
            const Previews = window.NexShare.previews;
            const Resilience = window.NexShare.resilience;
            const SIDEBAR_STORAGE_KEY = 'nexshare_sidebar_collapsed';

            const state = {
                files: [],
                filteredFiles: [],
                uploadQueue: [],
                queueId: 0,
                uploadVisibility: 'public',
                isLoading: false,
                renameTarget: null,
                shareTarget: null,
                previewTarget: null,
                previewZoom: 1,
                shares: [],
                modalResolve: null,
                modalOptions: null,
                modalLastFocus: null,
                searchTimer: null
            };

            const els = {
                adminLink: document.getElementById('adminLink'),
                sidebarDrawer: document.getElementById('sidebarDrawer'),
                sidebarCollapseBtn: document.getElementById('sidebarCollapseBtn'),
                mobileMenuBtn: document.getElementById('mobileMenuBtn'),
                drawerOverlay: document.getElementById('drawerOverlay'),
                topbar: document.querySelector('.topbar'),
                topbarActions: document.querySelector('.topbar-actions'),
                userAvatar: document.getElementById('userAvatar'),
                currentUser: document.getElementById('currentUser'),
                currentRole: document.getElementById('currentRole'),
                logoutBtn: document.getElementById('logoutBtn'),
                refreshBtn: document.getElementById('refreshBtn'),
                uploadArea: document.getElementById('uploadArea'),
                fileInput: document.getElementById('fileInput'),
                uploadBtn: document.getElementById('uploadBtn'),
                uploadQueue: document.getElementById('uploadQueue'),
                uploadSummary: document.getElementById('uploadSummary'),
                queueSummary: document.getElementById('queueSummary'),
                queueTotalSize: document.getElementById('queueTotalSize'),
                privateBtn: document.getElementById('privateBtn'),
                publicBtn: document.getElementById('publicBtn'),
                visibilityStatus: document.getElementById('visibilityStatus'),
                searchInput: document.getElementById('searchInput'),
                visibilityFilter: document.getElementById('visibilityFilter'),
                filesContent: document.getElementById('filesContent'),
                filesCount: document.getElementById('filesCount'),
                totalFiles: document.getElementById('totalFiles'),
                visibleFilesNote: document.getElementById('visibleFilesNote'),
                totalStorage: document.getElementById('totalStorage'),
                privateFiles: document.getElementById('privateFiles'),
                publicFilesNote: document.getElementById('publicFilesNote'),
                renameModal: document.getElementById('renameModal'),
                renameInput: document.getElementById('renameInput'),
                renameHelp: document.getElementById('renameHelp'),
                renameCancelBtn: document.getElementById('renameCancelBtn'),
                renameSaveBtn: document.getElementById('renameSaveBtn'),
                shareModal: document.getElementById('shareModal'),
                shareHelp: document.getElementById('shareHelp'),
                shareExpiry: document.getElementById('shareExpiry'),
                shareRequireLogin: document.getElementById('shareRequireLogin'),
                shareAllowPublic: document.getElementById('shareAllowPublic'),
                shareFileName: document.getElementById('shareFileName'),
                shareFileSize: document.getElementById('shareFileSize'),
                shareFileVisibility: document.getElementById('shareFileVisibility'),
                shareFileOwner: document.getElementById('shareFileOwner'),
                shareFileExpiry: document.getElementById('shareFileExpiry'),
                shareFileStatus: document.getElementById('shareFileStatus'),
                shareCreateBtn: document.getElementById('shareCreateBtn'),
                shareList: document.getElementById('shareList'),
                shareCloseBtn: document.getElementById('shareCloseBtn'),
                previewModal: document.getElementById('previewModal'),
                previewFileIcon: document.getElementById('previewFileIcon'),
                previewTitle: document.getElementById('previewTitle'),
                previewMeta: document.getElementById('previewMeta'),
                previewBody: document.getElementById('previewBody'),
                previewInfo: document.getElementById('previewInfo'),
                previewCloseBtn: document.getElementById('previewCloseBtn'),
                previewDownloadBtn: document.getElementById('previewDownloadBtn'),
                previewOpenBtn: document.getElementById('previewOpenBtn'),
                previewShareBtn: document.getElementById('previewShareBtn'),
                previewRenameBtn: document.getElementById('previewRenameBtn'),
                previewDeleteBtn: document.getElementById('previewDeleteBtn'),
                appModal: document.getElementById('appModal'),
                appModalDialog: document.querySelector('#appModal .app-modal'),
                appModalKicker: document.getElementById('appModalKicker'),
                appModalTitle: document.getElementById('appModalTitle'),
                appModalText: document.getElementById('appModalText'),
                appModalError: document.getElementById('appModalError'),
                appModalBody: document.getElementById('appModalBody'),
                appModalCancelBtn: document.getElementById('appModalCancelBtn'),
                appModalConfirmBtn: document.getElementById('appModalConfirmBtn')
            };

            init();

            function init() {
                const username = Auth.getUsername() || 'User';
                const role = Auth.getRole() || 'user';
                els.currentUser.textContent = username;
                els.currentRole.textContent = role;
                els.userAvatar.textContent = getUserInitials(username);

                if (Auth.isAdmin()) {
                    els.adminLink.style.display = 'flex';
                }

                applyStoredSidebarState();
                initCustomSelects();
                initMobileDashboardChrome();
                resetMobileSidebarState();
                bindEvents();
                updateVisibilityUI();
                renderUploadQueue();
                loadFiles();
            }

            function bindEvents() {
                els.logoutBtn.addEventListener('click', logout);
                els.sidebarCollapseBtn.addEventListener('click', toggleSidebarCollapse);
                els.mobileMenuBtn.addEventListener('click', toggleMobileSidebar);
                els.drawerOverlay.addEventListener('click', closeSidebar);
                els.sidebarDrawer.addEventListener('click', (event) => {
                    const link = event.target.closest('.side-link');
                    if (link && window.matchMedia('(max-width: 768px)').matches) {
                        closeSidebar();
                    }
                });
                els.refreshBtn.addEventListener('click', () => loadFiles({ notify: true }));
                els.uploadBtn.addEventListener('click', () => safeDashboardAction(startQueuedUploads, 'Upload failed. Check the queue and try again.'));
                els.privateBtn.addEventListener('click', () => setUploadVisibility('private'));
                els.publicBtn.addEventListener('click', () => setUploadVisibility('public'));
                els.searchInput.addEventListener('input', () => {
                    clearTimeout(state.searchTimer);
                    state.searchTimer = setTimeout(applyFilters, 160);
                });
                els.visibilityFilter.addEventListener('change', applyFilters);
                els.renameCancelBtn.addEventListener('click', closeRenameModal);
                els.renameSaveBtn.addEventListener('click', saveRename);
                els.renameModal.addEventListener('click', (event) => {
                    if (event.target === els.renameModal) closeRenameModal();
                });
                els.renameInput.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter') saveRename();
                    if (event.key === 'Escape') closeRenameModal();
                });
                els.shareCloseBtn.addEventListener('click', closeShareModal);
                els.shareCreateBtn.addEventListener('click', createShare);
                els.shareExpiry.addEventListener('change', updateSharePreview);
                els.shareRequireLogin.addEventListener('change', syncShareOptions);
                els.shareModal.addEventListener('click', (event) => {
                    if (event.target === els.shareModal) closeShareModal();
                });
                els.shareList.addEventListener('click', handleShareListAction);
                els.previewCloseBtn.addEventListener('click', closePreviewModal);
                els.previewDownloadBtn.addEventListener('click', () => {
                    if (state.previewTarget) downloadFile(state.previewTarget);
                });
                els.previewShareBtn.addEventListener('click', () => {
                    if (!state.previewTarget) return;
                    const file = state.previewTarget;
                    closePreviewModal();
                    openShareModal(file);
                });
                els.previewRenameBtn.addEventListener('click', () => {
                    if (!state.previewTarget) return;
                    const file = state.previewTarget;
                    closePreviewModal();
                    openRenameModal(file);
                });
                els.previewDeleteBtn.addEventListener('click', () => {
                    if (!state.previewTarget) return;
                    const file = state.previewTarget;
                    closePreviewModal();
                    deleteFile(file);
                });
                els.previewOpenBtn.addEventListener('click', () => {
                    if (state.previewTarget && state.previewTarget.preview_url) {
                        window.open(state.previewTarget.preview_url, '_blank');
                    }
                });
                els.previewModal.addEventListener('click', (event) => {
                    if (event.target === els.previewModal) closePreviewModal();
                });
                els.previewBody.addEventListener('click', handlePreviewBodyAction);
                els.appModalCancelBtn.addEventListener('click', () => closeAppModal(null));
                els.appModalConfirmBtn.addEventListener('click', confirmAppModal);
                els.appModal.addEventListener('click', (event) => {
                    if (event.target === els.appModal) closeAppModal(null);
                });
                els.appModal.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter' && event.target.matches('#appModalInput')) {
                        event.preventDefault();
                        confirmAppModal();
                    }
                    if (event.key === 'Tab') {
                        trapAppModalFocus(event);
                    }
                });
                document.addEventListener('keydown', (event) => {
                    if (event.key === 'Escape' && document.querySelector('.custom-select.open')) {
                        closeCustomSelects();
                        return;
                    }
                    if (event.key === 'Escape' && els.appModal.classList.contains('show')) {
                        closeAppModal(null);
                        return;
                    }
                    if (event.key === 'Escape' && document.body.classList.contains('sidebar-open')) {
                        closeSidebar();
                        return;
                    }
                    if (event.key === 'Escape' && els.shareModal.classList.contains('show')) {
                        closeShareModal();
                        return;
                    }
                    if (event.key === 'Escape' && els.renameModal.classList.contains('show')) {
                        closeRenameModal();
                        return;
                    }
                    if (event.key === 'Escape' && els.previewModal.classList.contains('show')) {
                        closePreviewModal();
                    }
                });

                els.uploadArea.addEventListener('click', () => els.fileInput.click());
                els.uploadArea.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        els.fileInput.click();
                    }
                });
                els.fileInput.addEventListener('change', () => {
                    if (els.fileInput.files.length > 0) {
                        addFilesToQueue(els.fileInput.files);
                    }
                    els.fileInput.value = '';
                });

                ['dragenter', 'dragover'].forEach((eventName) => {
                    els.uploadArea.addEventListener(eventName, (event) => {
                        event.preventDefault();
                        els.uploadArea.classList.add('dragover');
                    });
                });

                ['dragleave', 'drop'].forEach((eventName) => {
                    els.uploadArea.addEventListener(eventName, (event) => {
                        event.preventDefault();
                        els.uploadArea.classList.remove('dragover');
                    });
                });

                els.uploadArea.addEventListener('drop', (event) => {
                    if (event.dataTransfer.files.length > 0) {
                        addFilesToQueue(event.dataTransfer.files);
                    }
                });

                els.filesContent.addEventListener('click', handleFilesContentClick);
                els.uploadQueue.addEventListener('click', handleQueueAction);
                document.addEventListener('pointerdown', handleButtonRipple);
                window.addEventListener('nexshare:reconnected', handleReconnect);
                window.addEventListener('pagehide', closeSidebar);
                window.addEventListener('beforeunload', closeSidebar);
                window.addEventListener('resize', handleViewportChange);
                window.addEventListener('orientationchange', handleViewportChange);
            }

            function initMobileDashboardChrome() {
                document.body.classList.add('dashboard-shell');
                document.querySelector('.app-shell')?.classList.add('dashboard-layout');
                document.querySelector('.main-area')?.classList.add('dashboard-main');
                document.querySelector('.content-grid')?.classList.add('dashboard-content', 'dashboard-grid');
                document.querySelector('.toolbar')?.classList.add('dashboard-toolbar');
                els.topbarActions?.classList.add('quick-actions');

                if (els.mobileMenuBtn) {
                    els.mobileMenuBtn.classList.add('mobile-sidebar-toggle');
                    els.mobileMenuBtn.innerHTML = '<span aria-hidden="true"></span>';
                    document.body.appendChild(els.mobileMenuBtn);
                }

                if (els.topbar && !els.topbar.querySelector('.mobile-topbar-brand')) {
                    const brand = document.createElement('div');
                    brand.className = 'mobile-topbar-brand';
                    brand.innerHTML = '<span class="mobile-brand-mark" aria-hidden="true">NX</span><span>NexShare</span>';
                    els.topbar.insertBefore(brand, els.topbar.firstElementChild?.nextSibling || els.topbar.firstChild);
                }

                if (els.topbarActions && !els.topbarActions.querySelector('[data-mobile-action="upload"]')) {
                    const uploadShortcut = document.createElement('button');
                    uploadShortcut.className = 'btn btn-ghost mobile-upload-shortcut';
                    uploadShortcut.type = 'button';
                    uploadShortcut.dataset.mobileAction = 'upload';
                    uploadShortcut.textContent = 'Upload';
                    uploadShortcut.addEventListener('click', () => scrollUploadIntoView(true));
                    els.topbarActions.insertBefore(uploadShortcut, els.topbarActions.firstChild?.nextSibling || null);

                    const menu = document.createElement('details');
                    menu.className = 'mobile-secondary-menu';
                    menu.innerHTML = `
                        <summary aria-label="More dashboard actions">More</summary>
                        <div class="mobile-secondary-panel">
                            <button type="button" data-mobile-action="logout">Logout</button>
                        </div>
                    `;
                    menu.querySelector('[data-mobile-action="logout"]').addEventListener('click', logout);
                    els.topbarActions.appendChild(menu);
                }

                if (!document.querySelector('.mobile-fab-stack')) {
                    const fabStack = document.createElement('div');
                    fabStack.className = 'mobile-fab-stack fab floating-upload-btn';
                    fabStack.innerHTML = `
                        <button class="mobile-fab mobile-fab-refresh" type="button" aria-label="Refresh files">R</button>
                        <button class="mobile-fab mobile-fab-upload" type="button" aria-label="Upload files">+</button>
                    `;
                    fabStack.querySelector('.mobile-fab-refresh').addEventListener('click', () => loadFiles({ notify: true }));
                    fabStack.querySelector('.mobile-fab-upload').addEventListener('click', () => scrollUploadIntoView(true));
                    document.body.appendChild(fabStack);
                }

                if (els.uploadSummary && !els.uploadSummary.querySelector('.queue-toggle-btn')) {
                    els.uploadSummary.setAttribute('role', 'button');
                    els.uploadSummary.setAttribute('tabindex', '0');
                    els.uploadSummary.setAttribute('aria-expanded', 'false');
                    const toggle = document.createElement('button');
                    toggle.className = 'queue-toggle-btn';
                    toggle.type = 'button';
                    toggle.textContent = 'Queue';
                    els.uploadSummary.appendChild(toggle);
                    const toggleQueue = () => {
                        const isOpen = document.body.classList.toggle('mobile-queue-open');
                        els.uploadSummary.setAttribute('aria-expanded', String(isOpen));
                    };
                    els.uploadSummary.addEventListener('click', toggleQueue);
                    els.uploadSummary.addEventListener('keydown', (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            toggleQueue();
                        }
                    });
                }
            }

            function scrollUploadIntoView(openPicker = false) {
                closeSidebar();
                els.uploadArea?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                if (openPicker) {
                    window.setTimeout(() => els.fileInput?.click(), 260);
                }
            }

            function safeDashboardAction(action, fallbackMessage) {
                if (Resilience?.safeAsync) {
                    return Resilience.safeAsync(action, {
                        fallbackMessage,
                        context: 'dashboard'
                    });
                }
                return action();
            }

            function logout() {
                Auth.logout();
                window.location.href = 'login.html';
            }

            function applyStoredSidebarState() {
                if (isMobileDashboard()) {
                    localStorage.removeItem(SIDEBAR_STORAGE_KEY);
                    document.body.classList.remove('sidebar-collapsed');
                    closeSidebar();
                    updateSidebarControls();
                    return;
                }
                const collapsed = localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
                document.body.classList.toggle('sidebar-collapsed', collapsed);
                updateSidebarControls();
            }

            function toggleSidebarCollapse() {
                const collapsed = !document.body.classList.contains('sidebar-collapsed');
                document.body.classList.toggle('sidebar-collapsed', collapsed);
                localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
                updateSidebarControls();
            }

            function toggleMobileSidebar() {
                const isOpen = !document.body.classList.contains('drawer-open');
                document.body.classList.toggle('drawer-open', isOpen);
                document.body.classList.toggle('sidebar-open', isOpen);
                document.body.classList.toggle('dashboard-sidebar-open', isOpen);
                document.body.classList.toggle('mobile-sidebar-closed', !isOpen);
                els.mobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
                els.mobileMenuBtn.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
                document.documentElement.classList.toggle('mobile-scroll-lock', isOpen);
                document.body.style.overflow = isOpen ? 'hidden' : '';
                document.body.style.touchAction = isOpen ? 'none' : '';
            }

            function closeSidebar() {
                document.body.classList.remove('drawer-open');
                document.body.classList.remove('sidebar-open');
                document.body.classList.remove('dashboard-sidebar-open');
                document.body.classList.add('mobile-sidebar-closed');
                els.mobileMenuBtn.setAttribute('aria-expanded', 'false');
                els.mobileMenuBtn.setAttribute('aria-label', 'Open navigation');
                document.documentElement.classList.remove('mobile-scroll-lock');
                document.body.style.overflow = '';
                document.body.style.touchAction = '';
            }

            function resetMobileSidebarState() {
                if (!isMobileDashboard()) return;
                localStorage.removeItem(SIDEBAR_STORAGE_KEY);
                document.body.classList.remove('drawer-open', 'sidebar-open', 'dashboard-sidebar-open', 'sidebar-collapsed');
                document.body.classList.add('mobile-sidebar-closed');
                document.documentElement.classList.remove('mobile-scroll-lock');
                document.body.style.overflow = '';
                document.body.style.touchAction = '';
                els.mobileMenuBtn?.setAttribute('aria-expanded', 'false');
                els.mobileMenuBtn?.setAttribute('aria-label', 'Open navigation');
                updateSidebarControls();
            }

            function handleViewportChange() {
                if (isMobileDashboard()) {
                    resetMobileSidebarState();
                    return;
                }
                document.body.classList.remove('mobile-sidebar-closed', 'drawer-open');
                document.documentElement.classList.remove('mobile-scroll-lock');
                document.body.style.overflow = '';
                document.body.style.touchAction = '';
                applyStoredSidebarState();
            }

            function isMobileDashboard() {
                return window.matchMedia('(max-width: 767px)').matches;
            }

            function updateSidebarControls() {
                const collapsed = document.body.classList.contains('sidebar-collapsed');
                els.sidebarCollapseBtn.setAttribute('aria-expanded', String(!collapsed));
                els.sidebarCollapseBtn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
                els.sidebarCollapseBtn.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
            }

            function getUserInitials(username) {
                const cleaned = String(username || 'User').trim();
                if (!cleaned) return 'U';
                const parts = cleaned.split(/[\s._@-]+/).filter(Boolean);
                if (parts.length > 1) {
                    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
                }
                return cleaned.slice(0, 2).toUpperCase();
            }

            function initCustomSelects() {
                document.querySelectorAll('.custom-select').forEach((select) => {
                    const trigger = select.querySelector('.custom-select-trigger');
                    const options = Array.from(select.querySelectorAll('.custom-select-option'));
                    if (!trigger || options.length === 0) return;

                    trigger.addEventListener('click', (event) => {
                        event.stopPropagation();
                        toggleCustomSelect(select);
                    });

                    trigger.addEventListener('keydown', (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            openCustomSelect(select);
                            focusCustomOption(select, getActiveCustomOptionIndex(select));
                        }
                        if (event.key === 'ArrowDown') {
                            event.preventDefault();
                            openCustomSelect(select);
                            focusCustomOption(select, getActiveCustomOptionIndex(select));
                        }
                        if (event.key === 'ArrowUp') {
                            event.preventDefault();
                            openCustomSelect(select);
                            focusCustomOption(select, Math.max(0, getActiveCustomOptionIndex(select) - 1));
                        }
                    });

                    options.forEach((option, index) => {
                        option.addEventListener('click', (event) => {
                            event.stopPropagation();
                            setCustomSelectValue(select, option.dataset.value || '', { emit: true });
                            closeCustomSelect(select);
                            trigger.focus();
                        });

                        option.addEventListener('keydown', (event) => {
                            if (event.key === 'ArrowDown') {
                                event.preventDefault();
                                focusCustomOption(select, Math.min(options.length - 1, index + 1));
                            }
                            if (event.key === 'ArrowUp') {
                                event.preventDefault();
                                focusCustomOption(select, Math.max(0, index - 1));
                            }
                            if (event.key === 'Home') {
                                event.preventDefault();
                                focusCustomOption(select, 0);
                            }
                            if (event.key === 'End') {
                                event.preventDefault();
                                focusCustomOption(select, options.length - 1);
                            }
                            if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                setCustomSelectValue(select, option.dataset.value || '', { emit: true });
                                closeCustomSelect(select);
                                trigger.focus();
                            }
                            if (event.key === 'Escape') {
                                event.preventDefault();
                                closeCustomSelect(select);
                                trigger.focus();
                            }
                        });
                    });
                });

                document.addEventListener('click', (event) => {
                    if (!event.target.closest('.custom-select')) {
                        closeCustomSelects();
                    }
                });
            }

            function toggleCustomSelect(select) {
                if (select.classList.contains('open')) {
                    closeCustomSelect(select);
                } else {
                    openCustomSelect(select);
                }
            }

            function openCustomSelect(select) {
                closeCustomSelects(select);
                select.classList.add('open');
                select.querySelector('.custom-select-trigger')?.setAttribute('aria-expanded', 'true');
            }

            function closeCustomSelect(select) {
                select.classList.remove('open');
                select.querySelector('.custom-select-trigger')?.setAttribute('aria-expanded', 'false');
            }

            function closeCustomSelects(except = null) {
                document.querySelectorAll('.custom-select.open').forEach((select) => {
                    if (select !== except) closeCustomSelect(select);
                });
            }

            function setCustomSelectValue(select, value, options = {}) {
                const selected = Array.from(select.querySelectorAll('.custom-select-option'))
                    .find((option) => option.dataset.value === value);
                if (!selected) return;

                select.dataset.value = value;
                select.dataset.label = selected.textContent.trim();
                select.querySelector('.custom-select-value').textContent = selected.textContent.trim();

                select.querySelectorAll('.custom-select-option').forEach((option) => {
                    const isActive = option === selected;
                    option.classList.toggle('active', isActive);
                    option.setAttribute('aria-selected', String(isActive));
                });

                if (options.emit) {
                    select.dispatchEvent(new Event('change', { bubbles: true }));
                }
            }

            function getCustomSelectValue(select) {
                return select?.dataset.value || '';
            }

            function getCustomSelectLabel(select) {
                return select?.dataset.label || select?.querySelector('.custom-select-value')?.textContent.trim() || '';
            }

            function getActiveCustomOptionIndex(select) {
                const options = Array.from(select.querySelectorAll('.custom-select-option'));
                const activeIndex = options.findIndex((option) => option.classList.contains('active'));
                return activeIndex >= 0 ? activeIndex : 0;
            }

            function focusCustomOption(select, index) {
                const options = Array.from(select.querySelectorAll('.custom-select-option'));
                options[index]?.focus();
            }

            function handleButtonRipple(event) {
                const target = event.target.closest('.btn, .action-btn, .queue-action, .segment, .mobile-menu-btn');
                if (!target || target.disabled) return;
                const rect = target.getBoundingClientRect();
                const dot = document.createElement('span');
                dot.className = 'ripple-dot';
                dot.style.left = `${event.clientX - rect.left}px`;
                dot.style.top = `${event.clientY - rect.top}px`;
                target.appendChild(dot);
                setTimeout(() => dot.remove(), 650);
            }

            function handleReconnect() {
                if (state.isLoading) return;
                if (state.files.length === 0 || els.filesContent.querySelector('[data-recovery-action="retry-files"]')) {
                    loadFiles({ notify: true });
                }
            }

            async function loadFiles(options = {}) {
                state.isLoading = true;
                renderLoading();

                try {
                    const filesResponse = await API.get('/files');
                    const data = await parseResponse(filesResponse);

                    if (!filesResponse.ok) {
                        throw new Error(data.detail || 'Failed to load files');
                    }

                    state.files = Array.isArray(data.files) ? data.files : [];
                    state.isLoading = false;
                    applyFilters();
                    if (options.notify) {
                        Notify.success('Files refreshed');
                    }
                } catch (error) {
                    state.isLoading = false;
                    const message = Resilience?.toUserMessage
                        ? Resilience.toUserMessage(error, 'Failed to load files')
                        : (error.message || 'Failed to load files');
                    window.NexShare?.logger?.error('File list load failed', { error });
                    renderError(message);
                }
            }

            function applyFilters() {
                const query = els.searchInput.value.trim().toLowerCase();
                const visibility = getCustomSelectValue(els.visibilityFilter);

                state.filteredFiles = state.files.filter((file) => {
                    const displayName = getDisplayName(file).toLowerCase();
                    const matchesSearch = !query || displayName.includes(query);
                    const matchesVisibility = visibility === 'all' || file.visibility === visibility;
                    return matchesSearch && matchesVisibility;
                });

                renderStats();
                renderFiles();
            }

            function renderStats() {
                const totalSize = state.files.reduce((sum, file) => sum + Number(file.size || 0), 0);
                const privateCount = state.files.filter((file) => file.visibility === 'private').length;
                const publicCount = state.files.filter((file) => file.visibility === 'public').length;

                els.totalFiles.textContent = state.files.length;
                els.visibleFilesNote.textContent = `${state.filteredFiles.length} visible now`;
                els.totalStorage.textContent = formatBytes(totalSize);
                els.privateFiles.textContent = privateCount;
                els.publicFilesNote.textContent = `${publicCount} public files`;
                els.filesCount.textContent = `${state.filteredFiles.length} file${state.filteredFiles.length === 1 ? '' : 's'}`;
            }

            function renderLoading() {
                els.filesContent.innerHTML = `
                    <div class="skeleton-grid" aria-label="Loading files">
                        <div class="skeleton-card"></div>
                        <div class="skeleton-card"></div>
                        <div class="skeleton-card"></div>
                    </div>
                `;
            }

            function renderError(message) {
                els.filesContent.innerHTML = `
                    <div class="empty-state">
                        <div class="empty-inner">
                            <div class="empty-mark">!</div>
                            <div class="empty-title">Unable to load files</div>
                            <div>${escapeHtml(message)}</div>
                            <button class="btn btn-primary" type="button" data-recovery-action="retry-files">Retry loading</button>
                        </div>
                    </div>
                `;
            }

            function handleFilesContentClick(event) {
                const recoveryButton = event.target.closest('[data-recovery-action="retry-files"]');
                if (recoveryButton) {
                    loadFiles({ notify: true });
                    return;
                }

                handleFileAction(event);
            }

            function renderFiles() {
                if (state.isLoading) {
                    renderLoading();
                    return;
                }

                if (state.files.length === 0) {
                    renderEmpty('No files yet', 'Upload files to start building your NexShare library.');
                    return;
                }

                if (state.filteredFiles.length === 0) {
                    renderEmpty('No matching files', 'Adjust your search or visibility filter.');
                    return;
                }

                els.filesContent.innerHTML = `
                    <div class="files-grid">
                        ${state.filteredFiles.map(renderFileCard).join('')}
                    </div>
                `;
            }

            function renderEmpty(title, text) {
                els.filesContent.innerHTML = `
                    <div class="empty-state">
                        <div class="empty-inner">
                            <div class="empty-mark">0</div>
                            <div class="empty-title">${escapeHtml(title)}</div>
                            <div>${escapeHtml(text)}</div>
                        </div>
                    </div>
                `;
            }

            function renderFileCard(file) {
                const displayName = getDisplayName(file);
                const extension = getExtension(displayName);
                const visibility = file.visibility === 'private' ? 'private' : 'public';
                const uploadedAt = formatDate(file.created_at);
                const previewType = getPreviewType(displayName);

                return `
                    <article class="file-card" data-filename="${escapeAttribute(file.filename)}">
                        ${renderFileVisual(file, previewType, extension)}
                        <div class="file-card-top">
                            <div class="file-type-icon">${escapeHtml(extension || 'FILE')}</div>
                            <div class="file-card-main">
                                <div class="file-name">${escapeHtml(displayName)}</div>
                                <div class="file-owner">Owner: ${escapeHtml(file.owner || 'unknown')}</div>
                            </div>
                        </div>
                        <div class="badge-row">
                            <span class="badge badge-${visibility}">${visibility}</span>
                            <span class="badge badge-neutral">${escapeHtml(formatBytes(Number(file.size || 0)))}</span>
                            <span class="badge badge-neutral">${escapeHtml(uploadedAt)}</span>
                        </div>
                        <div class="file-actions">
                            <button class="action-btn" type="button" data-action="preview" data-filename="${escapeAttribute(file.filename)}">Preview</button>
                            <button class="action-btn" type="button" data-action="download" data-filename="${escapeAttribute(file.filename)}">Download</button>
                            <button class="action-btn action-share" type="button" data-action="share" data-filename="${escapeAttribute(file.filename)}">Share</button>
                            <button class="action-btn" type="button" data-action="rename" data-filename="${escapeAttribute(file.filename)}">Rename</button>
                            <button class="action-btn action-danger" type="button" data-action="delete" data-filename="${escapeAttribute(file.filename)}">Delete</button>
                        </div>
                    </article>
                `;
            }

            function renderFileVisual(file, previewType, extension) {
                const displayName = escapeAttribute(getDisplayName(file));
                const url = escapeAttribute(file.preview_url || '');
                const label = getFileTypeLabel(previewType.kind, extension);

                if (previewType.kind === 'image' && url) {
                    return `
                        <div class="file-visual">
                            <img src="${url}" alt="${displayName}" loading="lazy">
                            <div class="file-visual-overlay"><span>${escapeHtml(label)}</span><span>Zoom preview</span></div>
                        </div>
                    `;
                }

                if (previewType.kind === 'video') {
                    return `
                        <div class="file-visual">
                            ${url ? `<video src="${url}" muted preload="metadata"></video>` : ''}
                            <div class="play-orb">▶</div>
                            <div class="file-visual-overlay"><span>${escapeHtml(label)}</span><span>Video</span></div>
                        </div>
                    `;
                }

                if (previewType.kind === 'audio') {
                    return `
                        <div class="file-visual">
                            <div class="waveform" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
                            <div class="file-visual-overlay"><span>${escapeHtml(label)}</span><span>Audio</span></div>
                        </div>
                    `;
                }

                if (previewType.kind === 'pdf') {
                    return `
                        <div class="file-visual">
                            <div class="pdf-sheet">PDF</div>
                            <div class="file-visual-overlay"><span>${escapeHtml(label)}</span><span>Document</span></div>
                        </div>
                    `;
                }

                if (previewType.kind === 'text') {
                    return `
                        <div class="file-visual">
                            <div class="text-sheet"><span></span><span></span><span></span><span></span></div>
                            <div class="file-visual-overlay"><span>${escapeHtml(label)}</span><span>Text preview</span></div>
                        </div>
                    `;
                }

                if (['ZIP', 'RAR', '7Z'].includes(String(extension || '').toUpperCase())) {
                    return `
                        <div class="file-visual">
                            <div class="file-visual-symbol">ZIP</div>
                            <div class="file-visual-overlay"><span>Archive</span><span>Download</span></div>
                        </div>
                    `;
                }

                return `
                    <div class="file-visual">
                        <div class="file-visual-symbol">${escapeHtml(extension || 'FILE')}</div>
                        <div class="file-visual-overlay"><span>${escapeHtml(label)}</span><span>Secure file</span></div>
                    </div>
                `;
            }

            function getFileTypeLabel(kind, extension) {
                if (kind === 'image') return 'Image';
                if (kind === 'video') return 'Video';
                if (kind === 'audio') return 'Audio';
                if (kind === 'pdf') return 'PDF';
                if (kind === 'text') return 'Text';
                return extension || 'File';
            }

            function handleFileAction(event) {
                const button = event.target.closest('[data-action]');
                if (!button) return;

                const filename = button.dataset.filename;
                const file = state.files.find((item) => item.filename === filename);
                if (!file) {
                    Notify.error('File details are no longer available');
                    return;
                }

                if (button.dataset.action === 'preview') previewFile(file);
                if (button.dataset.action === 'download') downloadFile(file);
                if (button.dataset.action === 'share') openShareModal(file);
                if (button.dataset.action === 'rename') openRenameModal(file);
                if (button.dataset.action === 'delete') deleteFile(file);
            }

            function openAppModal(options = {}) {
                state.modalLastFocus = document.activeElement;
                state.modalOptions = {
                    type: 'confirm',
                    title: 'Confirm action',
                    message: '',
                    kicker: 'NexShare',
                    confirmText: 'Continue',
                    cancelText: 'Cancel',
                    required: false,
                    inputLabel: '',
                    defaultValue: '',
                    danger: false,
                    ...options
                };

                els.appModalKicker.textContent = state.modalOptions.kicker;
                els.appModalTitle.textContent = state.modalOptions.title;
                els.appModalText.textContent = state.modalOptions.message;
                els.appModalCancelBtn.textContent = state.modalOptions.cancelText;
                els.appModalConfirmBtn.textContent = state.modalOptions.confirmText;
                els.appModalCancelBtn.style.display = state.modalOptions.type === 'message' ? 'none' : '';
                els.appModalConfirmBtn.classList.toggle('btn-danger', Boolean(state.modalOptions.danger));
                els.appModalConfirmBtn.classList.toggle('btn-primary', !state.modalOptions.danger);
                setAppModalError('');
                renderAppModalBody();

                els.appModal.classList.add('show');
                els.appModal.setAttribute('aria-hidden', 'false');

                return new Promise((resolve) => {
                    state.modalResolve = resolve;
                    setTimeout(() => {
                        const focusTarget = els.appModal.querySelector('#appModalInput, #appModalConfirmBtn');
                        (focusTarget || els.appModalConfirmBtn).focus();
                    }, 0);
                });
            }

            function renderAppModalBody() {
                if (state.modalOptions.type === 'prompt') {
                    els.appModalBody.innerHTML = `
                        <div class="modal-input-wrap">
                            <label class="modal-label" for="appModalInput">${escapeHtml(state.modalOptions.inputLabel || 'Name')}</label>
                            <input class="field" id="appModalInput" type="text" autocomplete="off" value="${escapeAttribute(state.modalOptions.defaultValue || '')}">
                        </div>
                    `;
                    return;
                }

                els.appModalBody.innerHTML = '';
            }

            function setAppModalError(message) {
                els.appModalError.textContent = message || '';
                els.appModalError.classList.toggle('show', Boolean(message));
            }

            function confirmAppModal() {
                if (!state.modalResolve || !state.modalOptions) return;

                if (state.modalOptions.type === 'prompt') {
                    const input = els.appModal.querySelector('#appModalInput');
                    const value = (input?.value || '').trim();
                    if (state.modalOptions.required && !value) {
                        setAppModalError('This field is required.');
                        input?.focus();
                        return;
                    }
                    closeAppModal(value);
                    return;
                }

                closeAppModal(true);
            }

            function closeAppModal(result) {
                if (!state.modalResolve) return;
                const resolve = state.modalResolve;
                state.modalResolve = null;
                state.modalOptions = null;
                els.appModal.classList.remove('show');
                els.appModal.setAttribute('aria-hidden', 'true');
                els.appModalBody.innerHTML = '';
                setAppModalError('');
                if (state.modalLastFocus && typeof state.modalLastFocus.focus === 'function') {
                    state.modalLastFocus.focus();
                }
                resolve(result);
            }

            function trapAppModalFocus(event) {
                const focusable = Array.from(els.appModal.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])'))
                    .filter((element) => !element.disabled && element.offsetParent !== null);
                if (focusable.length === 0) return;
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }

            function validateFile(file) {
                return Uploads.validateFile(file, getExtension);
            }

            function addFilesToQueue(fileList) {
                const incomingFiles = Array.from(fileList || []);
                let added = 0;

                incomingFiles.forEach((file) => {
                    const validation = validateFile(file);
                    if (!validation.valid) {
                        Notify.error(`${file.name || 'File'}: ${validation.message}`);
                        return;
                    }

                    state.uploadQueue.push(Uploads.createQueueItem(file, state.uploadVisibility, `upload-${Date.now()}-${state.queueId++}`));
                    added += 1;
                });

                if (added > 0) {
                    Notify.success(`${added} file${added === 1 ? '' : 's'} added to queue`);
                    renderUploadQueue();
                }
            }

            function renderUploadQueue() {
                const totalSize = state.uploadQueue.reduce((sum, item) => sum + item.file.size, 0);
                const activeCount = state.uploadQueue.filter((item) => ['queued', 'uploading'].includes(item.status)).length;
                const doneCount = state.uploadQueue.filter((item) => item.status === 'success').length;
                const failedCount = state.uploadQueue.filter((item) => item.status === 'failed').length;
                const isUploading = state.uploadQueue.some((item) => item.status === 'uploading');

                els.queueSummary.textContent = state.uploadQueue.length
                    ? `${state.uploadQueue.length} queued | ${doneCount} done | ${failedCount} failed`
                    : 'No files queued';
                els.queueTotalSize.textContent = formatBytes(totalSize);
                els.uploadBtn.disabled = activeCount === 0 || isUploading;
                els.uploadBtn.textContent = isUploading ? 'Uploading...' : 'Upload queue';

                if (state.uploadQueue.length === 0) {
                    els.uploadQueue.innerHTML = `
                        <div class="queue-empty">
                            <div>
                                <div class="queue-empty-mark">+</div>
                                <div class="empty-title">Queue is empty</div>
                                <div class="empty-text">Add files with drag and drop or browse from your device.</div>
                            </div>
                        </div>
                    `;
                    return;
                }

                els.uploadQueue.innerHTML = state.uploadQueue.map(renderQueueItem).join('');
            }

            function renderQueueItem(item) {
                const extension = getExtension(item.file.name) || 'FILE';
                const statusLabel = getQueueStatusLabel(item);
                const statusClass = item.status === 'uploading' || item.status === 'success' || item.status === 'failed'
                    ? item.status
                    : '';
                const progress = Math.max(0, Math.min(100, item.progress));
                const percent = Math.round(progress);
                const speed = item.speed || (item.status === 'uploading' ? 'Calculating...' : '-');
                const detailParts = [
                    formatBytes(item.file.size),
                    item.visibility,
                    item.error ? item.error : null
                ].filter(Boolean);

                return `
                    <article class="queue-item ${escapeAttribute(item.status)}" data-upload-id="${escapeAttribute(item.id)}">
                        <div class="queue-top">
                            <div class="selected-icon queue-file-icon">${escapeHtml(extension)}</div>
                            <div class="queue-meta">
                                <div class="queue-name" title="${escapeAttribute(item.file.name)}">${escapeHtml(item.file.name)}</div>
                                <div class="queue-detail">${escapeHtml(detailParts.join(' | '))}</div>
                            </div>
                            <div class="queue-status ${escapeAttribute(statusClass)}" aria-label="Upload status ${escapeAttribute(statusLabel)}">
                                ${item.status === 'uploading' ? '<span class="mini-spinner" aria-hidden="true"></span>' : ''}
                                <span>${escapeHtml(statusLabel)}</span>
                            </div>
                        </div>
                        <div class="queue-metrics">
                            <span>${escapeHtml(formatBytes(item.file.size))}</span>
                            <span>${escapeHtml(speed)}</span>
                            <strong>${percent}%</strong>
                        </div>
                        <div class="queue-progress-row">
                            <div class="progress-track">
                                <div class="progress-fill" style="width: ${progress}%"></div>
                            </div>
                            <div class="queue-progress-meta">
                                <span>${escapeHtml(item.statusText || statusLabel)}</span>
                                <span>${percent}%</span>
                            </div>
                        </div>
                        <div class="queue-actions">
                            ${renderQueueActions(item)}
                        </div>
                    </article>
                `;
            }

            function renderQueueActions(item) {
                if (item.status === 'uploading') {
                    return `<button class="queue-action danger" type="button" data-queue-action="cancel" data-upload-id="${escapeAttribute(item.id)}">Cancel</button>`;
                }

                if (item.status === 'failed' || item.status === 'cancelled') {
                    return `
                        <button class="queue-action" type="button" data-queue-action="retry" data-upload-id="${escapeAttribute(item.id)}">Retry</button>
                        <button class="queue-action danger" type="button" data-queue-action="remove" data-upload-id="${escapeAttribute(item.id)}">Remove</button>
                    `;
                }

                if (item.status === 'success') {
                    return `<button class="queue-action" type="button" data-queue-action="remove" data-upload-id="${escapeAttribute(item.id)}">Clear</button>`;
                }

                return `<button class="queue-action danger" type="button" data-queue-action="remove" data-upload-id="${escapeAttribute(item.id)}">Remove</button>`;
            }

            function getQueueStatusLabel(item) {
                if (item.status === 'queued') return 'Queued';
                if (item.status === 'uploading') return 'Uploading';
                if (item.status === 'success') return 'Done';
                if (item.status === 'failed') return 'Failed';
                if (item.status === 'cancelled') return 'Cancelled';
                return 'Ready';
            }

            function handleQueueAction(event) {
                const button = event.target.closest('[data-queue-action]');
                if (!button) return;

                const item = state.uploadQueue.find((queueItem) => queueItem.id === button.dataset.uploadId);
                if (!item) return;

                if (button.dataset.queueAction === 'cancel') {
                    cancelQueuedUpload(item);
                }

                if (button.dataset.queueAction === 'retry') {
                    retryQueuedUpload(item);
                }

                if (button.dataset.queueAction === 'remove') {
                    removeQueuedUpload(item);
                }
            }

            function removeQueuedUpload(item) {
                if (item.status === 'uploading') {
                    cancelQueuedUpload(item);
                }
                state.uploadQueue = state.uploadQueue.filter((queueItem) => queueItem.id !== item.id);
                renderUploadQueue();
            }

            function cancelQueuedUpload(item) {
                if (item.xhr) {
                    item.xhr.abort();
                } else {
                    item.status = 'cancelled';
                    item.statusText = 'Upload cancelled';
                    item.progress = 0;
                    renderUploadQueue();
                }
            }

            function retryQueuedUpload(item) {
                item.status = 'queued';
                item.statusText = 'Ready';
                item.progress = 0;
                item.speed = '';
                item.error = '';
                item.xhr = null;
                renderUploadQueue();
                uploadQueueItem(item).then(async (success) => {
                    if (success) {
                        Notify.success('File uploaded');
                        await loadFiles();
                    }
                });
            }

            async function startQueuedUploads() {
                const queuedItems = state.uploadQueue.filter((item) => item.status === 'queued');
                if (queuedItems.length === 0) {
                    Notify.warning('Add files before uploading');
                    return;
                }

                for (const item of queuedItems) {
                    await uploadQueueItem(item);
                }

                const successCount = queuedItems.filter((item) => item.status === 'success').length;
                const failedCount = queuedItems.filter((item) => item.status === 'failed' || item.status === 'cancelled').length;

                if (successCount > 0) {
                    Notify.success(`${successCount} file${successCount === 1 ? '' : 's'} uploaded`);
                    await loadFiles();
                }

                if (failedCount > 0) {
                    Notify.error(`${failedCount} upload${failedCount === 1 ? '' : 's'} need attention`);
                }

                renderUploadQueue();
            }

            function uploadQueueItem(item) {
                return new Promise((resolve) => {
                    const validation = validateFile(item.file);
                    if (!validation.valid) {
                        item.status = 'failed';
                        item.error = validation.message;
                        item.statusText = validation.message;
                        renderUploadQueue();
                        resolve(false);
                        return;
                    }

                    const xhr = new XMLHttpRequest();
                    const uploadUrl = `${API.getBaseUrl ? API.getBaseUrl() : API_BASE}/files/upload`;
                    const formData = new FormData();
                    formData.append('file', item.file);
                    formData.append('visibility', item.visibility);
                    let lastLoaded = 0;
                    let lastTime = Date.now();

                    item.xhr = xhr;
                    item.status = 'uploading';
                    item.statusText = 'Starting upload';
                    item.error = '';
                    item.progress = 0;
                    renderUploadQueue();

                    xhr.upload.addEventListener('progress', (event) => {
                        if (!event.lengthComputable) {
                            item.statusText = 'Uploading...';
                            renderUploadQueue();
                            return;
                        }

                        const now = Date.now();
                        const elapsed = Math.max((now - lastTime) / 1000, 0.1);
                        const bytesPerSecond = Math.max((event.loaded - lastLoaded) / elapsed, 0);
                        lastLoaded = event.loaded;
                        lastTime = now;
                        item.speed = `${formatBytes(bytesPerSecond)}/s`;
                        item.progress = Math.round((event.loaded / event.total) * 100);
                        item.statusText = `${formatBytes(event.loaded)} of ${formatBytes(event.total)}`;
                        renderUploadQueue();
                    });

                    xhr.addEventListener('load', () => {
                        item.xhr = null;
                        const data = parseXhrJson(xhr);

                        if (xhr.status >= 200 && xhr.status < 300) {
                            item.status = 'success';
                            item.progress = 100;
                            item.statusText = 'Upload complete';
                            renderUploadQueue();
                            resolve(true);
                            return;
                        }

                        if (xhr.status === 401) {
                            Auth.logout();
                            window.location.href = 'login.html';
                            resolve(false);
                            return;
                        }

                        item.status = 'failed';
                        item.progress = Math.max(item.progress, 0);
                        item.error = data.detail || data.message || `Upload failed (${xhr.status})`;
                        item.statusText = item.error;
                        renderUploadQueue();
                        resolve(false);
                    });

                    xhr.addEventListener('error', () => {
                        item.xhr = null;
                        item.status = 'failed';
                        item.error = Resilience?.toUserMessage
                            ? Resilience.toUserMessage(new Error('Cannot connect to server'))
                            : 'Cannot connect to server';
                        item.statusText = item.error;
                        renderUploadQueue();
                        Resilience?.reportNetworkFailure?.(new Error('Cannot connect to server'), { action: 'upload file', filename: item.file.name });
                        resolve(false);
                    });

                    xhr.addEventListener('timeout', () => {
                        item.xhr = null;
                        item.status = 'failed';
                        item.error = Resilience?.toUserMessage
                            ? Resilience.toUserMessage(new Error('NexShare API request timed out. Please retry.'))
                            : 'Upload timed out';
                        item.statusText = item.error;
                        renderUploadQueue();
                        window.NexShare?.logger?.warn?.('Upload timed out without marking API offline', { action: 'upload file', filename: item.file.name, uploadUrl });
                        resolve(false);
                    });

                    xhr.addEventListener('abort', () => {
                        item.xhr = null;
                        item.status = 'cancelled';
                        item.error = '';
                        item.statusText = 'Upload cancelled';
                        item.progress = 0;
                        renderUploadQueue();
                        resolve(false);
                    });

                    xhr.timeout = 60000;
                    console.log('[NexShare upload] Upload URL:', uploadUrl);
                    xhr.open('POST', uploadUrl);
                    Object.entries(API.getHeaders()).forEach(([key, value]) => {
                        xhr.setRequestHeader(key, value);
                    });
                    xhr.send(formData);
                });
            }

            function parseXhrJson(xhr) {
                try {
                    return JSON.parse(xhr.responseText || '{}');
                } catch (error) {
                    return {};
                }
            }

            function setUploadVisibility(visibility) {
                state.uploadVisibility = visibility === 'private' ? 'private' : 'public';
                updateVisibilityUI();
            }

            function updateVisibilityUI() {
                els.privateBtn.classList.toggle('active', state.uploadVisibility === 'private');
                els.publicBtn.classList.toggle('active', state.uploadVisibility === 'public');
                els.visibilityStatus.textContent = state.uploadVisibility === 'private'
                    ? 'Private files are visible only to you and admins.'
                    : 'Public files are visible to signed-in users.';
            }

            function previewFile(file) {
                if (!file.preview_url) {
                    openPreviewModal(file, {
                        fallbackMessage: 'Preview link is unavailable. Refresh files and try again.'
                    });
                    return;
                }

                openPreviewModal(file);
            }

            function openPreviewModal(file, options = {}) {
                state.previewTarget = file;
                state.previewZoom = 1;
                const displayName = getDisplayName(file);
                const extension = getExtension(displayName);
                const previewType = getPreviewType(displayName);

                els.previewTitle.textContent = displayName;
                els.previewFileIcon.textContent = getFileTypeLabel(previewType.kind, extension).slice(0, 4).toUpperCase();
                els.previewMeta.textContent = `${formatBytes(Number(file.size || 0))} | ${previewType.label} | ${formatDate(file.created_at)} | ${file.owner || 'unknown'}`;
                els.previewInfo.innerHTML = `
                    <div class="preview-info-item">
                        <div class="preview-info-label">Size</div>
                        <div class="preview-info-value">${escapeHtml(formatBytes(Number(file.size || 0)))}</div>
                    </div>
                    <div class="preview-info-item">
                        <div class="preview-info-label">Type</div>
                        <div class="preview-info-value">${escapeHtml(previewType.label)}</div>
                    </div>
                    <div class="preview-info-item">
                        <div class="preview-info-label">Uploaded</div>
                        <div class="preview-info-value">${escapeHtml(formatDate(file.created_at))}</div>
                    </div>
                    <div class="preview-info-item">
                        <div class="preview-info-label">Owner</div>
                        <div class="preview-info-value">${escapeHtml(file.owner || 'unknown')}</div>
                    </div>
                `;
                if (options.fallbackMessage || !file.preview_url) {
                    els.previewBody.innerHTML = renderPreviewFallback(extension, options.fallbackMessage || 'Preview is not available for this file right now.');
                } else if (previewType.kind === 'text') {
                    els.previewBody.innerHTML = renderTextLoading();
                    loadTextPreview(file);
                } else {
                    els.previewBody.innerHTML = renderPreviewContent(file, previewType, extension);
                }
                els.previewModal.classList.add('show');
                els.previewModal.setAttribute('aria-hidden', 'false');
            }

            function closePreviewModal() {
                state.previewTarget = null;
                state.previewZoom = 1;
                els.previewBody.innerHTML = '';
                els.previewInfo.innerHTML = '';
                els.previewModal.classList.remove('show');
                els.previewModal.setAttribute('aria-hidden', 'true');
            }

            function handlePreviewBodyAction(event) {
                const zoomButton = event.target.closest('[data-preview-zoom]');
                if (zoomButton) {
                    const action = zoomButton.dataset.previewZoom;
                    if (action === 'in') state.previewZoom = Math.min(2.4, state.previewZoom + 0.2);
                    if (action === 'out') state.previewZoom = Math.max(0.6, state.previewZoom - 0.2);
                    if (action === 'reset') state.previewZoom = 1;
                    updatePreviewZoom();
                    return;
                }

                const fallbackButton = event.target.closest('[data-preview-fallback-action]');
                if (!fallbackButton || !state.previewTarget) return;
                if (fallbackButton.dataset.previewFallbackAction === 'download') {
                    downloadFile(state.previewTarget);
                }
                if (fallbackButton.dataset.previewFallbackAction === 'share') {
                    const file = state.previewTarget;
                    closePreviewModal();
                    openShareModal(file);
                }
            }

            function updatePreviewZoom() {
                const image = els.previewBody.querySelector('.preview-image');
                const resetButton = els.previewBody.querySelector('[data-preview-zoom="reset"]');
                if (!image) return;
                image.style.transform = `scale(${state.previewZoom})`;
                if (resetButton) {
                    resetButton.textContent = `${Math.round(state.previewZoom * 100)}%`;
                }
            }

            function renderPreviewContent(file, previewType, extension) {
                const url = escapeAttribute(file.preview_url || '');
                const displayName = escapeAttribute(getDisplayName(file));

                if (previewType.kind === 'image') {
                    return `
                        <div class="image-preview-shell">
                            <div class="preview-skeleton" aria-hidden="true"></div>
                            <img class="preview-image" src="${url}" alt="${displayName}" loading="lazy">
                            <div class="preview-zoom-controls" aria-label="Image zoom controls">
                                <button type="button" data-preview-zoom="out" aria-label="Zoom out">-</button>
                                <button type="button" data-preview-zoom="reset" aria-label="Reset zoom">100%</button>
                                <button type="button" data-preview-zoom="in" aria-label="Zoom in">+</button>
                            </div>
                        </div>
                    `;
                }

                if (previewType.kind === 'pdf') {
                    return `
                        <div class="pdf-preview-shell">
                            <div class="preview-skeleton" aria-hidden="true"></div>
                            <iframe src="${url}" title="${displayName}"></iframe>
                        </div>
                    `;
                }

                if (previewType.kind === 'video') {
                    return `
                        <div class="video-preview-shell">
                            <video src="${url}" controls playsinline preload="metadata"></video>
                        </div>
                    `;
                }

                if (previewType.kind === 'audio') {
                    return `
                        <div class="audio-preview-shell">
                            <div class="audio-orb" aria-hidden="true">AUD</div>
                            <div class="audio-waveform" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
                            <audio src="${url}" controls preload="metadata"></audio>
                        </div>
                    `;
                }

                if (previewType.kind === 'text') {
                    return renderTextLoading();
                }

                return `
                    ${renderPreviewFallback(extension, 'This file type can still be downloaded securely.')}
                `;
            }

            function renderPreviewFallback(extension, message) {
                return `
                    <div class="preview-fallback">
                        <div class="preview-fallback-icon">${escapeHtml(extension || 'FILE')}</div>
                        <div class="empty-title">Preview is not available</div>
                        <div class="empty-text">${escapeHtml(message || 'This file type can still be downloaded securely.')}</div>
                        <div class="preview-fallback-actions">
                            <button class="btn btn-primary" type="button" data-preview-fallback-action="download">Download file</button>
                            <button class="btn btn-ghost" type="button" data-preview-fallback-action="share">Share file</button>
                        </div>
                    </div>
                `;
            }

            function renderTextLoading() {
                return `
                    <div class="preview-loading">
                        <div class="preview-spinner"></div>
                        <div class="empty-title">Loading text preview</div>
                        <div class="empty-text">Fetching file content from the signed preview URL...</div>
                    </div>
                `;
            }

            async function loadTextPreview(file) {
                try {
                    const response = await fetch(file.preview_url);
                    if (!response.ok) {
                        throw new Error('Unable to fetch text preview');
                    }

                    const contentType = response.headers.get('content-type') || '';
                    const text = await response.text();

                    if (state.previewTarget !== file) return;

                    els.previewMeta.textContent = `${getPreviewType(getDisplayName(file), contentType).label} preview via temporary signed URL`;
                    els.previewBody.innerHTML = `
                        <div class="text-preview-shell">
                            <pre class="text-preview">${escapeHtml(text)}</pre>
                        </div>
                    `;
                } catch (error) {
                    if (state.previewTarget !== file) return;

                    window.NexShare?.logger?.error('Text preview failed', { error, file: getDisplayName(file) });
                    els.previewBody.innerHTML = renderPreviewFallback('!', Resilience?.toUserMessage
                        ? Resilience.toUserMessage(error, 'Could not load text content.')
                        : (error.message || 'Could not load text content.'));
                }
            }

            function getPreviewType(filename, mimeType = '') {
                return Previews.getPreviewType(filename, mimeType, getExtension);
            }

            function downloadFile(file) {
                if (!file.download_url) {
                    Notify.error('Download link is unavailable. Refresh files and try again.');
                    return;
                }

                const link = document.createElement('a');
                link.href = file.download_url;
                link.download = getDisplayName(file);
                link.rel = 'noopener';
                document.body.appendChild(link);
                link.click();
                link.remove();
                Notify.success('Download started');
            }

            function openRenameModal(file) {
                state.renameTarget = file;
                els.renameInput.value = getDisplayName(file);
                els.renameHelp.textContent = `Keep the .${getExtension(file.filename)} extension unchanged.`;
                els.renameModal.classList.add('show');
                els.renameModal.setAttribute('aria-hidden', 'false');
                setTimeout(() => {
                    els.renameInput.focus();
                    els.renameInput.select();
                }, 0);
            }

            function closeRenameModal() {
                state.renameTarget = null;
                els.renameModal.classList.remove('show');
                els.renameModal.setAttribute('aria-hidden', 'true');
                els.renameInput.value = '';
            }

            async function saveRename() {
                if (!state.renameTarget) return;

                const newName = els.renameInput.value.trim();
                const oldExtension = getExtension(state.renameTarget.filename).toLowerCase();
                const newExtension = getExtension(newName).toLowerCase();

                if (!newName) {
                    Notify.error('File name cannot be empty');
                    return;
                }

                if (newExtension !== oldExtension) {
                    Notify.error(`File extension must remain .${oldExtension}`);
                    return;
                }

                try {
                    els.renameSaveBtn.disabled = true;
                    const endpoint = `/files/${encodeURIComponent(state.renameTarget.filename)}/rename?new_name=${encodeURIComponent(newName)}`;
                    const response = await API.put(endpoint);
                    const data = await parseResponse(response);

                    if (!response.ok) {
                        throw new Error(data.detail || 'Rename failed');
                    }

                    Notify.success('File renamed');
                    closeRenameModal();
                    await loadFiles();
                } catch (error) {
                    Notify.error(error.message || 'Rename failed');
                } finally {
                    els.renameSaveBtn.disabled = false;
                }
            }

            function openShareModal(file) {
                state.shareTarget = file;
                state.shares = [];
                els.shareHelp.textContent = `Share ${getDisplayName(file)} with temporary secure links.`;
                setCustomSelectValue(els.shareExpiry, '60');
                els.shareRequireLogin.checked = false;
                els.shareAllowPublic.checked = true;
                syncShareOptions();
                updateSharePreview();
                els.shareModal.classList.add('show');
                els.shareModal.setAttribute('aria-hidden', 'false');
                loadShares();
            }

            function closeShareModal() {
                state.shareTarget = null;
                state.shares = [];
                els.shareModal.classList.remove('show');
                els.shareModal.setAttribute('aria-hidden', 'true');
            }

            function syncShareOptions() {
                if (els.shareRequireLogin.checked) {
                    els.shareAllowPublic.checked = false;
                    els.shareAllowPublic.disabled = true;
                } else {
                    els.shareAllowPublic.disabled = false;
                }
                updateSharePreview();
            }

            function updateSharePreview() {
                if (!state.shareTarget) return;
                const activeShare = state.shares.find((share) => !share.revoked && !share.expired);
                const expiryLabel = getCustomSelectLabel(els.shareExpiry);
                els.shareFileName.textContent = getDisplayName(state.shareTarget);
                els.shareFileSize.textContent = formatBytes(Number(state.shareTarget.size || 0));
                els.shareFileVisibility.textContent = state.shareTarget.visibility || 'public';
                els.shareFileOwner.textContent = state.shareTarget.owner || 'unknown';
                els.shareFileExpiry.textContent = activeShare ? formatDate(activeShare.expires_at) : (expiryLabel ? expiryLabel.replace('Expires in ', '') : '-');
                els.shareFileStatus.textContent = activeShare ? 'Active link available' : 'Ready to generate';
            }

            async function loadShares() {
                if (!state.shareTarget) return;

                els.shareList.innerHTML = '<div class="modal-text">Loading share links...</div>';

                try {
                    const response = await API.get(`/shares?filename=${encodeURIComponent(state.shareTarget.filename)}`);
                    const data = await parseResponse(response);

                    if (!response.ok) {
                        throw new Error(data.detail || 'Failed to load share links');
                    }

                    state.shares = Array.isArray(data.shares) ? data.shares : [];
                    updateSharePreview();
                    renderShares();
                } catch (error) {
                    els.shareList.innerHTML = `<div class="modal-text">${escapeHtml(error.message || 'Failed to load share links')}</div>`;
                }
            }

            async function createShare() {
                if (!state.shareTarget) return;

                try {
                    els.shareCreateBtn.disabled = true;
                    const response = await API.post('/shares', {
                        filename: state.shareTarget.filename,
                        expires_in_minutes: Number(getCustomSelectValue(els.shareExpiry)),
                        require_login: els.shareRequireLogin.checked,
                        allow_public: els.shareAllowPublic.checked
                    });
                    const data = await parseResponse(response);

                    if (!response.ok) {
                        throw new Error(data.detail || 'Failed to create share link');
                    }

                    Notify.success('Share link created');
                    els.shareCreateBtn.classList.add('copied');
                    setTimeout(() => els.shareCreateBtn.classList.remove('copied'), 800);
                    await loadShares();
                } catch (error) {
                    Notify.error(error.message || 'Failed to create share link');
                } finally {
                    els.shareCreateBtn.disabled = false;
                }
            }

            function renderShares() {
                if (state.shares.length === 0) {
                    els.shareList.innerHTML = '<div class="modal-text" style="padding: 0 22px 22px;">No active share links for this file.</div>';
                    return;
                }

                els.shareList.innerHTML = state.shares.map((share) => {
                    const accessLabel = share.require_login ? 'Login required' : 'Public link';
                    const statusLabel = share.revoked ? 'Revoked' : share.expired ? 'Expired' : `Expires ${formatDate(share.expires_at)}`;
                    const sharePageUrl = getSharePageUrl(share.share_token);
                    return `
                        <div class="share-item">
                            <div class="share-item-top">
                                <span>${escapeHtml(accessLabel)}</span>
                                <span>${escapeHtml(statusLabel)}</span>
                            </div>
                            <div class="share-url" title="${escapeAttribute(sharePageUrl)}">${escapeHtml(sharePageUrl)}</div>
                            <div class="file-actions">
                                <button class="action-btn action-share" type="button" data-share-action="copy" data-token="${escapeAttribute(share.share_token)}">Copy</button>
                                <button class="action-btn" type="button" data-share-action="open" data-token="${escapeAttribute(share.share_token)}">Open</button>
                                <button class="action-btn" type="button" data-share-action="regenerate" data-token="${escapeAttribute(share.share_token)}">Regenerate</button>
                                <button class="action-btn action-danger" type="button" data-share-action="revoke" data-token="${escapeAttribute(share.share_token)}" ${share.revoked ? 'disabled' : ''}>Revoke</button>
                            </div>
                        </div>
                    `;
                }).join('');
            }

            async function handleShareListAction(event) {
                const button = event.target.closest('[data-share-action]');
                if (!button) return;

                const share = state.shares.find((item) => item.share_token === button.dataset.token);
                if (!share) {
                    Notify.error('Share link is no longer available');
                    return;
                }

                if (button.dataset.shareAction === 'copy') {
                    await copyShareLink(getSharePageUrl(share.share_token));
                    button.classList.add('copied');
                    button.textContent = 'Copied';
                    setTimeout(() => {
                        button.classList.remove('copied');
                        button.textContent = 'Copy';
                    }, 900);
                }

                if (button.dataset.shareAction === 'open') {
                    window.open(getSharePageUrl(share.share_token), '_blank');
                }

                if (button.dataset.shareAction === 'revoke') {
                    await revokeShare(share.share_token);
                }

                if (button.dataset.shareAction === 'regenerate') {
                    await createShare();
                }
            }

            async function copyShareLink(url) {
                if (!url) {
                    Notify.error('Share link is unavailable');
                    return;
                }

                try {
                    if (navigator.clipboard && window.isSecureContext) {
                        await navigator.clipboard.writeText(url);
                    } else {
                        const input = document.createElement('input');
                        input.value = url;
                        document.body.appendChild(input);
                        input.select();
                        document.execCommand('copy');
                        input.remove();
                    }
                    Notify.success('Share link copied');
                } catch (error) {
                    Notify.error('Could not copy share link');
                }
            }

            async function revokeShare(shareToken) {
                const confirmed = await openAppModal({
                    type: 'confirm',
                    title: 'Revoke share link',
                    message: 'Revoke this share link? Anyone using it will lose access immediately.',
                    confirmText: 'Revoke link',
                    danger: true
                });
                if (!confirmed) return;

                try {
                    const response = await API.delete(`/shares/${encodeURIComponent(shareToken)}`);
                    const data = await parseResponse(response);

                    if (!response.ok) {
                        throw new Error(data.detail || 'Failed to revoke share link');
                    }

                    Notify.success('Share link revoked');
                    await loadShares();
                } catch (error) {
                    Notify.error(error.message || 'Failed to revoke share link');
                }
            }

            function getSharePageUrl(shareToken) {
                const url = new URL('share.html', window.location.href);
                url.searchParams.set('token', shareToken || '');
                return url.href;
            }

            async function deleteFile(file) {
                const confirmed = await openAppModal({
                    type: 'confirm',
                    title: 'Delete file',
                    message: `Delete "${getDisplayName(file)}"? This cannot be undone.`,
                    confirmText: 'Delete file',
                    danger: true
                });
                if (!confirmed) return;

                try {
                    const response = await API.delete(`/files/${encodeURIComponent(file.filename)}`);
                    const data = await parseResponse(response);

                    if (!response.ok) {
                        throw new Error(data.detail || 'Delete failed');
                    }

                    Notify.success('File deleted');
                    await loadFiles();
                } catch (error) {
                    Notify.error(error.message || 'Delete failed');
                }
            }

            async function parseResponse(response) {
                const contentType = response.headers.get('content-type') || '';
                if (contentType.includes('application/json')) {
                    return response.json();
                }
                return {};
            }

            function getDisplayName(file) {
                return file.original_name || file.filename || 'Untitled file';
            }

            function getExtension(filename) {
                const cleanName = String(filename || '');
                const lastSegment = cleanName.split(/[\\/]/).pop();
                const lastDot = lastSegment.lastIndexOf('.');
                if (lastDot < 0 || lastDot === lastSegment.length - 1) return '';
                return lastSegment.slice(lastDot + 1).toUpperCase();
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
        });
