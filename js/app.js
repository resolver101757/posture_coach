/**
 * Main App Controller - Screen navigation and app flow
 */

const App = {
    state: {
        currentScreen: 'welcome',
        cameraPermission: false,
        motionPermission: false,
        isCalibrated: false,
        isCoaching: false
    },

    /**
     * Initialize the application
     */
    async init() {
        console.log('Posture Coach initializing...');

        // Initialize UI
        UI.init();

        // Initialize alerts
        Alerts.init();

        // Check orientation support
        Orientation.checkSupport();

        // Bind all event listeners
        this.bindEvents();

        console.log('Posture Coach ready');
    },

    /**
     * Bind all event listeners
     */
    bindEvents() {
        // Welcome screen
        document.getElementById('btn-start')?.addEventListener('click', () => {
            this.navigateTo('permissions');
        });

        document.getElementById('btn-how-it-works')?.addEventListener('click', () => {
            UI.showModal('how-it-works-modal');
        });

        document.getElementById('modal-close')?.addEventListener('click', () => {
            UI.hideModal('how-it-works-modal');
        });

        // Click outside modal to close
        document.getElementById('how-it-works-modal')?.addEventListener('click', (e) => {
            if (e.target.id === 'how-it-works-modal') {
                UI.hideModal('how-it-works-modal');
            }
        });

        // Permissions screen
        document.getElementById('btn-request-permissions')?.addEventListener('click', () => {
            this.requestPermissions();
        });

        document.getElementById('btn-continue-setup')?.addEventListener('click', () => {
            this.navigateTo('calibration');
        });

        document.getElementById('camera-facing')?.addEventListener('change', (e) => {
            this.switchCamera(e.target.value);
        });

        // Calibration screen
        document.getElementById('btn-calibrate')?.addEventListener('click', () => {
            this.startCalibration();
        });

        // Coaching screen
        document.getElementById('btn-toggle-sound')?.addEventListener('click', () => {
            const isMuted = Alerts.toggleMute();
            UI.updateSoundToggle(isMuted);
        });

        document.getElementById('btn-end-session')?.addEventListener('click', () => {
            this.endSession();
        });

        document.getElementById('btn-recalibrate')?.addEventListener('click', () => {
            this.navigateTo('calibration');
        });

        // Summary screen
        document.getElementById('btn-new-session')?.addEventListener('click', () => {
            this.navigateTo('calibration');
        });

        document.getElementById('btn-close')?.addEventListener('click', () => {
            this.navigateTo('welcome');
        });
    },

    /**
     * Navigate to a screen
     * @param {string} screenId 
     */
    async navigateTo(screenId) {
        // Cleanup current screen
        this.cleanupScreen(this.state.currentScreen);

        this.state.currentScreen = screenId;
        UI.showScreen(`${screenId}-screen`);

        // Setup new screen
        await this.setupScreen(screenId);
    },

    /**
     * Cleanup when leaving a screen
     * @param {string} screenId 
     */
    cleanupScreen(screenId) {
        switch (screenId) {
            case 'calibration':
                PoseDetector.stop();
                break;
            case 'coaching':
                this.stopCoaching();
                break;
        }
    },

    /**
     * Setup when entering a screen
     * @param {string} screenId 
     */
    async setupScreen(screenId) {
        switch (screenId) {
            case 'calibration':
                await this.setupCalibration();
                break;
            case 'coaching':
                await this.startCoaching();
                break;
        }
    },

    /**
     * Request camera and motion permissions
     */
    async requestPermissions() {
        const btn = document.getElementById('btn-request-permissions');
        btn.textContent = 'Requesting...';
        btn.disabled = true;

        // Request camera permission
        try {
            const facing = document.getElementById('camera-facing').value;
            await Camera.start(facing);
            this.state.cameraPermission = true;
            UI.updatePermissionStatus('camera', 'granted');
        } catch (error) {
            console.error('Camera permission denied:', error);
            UI.updatePermissionStatus('camera', 'denied');
            btn.textContent = 'Grant Permissions';
            btn.disabled = false;
            return;
        }

        // Request motion permission
        try {
            const motionGranted = await Orientation.requestPermission();
            this.state.motionPermission = motionGranted;
            UI.updatePermissionStatus('motion', motionGranted ? 'granted' : 'denied');

            if (motionGranted) {
                Orientation.start();
            }
        } catch (error) {
            console.warn('Motion sensor not available:', error);
            UI.updatePermissionStatus('motion', 'denied');
        }

        // Show continue button
        btn.style.display = 'none';
        document.getElementById('btn-continue-setup').style.display = 'block';
    },

    /**
     * Switch camera facing
     * @param {string} facing 
     */
    async switchCamera(facing) {
        if (this.state.cameraPermission) {
            try {
                await Camera.start(facing);
            } catch (error) {
                console.error('Failed to switch camera:', error);
            }
        }
    },

    /**
     * Setup calibration screen
     */
    async setupCalibration() {
        const video = document.getElementById('calibration-video');

        // Attach camera to video
        Camera.attachToVideo(video);

        // Wait for video to be ready
        await new Promise(resolve => {
            video.onloadedmetadata = resolve;
            if (video.readyState >= 2) resolve();
        });

        await video.play();

        // Initialize pose detector if needed
        if (!PoseDetector.poseLandmarker) {
            UI.updateCalibrationMessage('Loading pose detection model...');
            await PoseDetector.init();
        }

        UI.updateCalibrationMessage('Sit up straight with your shoulders back and look ahead at the screen. When ready, tap the button below.');

        // Start pose detection for preview
        PoseDetector.start(video, (landmarks) => {
            const upperBody = PoseDetector.getUpperBodyLandmarks(landmarks);
            if (upperBody && PoseDetector.hasRequiredLandmarks(upperBody)) {
                UI.updateCalibrationOverlay(upperBody);

                // If calibrating, add sample
                if (Calibration.isActive()) {
                    const metrics = PostureAnalyzer.calculateMetrics(upperBody);
                    Calibration.addSample(metrics);
                }
            }
        });
    },

    /**
     * Start the calibration process
     */
    startCalibration() {
        const btn = document.getElementById('btn-calibrate');
        btn.disabled = true;
        btn.textContent = 'Calibrating...';

        UI.updateCalibrationMessage('Hold still... capturing your good posture');

        Calibration.start(
            // Progress callback
            (progress) => {
                UI.updateCalibrationProgress(progress);
            },
            // Complete callback
            (baseline) => {
                this.state.isCalibrated = true;
                UI.updateCalibrationProgress(100);
                UI.updateCalibrationMessage('Calibration complete! Starting coaching...');

                btn.textContent = 'Calibrate Now';
                btn.disabled = false;

                // Navigate to coaching after a short delay
                setTimeout(() => {
                    this.navigateTo('coaching');
                }, 1000);
            }
        );
    },

    /**
     * Start the coaching session
     */
    async startCoaching() {
        const video = document.getElementById('coaching-video');

        // Attach camera
        Camera.attachToVideo(video);

        await new Promise(resolve => {
            video.onloadedmetadata = resolve;
            if (video.readyState >= 2) resolve();
        });

        await video.play();

        // Reset alerts
        Alerts.reset();

        // Start timer
        UI.startTimer();

        this.state.isCoaching = true;

        // Start pose detection
        PoseDetector.start(video, (landmarks) => {
            if (!this.state.isCoaching) return;

            const upperBody = PoseDetector.getUpperBodyLandmarks(landmarks);

            if (upperBody && PoseDetector.hasRequiredLandmarks(upperBody)) {
                // Draw skeleton
                UI.updateCoachingOverlay(upperBody);

                // Calculate posture
                const metrics = PostureAnalyzer.calculateMetrics(upperBody);
                const { state, deviations } = PostureAnalyzer.classifyPosture(metrics);

                // Update UI
                UI.updatePostureStatus(state);
                UI.updateMetrics(deviations);

                // Record stats
                UI.recordFrame(state);

                // Check for alerts
                const alertTriggered = Alerts.updatePostureState(state);
                if (alertTriggered) {
                    UI.recordAlert();
                }
            }
        });
    },

    /**
     * Stop coaching session
     */
    stopCoaching() {
        this.state.isCoaching = false;
        PoseDetector.stop();
        const duration = UI.stopTimer();
        return duration;
    },

    /**
     * End the session and show summary
     */
    endSession() {
        const duration = this.stopCoaching();
        UI.updateSummary(duration);
        UI.showScreen('summary-screen');
        this.state.currentScreen = 'summary';
    }
};

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    App.init();
});

// Make globally available for debugging
window.App = App;
