/**
 * UI Module - DOM updates and skeleton overlay drawing
 */

const UI = {
    // Canvas contexts
    calibrationCanvas: null,
    calibrationCtx: null,
    coachingCanvas: null,
    coachingCtx: null,

    // UI state
    sessionStartTime: null,
    timerInterval: null,

    // Session stats
    stats: {
        totalFrames: 0,
        goodFrames: 0,
        alertCount: 0
    },

    /**
     * Initialize UI elements and canvases
     */
    init() {
        this.calibrationCanvas = document.getElementById('calibration-canvas');
        this.coachingCanvas = document.getElementById('coaching-canvas');

        if (this.calibrationCanvas) {
            this.calibrationCtx = this.calibrationCanvas.getContext('2d');
        }
        if (this.coachingCanvas) {
            this.coachingCtx = this.coachingCanvas.getContext('2d');
        }
    },

    /**
     * Show a specific screen
     * @param {string} screenId - ID of the screen to show
     */
    showScreen(screenId) {
        document.querySelectorAll('.screen').forEach(screen => {
            screen.classList.remove('active');
        });

        const targetScreen = document.getElementById(screenId);
        if (targetScreen) {
            targetScreen.classList.add('active');
        }
    },

    /**
     * Show modal
     * @param {string} modalId 
     */
    showModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.classList.add('active');
        }
    },

    /**
     * Hide modal
     * @param {string} modalId 
     */
    hideModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.classList.remove('active');
        }
    },

    /**
     * Resize canvas to match video dimensions
     * @param {HTMLCanvasElement} canvas 
     * @param {HTMLVideoElement} video 
     */
    resizeCanvas(canvas, video) {
        if (canvas && video) {
            canvas.width = video.videoWidth || video.clientWidth;
            canvas.height = video.videoHeight || video.clientHeight;
        }
    },

    /**
     * Draw skeleton overlay on canvas
     * @param {CanvasRenderingContext2D} ctx 
     * @param {Object} landmarks - Upper body landmarks
     * @param {number} width - Canvas width
     * @param {number} height - Canvas height
     */
    drawSkeleton(ctx, landmarks, width, height) {
        if (!ctx || !landmarks) return;

        // Clear canvas
        ctx.clearRect(0, 0, width, height);

        // Convert normalized coordinates to canvas coordinates
        const toCanvas = (point) => ({
            x: point.x * width,
            y: point.y * height
        });

        const nose = toCanvas(landmarks.nose);
        const leftEar = toCanvas(landmarks.leftEar);
        const rightEar = toCanvas(landmarks.rightEar);
        const leftEye = toCanvas(landmarks.leftEye);
        const rightEye = toCanvas(landmarks.rightEye);
        const leftShoulder = toCanvas(landmarks.leftShoulder);
        const rightShoulder = toCanvas(landmarks.rightShoulder);

        // Draw connection lines
        ctx.strokeStyle = 'rgba(139, 92, 246, 0.8)'; // --accent-secondary
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';

        // Shoulder line
        ctx.beginPath();
        ctx.moveTo(leftShoulder.x, leftShoulder.y);
        ctx.lineTo(rightShoulder.x, rightShoulder.y);
        ctx.stroke();

        // Ear line (across head)
        ctx.beginPath();
        ctx.moveTo(leftEar.x, leftEar.y);
        ctx.lineTo(rightEar.x, rightEar.y);
        ctx.stroke();

        // Eye line
        ctx.beginPath();
        ctx.moveTo(leftEye.x, leftEye.y);
        ctx.lineTo(rightEye.x, rightEye.y);
        ctx.stroke();

        // Vertical lines: ears to shoulders
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.6)'; // --accent-primary
        ctx.setLineDash([5, 5]);

        ctx.beginPath();
        ctx.moveTo(leftEar.x, leftEar.y);
        ctx.lineTo(leftShoulder.x, leftShoulder.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(rightEar.x, rightEar.y);
        ctx.lineTo(rightShoulder.x, rightShoulder.y);
        ctx.stroke();

        ctx.setLineDash([]);

        // Draw landmark points
        const points = [nose, leftEar, rightEar, leftEye, rightEye, leftShoulder, rightShoulder];

        ctx.fillStyle = 'rgba(99, 102, 241, 1)';
        points.forEach(point => {
            ctx.beginPath();
            ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
            ctx.fill();
        });

        // Draw larger point for nose
        ctx.fillStyle = 'rgba(139, 92, 246, 1)';
        ctx.beginPath();
        ctx.arc(nose.x, nose.y, 8, 0, Math.PI * 2);
        ctx.fill();
    },

    /**
     * Update calibration canvas with skeleton
     * @param {Object} landmarks 
     */
    updateCalibrationOverlay(landmarks) {
        const canvas = this.calibrationCanvas;
        const video = document.getElementById('calibration-video');

        if (canvas && video) {
            this.resizeCanvas(canvas, video);
            this.drawSkeleton(this.calibrationCtx, landmarks, canvas.width, canvas.height);
        }
    },

    /**
     * Update coaching canvas with skeleton
     * @param {Object} landmarks 
     */
    updateCoachingOverlay(landmarks) {
        const canvas = this.coachingCanvas;
        const video = document.getElementById('coaching-video');

        if (canvas && video) {
            this.resizeCanvas(canvas, video);
            this.drawSkeleton(this.coachingCtx, landmarks, canvas.width, canvas.height);
        }
    },

    /**
     * Update posture status indicator
     * @param {string} state - 'good', 'warning', 'bad'
     */
    updatePostureStatus(state) {
        const indicator = document.getElementById('posture-status');
        if (!indicator) return;

        indicator.className = `status-indicator ${state}`;

        const statusText = indicator.querySelector('.status-text');
        if (statusText) {
            switch (state) {
                case 'good':
                    statusText.textContent = 'Good Posture';
                    break;
                case 'warning':
                    statusText.textContent = 'Getting Off Track';
                    break;
                case 'bad':
                    statusText.textContent = 'Straighten Up!';
                    break;
            }
        }
    },

    /**
     * Update metric displays
     * @param {Object} deviations - Neck and shoulder deviations
     */
    updateMetrics(deviations) {
        const neckEl = document.getElementById('metric-neck');
        const shoulderEl = document.getElementById('metric-shoulder');

        if (neckEl && deviations) {
            neckEl.textContent = `${Math.round(deviations.neck)}°`;
        }
        if (shoulderEl && deviations) {
            shoulderEl.textContent = `${Math.round(deviations.shoulder)}°`;
        }
    },

    /**
     * Update permission status display
     * @param {string} type - 'camera' or 'motion'
     * @param {string} status - 'granted', 'denied', 'pending'
     */
    updatePermissionStatus(type, status) {
        const statusEl = document.getElementById(`${type}-status`);
        if (statusEl) {
            statusEl.className = `permission-status ${status}`;
            switch (status) {
                case 'granted':
                    statusEl.textContent = 'Granted ✓';
                    break;
                case 'denied':
                    statusEl.textContent = 'Denied ✗';
                    break;
                case 'pending':
                    statusEl.textContent = 'Waiting...';
                    break;
            }
        }
    },

    /**
     * Update calibration progress bar
     * @param {number} progress - 0 to 100
     */
    updateCalibrationProgress(progress) {
        const progressBar = document.getElementById('calibration-progress');
        const progressFill = progressBar?.querySelector('.progress-fill');

        if (progressBar && progressFill) {
            progressBar.style.display = progress > 0 ? 'block' : 'none';
            progressFill.style.width = `${progress}%`;
        }
    },

    /**
     * Update calibration message
     * @param {string} message 
     */
    updateCalibrationMessage(message) {
        const messageEl = document.getElementById('calibration-message');
        if (messageEl) {
            messageEl.textContent = message;
        }
    },

    /**
     * Start session timer
     */
    startTimer() {
        this.sessionStartTime = Date.now();
        this.resetStats();

        this.timerInterval = setInterval(() => {
            this.updateTimerDisplay();
        }, 1000);
    },

    /**
     * Stop session timer
     * @returns {number} Session duration in milliseconds
     */
    stopTimer() {
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }

        return this.sessionStartTime ? Date.now() - this.sessionStartTime : 0;
    },

    /**
     * Update timer display
     */
    updateTimerDisplay() {
        const timerEl = document.getElementById('session-time');
        if (!timerEl || !this.sessionStartTime) return;

        const elapsed = Date.now() - this.sessionStartTime;
        const minutes = Math.floor(elapsed / 60000);
        const seconds = Math.floor((elapsed % 60000) / 1000);

        timerEl.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    },

    /**
     * Reset session stats
     */
    resetStats() {
        this.stats = {
            totalFrames: 0,
            goodFrames: 0,
            alertCount: 0
        };
    },

    /**
     * Record a frame for stats
     * @param {string} state - 'good', 'warning', 'bad'
     */
    recordFrame(state) {
        this.stats.totalFrames++;
        if (state === 'good') {
            this.stats.goodFrames++;
        }
    },

    /**
     * Increment alert count
     */
    recordAlert() {
        this.stats.alertCount++;
    },

    /**
     * Update summary screen with session stats
     * @param {number} duration - Session duration in milliseconds
     */
    updateSummary(duration) {
        // Duration
        const minutes = Math.floor(duration / 60000);
        const seconds = Math.floor((duration % 60000) / 1000);
        const durationEl = document.getElementById('stat-duration');
        if (durationEl) {
            durationEl.textContent = `${minutes}:${seconds.toString().padStart(2, '0')}`;
        }

        // Good posture percentage
        const goodPercent = this.stats.totalFrames > 0
            ? Math.round((this.stats.goodFrames / this.stats.totalFrames) * 100)
            : 0;
        const percentEl = document.getElementById('stat-good-percent');
        if (percentEl) {
            percentEl.textContent = `${goodPercent}%`;
        }

        // Alert count
        const alertsEl = document.getElementById('stat-alerts');
        if (alertsEl) {
            alertsEl.textContent = this.stats.alertCount.toString();
        }

        // Feedback message
        const feedbackEl = document.getElementById('summary-feedback');
        if (feedbackEl) {
            if (goodPercent >= 80) {
                feedbackEl.textContent = "Excellent! You maintained great posture throughout the session. 🎉";
            } else if (goodPercent >= 60) {
                feedbackEl.textContent = "Good effort! Keep working on maintaining that posture. 💪";
            } else if (goodPercent >= 40) {
                feedbackEl.textContent = "Room for improvement. Try to be more mindful of your posture. 🎯";
            } else {
                feedbackEl.textContent = "This was a tough session. Consider taking more frequent breaks. 🧘";
            }
        }
    },

    /**
     * Update sound toggle button
     * @param {boolean} isMuted 
     */
    updateSoundToggle(isMuted) {
        const btn = document.getElementById('btn-toggle-sound');
        if (!btn) return;

        const soundOn = btn.querySelector('.sound-on');
        const soundOff = btn.querySelector('.sound-off');

        if (soundOn && soundOff) {
            soundOn.style.display = isMuted ? 'none' : 'inline';
            soundOff.style.display = isMuted ? 'inline' : 'none';
        }
    }
};

// Make globally available
window.UI = UI;
