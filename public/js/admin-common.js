/* ===== Admin Common JS Utilities ===== */

/* Toast Notification System */
const Toast = {
    container: null,
    init() {
        this.container = document.getElementById('toast-container');
        if (!this.container) {
            this.container = document.createElement('div');
            this.container.id = 'toast-container';
            this.container.className = 'toast-container';
            document.body.appendChild(this.container);
        }
    },

    show(message, type = 'info', duration = 3000) {
        this.init();
        const icons = { success: 'check', error: 'times', warning: 'exclamation', info: 'info-circle' };
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.style.position = 'relative';
        toast.style.overflow = 'hidden';
        toast.innerHTML = `
            <span class="toast-icon"><i class="fas fa-${icons[type] || icons.info}"></i></span>
            <span class="toast-message">${message}</span>
            <span class="toast-close" onclick="this.parentElement.remove()">&times;</span>
            <div class="toast-progress"></div>
        `;
        this.container.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('toast-exit');
            setTimeout(() => toast.remove(), 250);
        }, duration);
    },

    success(msg, dur) { this.show(msg, 'success', dur); },
    error(msg, dur) { this.show(msg, 'error', dur || 5000); },
    warning(msg, dur) { this.show(msg, 'warning', dur || 4000); },
    info(msg, dur) { this.show(msg, 'info', dur); }
};

/* Loading Overlay */
const Loading = {
    overlay: null,
    init() {
        if (this.overlay) return;
        this.overlay = document.createElement('div');
        this.overlay.className = 'loading-overlay';
        this.overlay.innerHTML = '<div class="loading-spinner"></div>';
        document.body.appendChild(this.overlay);
    },
    show() { this.init(); this.overlay.classList.add('active'); },
    hide() { this.overlay.classList.remove('active'); }
};

/* Custom Confirm Dialog */
const Confirm = {
    overlay: null,

    init() {
        if (this.overlay) return;
        this.overlay = document.createElement('div');
        this.overlay.className = 'confirm-overlay';
        this.overlay.innerHTML = `
            <div class="confirm-box">
                <div class="confirm-title"><i class="fas fa-exclamation-triangle"></i> <span id="confirm-title-text">确认操作</span></div>
                <div class="confirm-message" id="confirm-message"></div>
                <div class="confirm-actions">
                    <button class="confirm-btn confirm-btn-cancel" id="confirm-cancel-btn">取消</button>
                    <button class="confirm-btn confirm-btn-confirm" id="confirm-confirm-btn">确定</button>
                </div>
            </div>
        `;
        document.body.appendChild(this.overlay);

        document.getElementById('confirm-cancel-btn').addEventListener('click', () => {
            this.overlay.classList.remove('active');
            if (this._reject) this._reject(false);
        });
        document.getElementById('confirm-confirm-btn').addEventListener('click', () => {
            this.overlay.classList.remove('active');
            if (this._resolve) this._resolve(true);
        });
        this.overlay.addEventListener('click', (e) => {
            if (e.target === this.overlay) {
                this.overlay.classList.remove('active');
                if (this._reject) this._reject(false);
            }
        });
    },

    show(message, title = '确认操作', btnText = '确定', btnColor = '') {
        this.init();
        document.getElementById('confirm-title-text').textContent = title;
        document.getElementById('confirm-message').textContent = message;
        const confirmBtn = document.getElementById('confirm-confirm-btn');
        confirmBtn.textContent = btnText;
        confirmBtn.className = 'confirm-btn confirm-btn-confirm';
        if (btnColor) confirmBtn.classList.add('confirm-btn-' + btnColor);

        return new Promise((resolve, reject) => {
            this._resolve = resolve;
            this._reject = reject;
            this.overlay.classList.add('active');
        });
    },

    delete(message) {
        return this.show(message, '确认删除', '删除', '');
    }
};

/* Replace global alert with Toast */
window.alert = function (msg) {
    Toast.error(msg, 5000);
};

/* Replace global confirm with Confirm */
window.confirm = async function (msg) {
    return await Confirm.show(msg, '确认操作', '确定', '');
};
