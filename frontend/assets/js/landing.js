document.addEventListener('DOMContentLoaded', () => {
            const isLoggedIn = Boolean(window.Auth && Auth.isLoggedIn());
            document.querySelectorAll('.auth-logged-in').forEach((element) => {
                element.hidden = !isLoggedIn;
            });
            document.querySelectorAll('.auth-logged-out').forEach((element) => {
                element.hidden = isLoggedIn;
            });

            initReveal();
            initCounters();
            initShowcase();
            initFaq();
        });

        function initReveal() {
            const observer = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) entry.target.classList.add('visible');
                });
            }, { threshold: 0.16 });
            document.querySelectorAll('.reveal').forEach((item) => observer.observe(item));
        }

        function initCounters() {
            const counters = document.querySelectorAll('[data-count]');
            const observer = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                    if (!entry.isIntersecting || entry.target.dataset.done) return;
                    entry.target.dataset.done = 'true';
                    animateCounter(entry.target);
                });
            }, { threshold: 0.5 });
            counters.forEach((counter) => observer.observe(counter));
        }

        function animateCounter(counter) {
            const target = Number(counter.dataset.count || 0);
            const start = performance.now();
            const duration = 1200;
            function tick(now) {
                const progress = Math.min((now - start) / duration, 1);
                const eased = 1 - Math.pow(1 - progress, 3);
                counter.textContent = Math.round(target * eased).toLocaleString();
                if (progress < 1) requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
        }

        function initShowcase() {
            const cards = document.querySelectorAll('.flow-card');
            const visual = document.getElementById('flowVisual');
            const label = document.getElementById('flowLabel');
            cards.forEach((card) => {
                card.addEventListener('click', () => {
                    cards.forEach((item) => item.classList.remove('active'));
                    card.classList.add('active');
                    visual.textContent = card.dataset.flow;
                    label.textContent = card.textContent.trim().split('. ').pop();
                });
            });
        }

        function initFaq() {
            document.querySelectorAll('.faq-question').forEach((button) => {
                button.addEventListener('click', () => {
                    button.closest('.faq-item').classList.toggle('open');
                });
            });
        }
