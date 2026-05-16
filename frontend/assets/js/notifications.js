(() => {
    const Notify = {
        container: null,

        init() {
            if (!this.container) {
                this.container = document.createElement('div');
                this.container.id = 'notifications';
                this.container.className = 'notifications';
                document.body.appendChild(this.container);
            }
        },

        show(message, type = 'success', duration = 3000) {
            this.init();

            const toast = document.createElement('div');
            toast.className = 'toast toast-' + type;
            toast.textContent = message;
            this.container.appendChild(toast);

            requestAnimationFrame(() => toast.classList.add('show'));

            setTimeout(() => {
                toast.classList.remove('show');
                setTimeout(() => toast.remove(), 300);
            }, duration);
        },

        success(message) { this.show(message, 'success'); },
        error(message) { this.show(message, 'error'); },
        warning(message) { this.show(message, 'warning'); },
        info(message) { this.show(message, 'info'); }
    };

    window.Notify = Notify;
    window.NexShare = window.NexShare || {};
    window.NexShare.notifications = Notify;
})();
