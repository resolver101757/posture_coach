/**
 * Calibration Module - Capture and store baseline good posture
 */

const Calibration = {
    isCalibrating: false,
    samples: [],
    sampleCount: 10,  // Number of frames to average
    currentSample: 0,
    onComplete: null,
    onProgress: null,

    /**
     * Start the calibration process
     * @param {Function} onProgress - Callback with progress (0-100)
     * @param {Function} onComplete - Callback when calibration is complete
     */
    start(onProgress, onComplete) {
        this.isCalibrating = true;
        this.samples = [];
        this.currentSample = 0;
        this.onProgress = onProgress;
        this.onComplete = onComplete;

        console.log('Calibration started');
    },

    /**
     * Add a sample during calibration
     * @param {Object} metrics - Posture metrics from current frame
     * @returns {boolean} True if calibration is complete
     */
    addSample(metrics) {
        if (!this.isCalibrating || !metrics) {
            return false;
        }

        this.samples.push(metrics);
        this.currentSample++;

        const progress = Math.round((this.currentSample / this.sampleCount) * 100);

        if (this.onProgress) {
            this.onProgress(progress);
        }

        if (this.currentSample >= this.sampleCount) {
            this.complete();
            return true;
        }

        return false;
    },

    /**
     * Complete calibration and calculate average baseline
     */
    complete() {
        this.isCalibrating = false;

        if (this.samples.length === 0) {
            console.error('No samples collected');
            return;
        }

        // Calculate average of all samples
        const avgMetrics = {
            neckTilt: this.samples.reduce((sum, s) => sum + s.neckTilt, 0) / this.samples.length,
            shoulderTilt: this.samples.reduce((sum, s) => sum + s.shoulderTilt, 0) / this.samples.length
        };

        // Set as baseline
        PostureAnalyzer.setBaseline(avgMetrics);

        console.log('Calibration complete. Baseline:', avgMetrics);

        if (this.onComplete) {
            this.onComplete(avgMetrics);
        }
    },

    /**
     * Cancel calibration
     */
    cancel() {
        this.isCalibrating = false;
        this.samples = [];
        this.currentSample = 0;
    },

    /**
     * Check if currently calibrating
     * @returns {boolean}
     */
    isActive() {
        return this.isCalibrating;
    }
};

// Make globally available
window.Calibration = Calibration;
