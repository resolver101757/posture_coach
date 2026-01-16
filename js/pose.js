/**
 * Pose Detection Module - MediaPipe Pose Landmarker integration
 */

const PoseDetector = {
    poseLandmarker: null,
    isRunning: false,
    lastVideoTime: -1,
    animationFrameId: null,

    // MediaPipe landmark indices for upper body
    LANDMARKS: {
        NOSE: 0,
        LEFT_EYE_INNER: 1,
        LEFT_EYE: 2,
        LEFT_EYE_OUTER: 3,
        RIGHT_EYE_INNER: 4,
        RIGHT_EYE: 5,
        RIGHT_EYE_OUTER: 6,
        LEFT_EAR: 7,
        RIGHT_EAR: 8,
        MOUTH_LEFT: 9,
        MOUTH_RIGHT: 10,
        LEFT_SHOULDER: 11,
        RIGHT_SHOULDER: 12
    },

    /**
     * Initialize the MediaPipe Pose Landmarker
     */
    async init() {
        try {
            // Wait for MediaPipe to load
            const { PoseLandmarker, FilesetResolver } = await this.waitForMediaPipe();

            const vision = await FilesetResolver.forVisionTasks(
                "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
            );

            this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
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

            console.log('Pose Landmarker initialized');
            return true;
        } catch (error) {
            console.error('Failed to initialize Pose Landmarker:', error);
            throw error;
        }
    },

    /**
     * Wait for MediaPipe library to be available
     */
    waitForMediaPipe() {
        return new Promise((resolve, reject) => {
            const maxAttempts = 50;
            let attempts = 0;

            const check = () => {
                if (window.PoseLandmarker && window.FilesetResolver) {
                    resolve({
                        PoseLandmarker: window.PoseLandmarker,
                        FilesetResolver: window.FilesetResolver
                    });
                } else if (attempts < maxAttempts) {
                    attempts++;
                    setTimeout(check, 100);
                } else {
                    reject(new Error('MediaPipe library not loaded'));
                }
            };
            check();
        });
    },

    /**
     * Start pose detection loop on a video element
     * @param {HTMLVideoElement} video 
     * @param {Function} onResult - Callback with pose landmarks
     */
    start(video, onResult) {
        if (!this.poseLandmarker) {
            console.error('Pose Landmarker not initialized');
            return;
        }

        this.isRunning = true;
        this.lastVideoTime = -1;

        const detect = () => {
            if (!this.isRunning) return;

            if (video.readyState >= 2 && video.currentTime !== this.lastVideoTime) {
                this.lastVideoTime = video.currentTime;

                const startTime = performance.now();
                const result = this.poseLandmarker.detectForVideo(video, startTime);

                if (onResult && result.landmarks && result.landmarks.length > 0) {
                    onResult(result.landmarks[0], result);
                }
            }

            this.animationFrameId = requestAnimationFrame(detect);
        };

        detect();
    },

    /**
     * Stop pose detection
     */
    stop() {
        this.isRunning = false;
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
    },

    /**
     * Extract upper body landmarks for posture analysis
     * @param {Array} landmarks - Full landmark array
     * @returns {Object} Upper body landmarks
     */
    getUpperBodyLandmarks(landmarks) {
        if (!landmarks || landmarks.length === 0) {
            return null;
        }

        return {
            nose: landmarks[this.LANDMARKS.NOSE],
            leftEar: landmarks[this.LANDMARKS.LEFT_EAR],
            rightEar: landmarks[this.LANDMARKS.RIGHT_EAR],
            leftEye: landmarks[this.LANDMARKS.LEFT_EYE],
            rightEye: landmarks[this.LANDMARKS.RIGHT_EYE],
            mouthLeft: landmarks[this.LANDMARKS.MOUTH_LEFT],
            mouthRight: landmarks[this.LANDMARKS.MOUTH_RIGHT],
            leftShoulder: landmarks[this.LANDMARKS.LEFT_SHOULDER],
            rightShoulder: landmarks[this.LANDMARKS.RIGHT_SHOULDER]
        };
    },

    /**
     * Check if required landmarks are visible
     * @param {Object} upperBody - Upper body landmarks
     * @returns {boolean}
     */
    hasRequiredLandmarks(upperBody) {
        if (!upperBody) return false;

        const required = ['nose', 'leftEar', 'rightEar', 'leftShoulder', 'rightShoulder'];
        return required.every(key => {
            const landmark = upperBody[key];
            return landmark && landmark.visibility > 0.5;
        });
    }
};

// Make globally available
window.PoseDetector = PoseDetector;
