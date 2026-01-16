/**
 * Posture Coach - Complete Application Bundle
 * 
 * This file contains all application logic in a single non-module script
 * that can be loaded via file:// protocol without CORS issues.
 * MediaPipe is loaded dynamically at runtime.
 */

// ============================================
// CAMERA MODULE
// ============================================
const Camera = {
    stream: null,
    currentFacing: 'user',

    async start(facing = 'user') {
        this.currentFacing = facing;
        if (this.stream) this.stop();

        const constraints = {
            video: {
                facingMode: facing,
                width: { ideal: 1280 },
                height: { ideal: 720 },
                frameRate: { ideal: 30 }
            },
            audio: false
        };

        this.stream = await navigator.mediaDevices.getUserMedia(constraints);
        return this.stream;
    },

    stop() {
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
            this.stream = null;
        }
    },

    attachToVideo(videoElement) {
        if (this.stream && videoElement) {
            videoElement.srcObject = this.stream;
        }
    }
};

// ============================================
// POSE DETECTOR MODULE
// ============================================
const PoseDetector = {
    poseLandmarker: null,
    isRunning: false,
    lastVideoTime: -1,
    animationFrameId: null,
    mediaPipeLoaded: false,

    LANDMARKS: {
        NOSE: 0,
        LEFT_EYE: 2,
        RIGHT_EYE: 5,
        LEFT_EAR: 7,
        RIGHT_EAR: 8,
        LEFT_SHOULDER: 11,
        RIGHT_SHOULDER: 12
    },

    async loadMediaPipe() {
        if (this.mediaPipeLoaded) return;

        console.log('Loading MediaPipe from CDN...');

        // Dynamically import MediaPipe as ES module
        const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');

        // Store references globally
        window.PoseLandmarker = vision.PoseLandmarker;
        window.FilesetResolver = vision.FilesetResolver;

        this.mediaPipeLoaded = true;
        console.log('MediaPipe loaded successfully');
    },

    async init() {
        console.log('Initializing MediaPipe Pose Landmarker...');

        // Load MediaPipe first
        await this.loadMediaPipe();

        const vision = await window.FilesetResolver.forVisionTasks(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
        );

        this.poseLandmarker = await window.PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
                modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task",
                delegate: "GPU"
            },
            runningMode: "VIDEO",
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5
        });

        console.log('Pose Landmarker ready');
        return true;
    },

    start(video, onResult) {
        if (!this.poseLandmarker) return;

        this.isRunning = true;
        this.lastVideoTime = -1;

        const detect = () => {
            if (!this.isRunning) return;

            if (video.readyState >= 2 && video.currentTime !== this.lastVideoTime) {
                this.lastVideoTime = video.currentTime;
                const result = this.poseLandmarker.detectForVideo(video, performance.now());

                if (onResult && result.landmarks && result.landmarks.length > 0) {
                    onResult(result.landmarks[0], result);
                }
            }

            this.animationFrameId = requestAnimationFrame(detect);
        };

        detect();
    },

    stop() {
        this.isRunning = false;
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
    },

    getUpperBodyLandmarks(landmarks) {
        if (!landmarks || landmarks.length === 0) return null;

        return {
            nose: landmarks[this.LANDMARKS.NOSE],
            leftEar: landmarks[this.LANDMARKS.LEFT_EAR],
            rightEar: landmarks[this.LANDMARKS.RIGHT_EAR],
            leftEye: landmarks[this.LANDMARKS.LEFT_EYE],
            rightEye: landmarks[this.LANDMARKS.RIGHT_EYE],
            leftShoulder: landmarks[this.LANDMARKS.LEFT_SHOULDER],
            rightShoulder: landmarks[this.LANDMARKS.RIGHT_SHOULDER]
        };
    },

    hasRequiredLandmarks(upperBody) {
        if (!upperBody) return false;
        const required = ['nose', 'leftEar', 'rightEar', 'leftShoulder', 'rightShoulder'];
        return required.every(key => {
            const lm = upperBody[key];
            return lm && lm.visibility > 0.5;
        });
    }
};

// ============================================
// POSTURE ANALYZER MODULE
// ============================================
const PostureAnalyzer = {
    baseline: { neckAngle: 0, shoulderTilt: 0 },
    THRESHOLDS: { GOOD: 10, WARNING: 20 },
    STATES: { GOOD: 'good', WARNING: 'warning', BAD: 'bad' },

    midpoint(p1, p2) {
        return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    },

    angleFromVertical(top, bottom) {
        const dx = top.x - bottom.x;
        const dy = bottom.y - top.y;
        return Math.atan2(dx, dy) * (180 / Math.PI);
    },

    calculateNeckTilt(upperBody) {
        const earMid = this.midpoint(upperBody.leftEar, upperBody.rightEar);
        const shoulderMid = this.midpoint(upperBody.leftShoulder, upperBody.rightShoulder);
        return this.angleFromVertical(earMid, shoulderMid);
    },

    calculateShoulderTilt(upperBody) {
        const dx = upperBody.rightShoulder.x - upperBody.leftShoulder.x;
        const dy = upperBody.rightShoulder.y - upperBody.leftShoulder.y;
        return Math.atan2(dy, dx) * (180 / Math.PI);
    },

    calculateMetrics(upperBody) {
        if (!upperBody) return null;
        return {
            neckTilt: this.calculateNeckTilt(upperBody),
            shoulderTilt: this.calculateShoulderTilt(upperBody)
        };
    },

    setBaseline(metrics) {
        if (metrics) {
            this.baseline = { neckAngle: metrics.neckTilt, shoulderTilt: metrics.shoulderTilt };
            console.log('Baseline set:', this.baseline);
        }
    },

    classifyPosture(metrics) {
        if (!metrics) return { state: this.STATES.GOOD, deviations: { neck: 0, shoulder: 0 } };

        const neckDeviation = Math.abs(metrics.neckTilt - this.baseline.neckAngle);
        const shoulderDeviation = Math.abs(metrics.shoulderTilt - this.baseline.shoulderTilt);
        const maxDeviation = Math.max(neckDeviation, shoulderDeviation);

        let state;
        if (maxDeviation <= this.THRESHOLDS.GOOD) state = this.STATES.GOOD;
        else if (maxDeviation <= this.THRESHOLDS.WARNING) state = this.STATES.WARNING;
        else state = this.STATES.BAD;

        return { state, deviations: { neck: neckDeviation, shoulder: shoulderDeviation } };
    }
};

// ============================================
// CALIBRATION MODULE
// ============================================
const Calibration = {
    isCalibrating: false,
    samples: [],
    sampleCount: 10,
    currentSample: 0,
    onComplete: null,
    onProgress: null,

    start(onProgress, onComplete) {
        this.isCalibrating = true;
        this.samples = [];
        this.currentSample = 0;
        this.onProgress = onProgress;
        this.onComplete = onComplete;
    },

    addSample(metrics) {
        if (!this.isCalibrating || !metrics) return false;

        this.samples.push(metrics);
        this.currentSample++;

        const progress = Math.round((this.currentSample / this.sampleCount) * 100);
        if (this.onProgress) this.onProgress(progress);

        if (this.currentSample >= this.sampleCount) {
            this.complete();
            return true;
        }
        return false;
    },

    complete() {
        this.isCalibrating = false;
        if (this.samples.length === 0) return;

        const avgMetrics = {
            neckTilt: this.samples.reduce((sum, s) => sum + s.neckTilt, 0) / this.samples.length,
            shoulderTilt: this.samples.reduce((sum, s) => sum + s.shoulderTilt, 0) / this.samples.length
        };

        PostureAnalyzer.setBaseline(avgMetrics);
        if (this.onComplete) this.onComplete(avgMetrics);
    },

    isActive() { return this.isCalibrating; }
};

// ============================================
// ALERTS MODULE
// ============================================
const Alerts = {
    isMuted: false,
    synth: window.speechSynthesis,
    lastAlertTime: 0,
    alertCooldown: 10000,
    badPostureStartTime: null,
    badPostureThreshold: 5000,

    init() {
        if (this.synth) {
            const warmup = new SpeechSynthesisUtterance('');
            warmup.volume = 0;
            this.synth.speak(warmup);
        }
    },

    speak() {
        if (this.isMuted || !this.synth) return;
        this.synth.cancel();

        const utterance = new SpeechSynthesisUtterance('Check your posture');
        utterance.rate = 0.9;
        utterance.pitch = 1;
        utterance.volume = 0.8;

        const voices = this.synth.getVoices();
        const preferredVoice = voices.find(v => v.lang.startsWith('en'));
        if (preferredVoice) utterance.voice = preferredVoice;

        this.synth.speak(utterance);
    },

    vibrate() {
        if (this.isMuted) return;
        if ('vibrate' in navigator) navigator.vibrate([200, 100, 200]);
    },

    triggerAlert() {
        const now = Date.now();
        if (now - this.lastAlertTime < this.alertCooldown) return false;

        this.lastAlertTime = now;
        this.speak();
        this.vibrate();
        return true;
    },

    updatePostureState(postureState) {
        const now = Date.now();

        if (postureState === 'bad') {
            if (!this.badPostureStartTime) this.badPostureStartTime = now;
            if (now - this.badPostureStartTime >= this.badPostureThreshold) {
                return this.triggerAlert();
            }
        } else {
            this.badPostureStartTime = null;
        }
        return false;
    },

    toggleMute() {
        this.isMuted = !this.isMuted;
        if (this.isMuted) this.synth.cancel();
        return this.isMuted;
    },

    reset() {
        this.badPostureStartTime = null;
        this.lastAlertTime = 0;
    }
};

// ============================================
// ORIENTATION MODULE
// ============================================
const Orientation = {
    isSupported: false,
    currentOrientation: { alpha: 0, beta: 0, gamma: 0 },

    checkSupport() {
        this.isSupported = 'DeviceOrientationEvent' in window;
        return this.isSupported;
    },

    async requestPermission() {
        if (typeof DeviceOrientationEvent !== 'undefined' &&
            typeof DeviceOrientationEvent.requestPermission === 'function') {
            try {
                const response = await DeviceOrientationEvent.requestPermission();
                return response === 'granted';
            } catch { return false; }
        }
        return this.isSupported;
    },

    start() {
        if (!this.isSupported) return false;
        window.addEventListener('deviceorientation', (e) => {
            this.currentOrientation = { alpha: e.alpha || 0, beta: e.beta || 0, gamma: e.gamma || 0 };
        });
        return true;
    }
};

// ============================================
// UI MODULE
// ============================================
const UI = {
    calibrationCanvas: null,
    calibrationCtx: null,
    coachingCanvas: null,
    coachingCtx: null,
    sessionStartTime: null,
    timerInterval: null,
    stats: { totalFrames: 0, goodFrames: 0, alertCount: 0 },

    init() {
        this.calibrationCanvas = document.getElementById('calibration-canvas');
        this.coachingCanvas = document.getElementById('coaching-canvas');
        if (this.calibrationCanvas) this.calibrationCtx = this.calibrationCanvas.getContext('2d');
        if (this.coachingCanvas) this.coachingCtx = this.coachingCanvas.getContext('2d');
    },

    showScreen(screenId) {
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        document.getElementById(screenId)?.classList.add('active');
    },

    showModal(modalId) { document.getElementById(modalId)?.classList.add('active'); },
    hideModal(modalId) { document.getElementById(modalId)?.classList.remove('active'); },

    showLoading(show, message = 'Loading...') {
        const overlay = document.getElementById('loading-overlay');
        const msgEl = document.getElementById('loading-message');
        if (overlay) overlay.style.display = show ? 'flex' : 'none';
        if (msgEl) msgEl.textContent = message;
    },

    resizeCanvas(canvas, video) {
        if (canvas && video) {
            canvas.width = video.videoWidth || video.clientWidth;
            canvas.height = video.videoHeight || video.clientHeight;
        }
    },

    drawSkeleton(ctx, landmarks, width, height) {
        if (!ctx || !landmarks) return;
        ctx.clearRect(0, 0, width, height);

        const toCanvas = (p) => ({ x: p.x * width, y: p.y * height });
        const nose = toCanvas(landmarks.nose);
        const leftEar = toCanvas(landmarks.leftEar);
        const rightEar = toCanvas(landmarks.rightEar);
        const leftEye = toCanvas(landmarks.leftEye);
        const rightEye = toCanvas(landmarks.rightEye);
        const leftShoulder = toCanvas(landmarks.leftShoulder);
        const rightShoulder = toCanvas(landmarks.rightShoulder);

        ctx.strokeStyle = 'rgba(139, 92, 246, 0.8)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';

        // Shoulder line
        ctx.beginPath();
        ctx.moveTo(leftShoulder.x, leftShoulder.y);
        ctx.lineTo(rightShoulder.x, rightShoulder.y);
        ctx.stroke();

        // Ear line
        ctx.beginPath();
        ctx.moveTo(leftEar.x, leftEar.y);
        ctx.lineTo(rightEar.x, rightEar.y);
        ctx.stroke();

        // Eye line
        ctx.beginPath();
        ctx.moveTo(leftEye.x, leftEye.y);
        ctx.lineTo(rightEye.x, rightEye.y);
        ctx.stroke();

        // Vertical lines
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.6)';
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

        // Points
        ctx.fillStyle = 'rgba(99, 102, 241, 1)';
        [nose, leftEar, rightEar, leftEye, rightEye, leftShoulder, rightShoulder].forEach(p => {
            ctx.beginPath();
            ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
            ctx.fill();
        });
    },

    updateCalibrationOverlay(landmarks) {
        const canvas = this.calibrationCanvas;
        const video = document.getElementById('calibration-video');
        if (canvas && video) {
            this.resizeCanvas(canvas, video);
            this.drawSkeleton(this.calibrationCtx, landmarks, canvas.width, canvas.height);
        }
    },

    updateCoachingOverlay(landmarks) {
        const canvas = this.coachingCanvas;
        const video = document.getElementById('coaching-video');
        if (canvas && video) {
            this.resizeCanvas(canvas, video);
            this.drawSkeleton(this.coachingCtx, landmarks, canvas.width, canvas.height);
        }
    },

    updatePostureStatus(state) {
        const indicator = document.getElementById('posture-status');
        if (!indicator) return;
        indicator.className = `status-indicator ${state}`;
        const text = indicator.querySelector('.status-text');
        if (text) {
            text.textContent = state === 'good' ? 'Good Posture' :
                state === 'warning' ? 'Getting Off Track' : 'Straighten Up!';
        }
    },

    updateMetrics(deviations) {
        const neckEl = document.getElementById('metric-neck');
        const shoulderEl = document.getElementById('metric-shoulder');
        if (neckEl && deviations) neckEl.textContent = `${Math.round(deviations.neck)}°`;
        if (shoulderEl && deviations) shoulderEl.textContent = `${Math.round(deviations.shoulder)}°`;
    },

    updatePermissionStatus(type, status) {
        const el = document.getElementById(`${type}-status`);
        if (el) {
            el.className = `permission-status ${status}`;
            el.textContent = status === 'granted' ? 'Granted ✓' : status === 'denied' ? 'Denied ✗' : 'Waiting...';
        }
    },

    updateCalibrationProgress(progress) {
        const bar = document.getElementById('calibration-progress');
        const fill = bar?.querySelector('.progress-fill');
        if (bar && fill) {
            bar.style.display = progress > 0 ? 'block' : 'none';
            fill.style.width = `${progress}%`;
        }
    },

    updateCalibrationMessage(msg) {
        const el = document.getElementById('calibration-message');
        if (el) el.textContent = msg;
    },

    startTimer() {
        this.sessionStartTime = Date.now();
        this.stats = { totalFrames: 0, goodFrames: 0, alertCount: 0 };
        this.timerInterval = setInterval(() => this.updateTimerDisplay(), 1000);
    },

    stopTimer() {
        if (this.timerInterval) clearInterval(this.timerInterval);
        return this.sessionStartTime ? Date.now() - this.sessionStartTime : 0;
    },

    updateTimerDisplay() {
        const el = document.getElementById('session-time');
        if (!el || !this.sessionStartTime) return;
        const elapsed = Date.now() - this.sessionStartTime;
        const mins = Math.floor(elapsed / 60000);
        const secs = Math.floor((elapsed % 60000) / 1000);
        el.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    },

    recordFrame(state) {
        this.stats.totalFrames++;
        if (state === 'good') this.stats.goodFrames++;
    },

    recordAlert() { this.stats.alertCount++; },

    updateSummary(duration) {
        const mins = Math.floor(duration / 60000);
        const secs = Math.floor((duration % 60000) / 1000);
        document.getElementById('stat-duration').textContent = `${mins}:${secs.toString().padStart(2, '0')}`;

        const pct = this.stats.totalFrames > 0 ? Math.round((this.stats.goodFrames / this.stats.totalFrames) * 100) : 0;
        document.getElementById('stat-good-percent').textContent = `${pct}%`;
        document.getElementById('stat-alerts').textContent = this.stats.alertCount.toString();

        const feedback = document.getElementById('summary-feedback');
        if (feedback) {
            feedback.textContent = pct >= 80 ? "Excellent! Great posture throughout! 🎉" :
                pct >= 60 ? "Good effort! Keep it up! 💪" :
                    pct >= 40 ? "Room for improvement. Stay mindful! 🎯" :
                        "Tough session. Try taking breaks. 🧘";
        }
    },

    updateSoundToggle(isMuted) {
        const btn = document.getElementById('btn-toggle-sound');
        if (!btn) return;
        btn.querySelector('.sound-on').style.display = isMuted ? 'none' : 'inline';
        btn.querySelector('.sound-off').style.display = isMuted ? 'inline' : 'none';
    }
};

// ============================================
// MAIN APP
// ============================================
const App = {
    state: {
        currentScreen: 'welcome',
        cameraPermission: false,
        motionPermission: false,
        isCalibrated: false,
        isCoaching: false,
        poseInitialized: false
    },

    async init() {
        console.log('Posture Coach initializing...');
        UI.init();
        Alerts.init();
        Orientation.checkSupport();
        this.bindEvents();
        console.log('Posture Coach ready');
    },

    bindEvents() {
        document.getElementById('btn-start')?.addEventListener('click', () => this.navigateTo('permissions'));
        document.getElementById('btn-how-it-works')?.addEventListener('click', () => UI.showModal('how-it-works-modal'));
        document.getElementById('modal-close')?.addEventListener('click', () => UI.hideModal('how-it-works-modal'));
        document.getElementById('how-it-works-modal')?.addEventListener('click', (e) => {
            if (e.target.id === 'how-it-works-modal') UI.hideModal('how-it-works-modal');
        });
        document.getElementById('btn-request-permissions')?.addEventListener('click', () => this.requestPermissions());
        document.getElementById('btn-continue-setup')?.addEventListener('click', () => this.navigateTo('calibration'));
        document.getElementById('camera-facing')?.addEventListener('change', (e) => this.switchCamera(e.target.value));
        document.getElementById('btn-calibrate')?.addEventListener('click', () => this.startCalibration());
        document.getElementById('btn-toggle-sound')?.addEventListener('click', () => {
            UI.updateSoundToggle(Alerts.toggleMute());
        });
        document.getElementById('btn-end-session')?.addEventListener('click', () => this.endSession());
        document.getElementById('btn-recalibrate')?.addEventListener('click', () => this.navigateTo('calibration'));
        document.getElementById('btn-new-session')?.addEventListener('click', () => this.navigateTo('calibration'));
        document.getElementById('btn-close')?.addEventListener('click', () => this.navigateTo('welcome'));
    },

    async navigateTo(screenId) {
        this.cleanup(this.state.currentScreen);
        this.state.currentScreen = screenId;
        UI.showScreen(`${screenId}-screen`);
        await this.setup(screenId);
    },

    cleanup(screenId) {
        if (screenId === 'calibration' || screenId === 'coaching') PoseDetector.stop();
    },

    async setup(screenId) {
        if (screenId === 'calibration') await this.setupCalibration();
        else if (screenId === 'coaching') await this.startCoaching();
    },

    async requestPermissions() {
        const btn = document.getElementById('btn-request-permissions');
        btn.textContent = 'Requesting...';
        btn.disabled = true;

        try {
            const facing = document.getElementById('camera-facing').value;
            await Camera.start(facing);
            this.state.cameraPermission = true;
            UI.updatePermissionStatus('camera', 'granted');
        } catch (e) {
            console.error('Camera denied:', e);
            UI.updatePermissionStatus('camera', 'denied');
            btn.textContent = 'Grant Permissions';
            btn.disabled = false;
            return;
        }

        try {
            const granted = await Orientation.requestPermission();
            this.state.motionPermission = granted;
            UI.updatePermissionStatus('motion', granted ? 'granted' : 'denied');
            if (granted) Orientation.start();
        } catch (e) {
            UI.updatePermissionStatus('motion', 'denied');
        }

        btn.style.display = 'none';
        document.getElementById('btn-continue-setup').style.display = 'block';
    },

    async switchCamera(facing) {
        if (this.state.cameraPermission) {
            try { await Camera.start(facing); } catch (e) { console.error('Switch failed:', e); }
        }
    },

    async setupCalibration() {
        const video = document.getElementById('calibration-video');
        Camera.attachToVideo(video);

        await new Promise(r => {
            video.onloadedmetadata = r;
            if (video.readyState >= 2) r();
        });
        await video.play();

        if (!this.state.poseInitialized) {
            UI.showLoading(true, 'Loading pose detection model...');
            try {
                await PoseDetector.init();
                this.state.poseInitialized = true;
            } catch (e) {
                console.error('Pose init failed:', e);
                UI.updateCalibrationMessage('Failed to load pose detection. Please refresh and try again.');
                UI.showLoading(false);
                return;
            }
            UI.showLoading(false);
        }

        UI.updateCalibrationMessage('Sit up straight with your shoulders back and look ahead. When ready, tap Calibrate.');

        PoseDetector.start(video, (landmarks) => {
            const upperBody = PoseDetector.getUpperBodyLandmarks(landmarks);
            if (upperBody && PoseDetector.hasRequiredLandmarks(upperBody)) {
                UI.updateCalibrationOverlay(upperBody);
                if (Calibration.isActive()) {
                    Calibration.addSample(PostureAnalyzer.calculateMetrics(upperBody));
                }
            }
        });
    },

    startCalibration() {
        const btn = document.getElementById('btn-calibrate');
        btn.disabled = true;
        btn.textContent = 'Calibrating...';
        UI.updateCalibrationMessage('Hold still... capturing your posture');

        Calibration.start(
            (progress) => UI.updateCalibrationProgress(progress),
            () => {
                this.state.isCalibrated = true;
                UI.updateCalibrationProgress(100);
                UI.updateCalibrationMessage('Calibration complete!');
                btn.textContent = 'Calibrate Now';
                btn.disabled = false;
                setTimeout(() => this.navigateTo('coaching'), 1000);
            }
        );
    },

    async startCoaching() {
        const video = document.getElementById('coaching-video');
        Camera.attachToVideo(video);

        await new Promise(r => {
            video.onloadedmetadata = r;
            if (video.readyState >= 2) r();
        });
        await video.play();

        Alerts.reset();
        UI.startTimer();
        this.state.isCoaching = true;

        PoseDetector.start(video, (landmarks) => {
            if (!this.state.isCoaching) return;

            const upperBody = PoseDetector.getUpperBodyLandmarks(landmarks);
            if (upperBody && PoseDetector.hasRequiredLandmarks(upperBody)) {
                UI.updateCoachingOverlay(upperBody);
                const metrics = PostureAnalyzer.calculateMetrics(upperBody);
                const { state, deviations } = PostureAnalyzer.classifyPosture(metrics);

                UI.updatePostureStatus(state);
                UI.updateMetrics(deviations);
                UI.recordFrame(state);

                if (Alerts.updatePostureState(state)) UI.recordAlert();
            }
        });
    },

    endSession() {
        this.state.isCoaching = false;
        PoseDetector.stop();
        const duration = UI.stopTimer();
        UI.updateSummary(duration);
        UI.showScreen('summary-screen');
        this.state.currentScreen = 'summary';
    }
};

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => App.init());
