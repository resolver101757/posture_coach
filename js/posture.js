/**
 * Posture Analysis Module - Angle calculations and posture classification
 */

const PostureAnalyzer = {
    // Calibrated baseline angles (set during calibration)
    baseline: {
        neckAngle: 0,
        shoulderTilt: 0
    },

    // Thresholds (degrees deviation from baseline)
    THRESHOLDS: {
        GOOD: 10,      // Within 10° of baseline
        WARNING: 20    // 10-20° is warning, >20° is bad
    },

    // Posture states
    STATES: {
        GOOD: 'good',
        WARNING: 'warning',
        BAD: 'bad'
    },

    /**
     * Calculate the midpoint between two landmarks
     * @param {Object} p1 - First point {x, y}
     * @param {Object} p2 - Second point {x, y}
     * @returns {Object} Midpoint {x, y}
     */
    midpoint(p1, p2) {
        return {
            x: (p1.x + p2.x) / 2,
            y: (p1.y + p2.y) / 2
        };
    },

    /**
     * Calculate angle from vertical (0° = perfectly vertical)
     * @param {Object} top - Top point {x, y}
     * @param {Object} bottom - Bottom point {x, y}
     * @returns {number} Angle in degrees
     */
    angleFromVertical(top, bottom) {
        // Calculate angle where 0° means top is directly above bottom
        const dx = top.x - bottom.x;
        const dy = bottom.y - top.y; // Inverted because Y increases downward

        // Angle from vertical axis
        const radians = Math.atan2(dx, dy);
        return radians * (180 / Math.PI);
    },

    /**
     * Calculate neck/head forward tilt
     * Uses ears and shoulders as reference points
     * @param {Object} upperBody - Upper body landmarks
     * @returns {number} Neck tilt angle in degrees
     */
    calculateNeckTilt(upperBody) {
        const earMid = this.midpoint(upperBody.leftEar, upperBody.rightEar);
        const shoulderMid = this.midpoint(upperBody.leftShoulder, upperBody.rightShoulder);

        return this.angleFromVertical(earMid, shoulderMid);
    },

    /**
     * Calculate shoulder level imbalance
     * @param {Object} upperBody - Upper body landmarks
     * @returns {number} Shoulder tilt in degrees
     */
    calculateShoulderTilt(upperBody) {
        const dx = upperBody.rightShoulder.x - upperBody.leftShoulder.x;
        const dy = upperBody.rightShoulder.y - upperBody.leftShoulder.y;

        const radians = Math.atan2(dy, dx);
        return radians * (180 / Math.PI);
    },

    /**
     * Calculate all posture metrics
     * @param {Object} upperBody - Upper body landmarks
     * @returns {Object} Posture metrics
     */
    calculateMetrics(upperBody) {
        if (!upperBody) {
            return null;
        }

        return {
            neckTilt: this.calculateNeckTilt(upperBody),
            shoulderTilt: this.calculateShoulderTilt(upperBody)
        };
    },

    /**
     * Set baseline posture from calibration
     * @param {Object} metrics - Posture metrics
     */
    setBaseline(metrics) {
        if (metrics) {
            this.baseline = {
                neckAngle: metrics.neckTilt,
                shoulderTilt: metrics.shoulderTilt
            };
            console.log('Baseline set:', this.baseline);
        }
    },

    /**
     * Classify posture based on deviation from baseline
     * @param {Object} metrics - Current posture metrics
     * @returns {Object} Posture state and deviations
     */
    classifyPosture(metrics) {
        if (!metrics) {
            return { state: this.STATES.GOOD, deviations: { neck: 0, shoulder: 0 } };
        }

        // Calculate deviations from baseline
        const neckDeviation = Math.abs(metrics.neckTilt - this.baseline.neckAngle);
        const shoulderDeviation = Math.abs(metrics.shoulderTilt - this.baseline.shoulderTilt);

        // Use the maximum deviation to determine state
        const maxDeviation = Math.max(neckDeviation, shoulderDeviation);

        let state;
        if (maxDeviation <= this.THRESHOLDS.GOOD) {
            state = this.STATES.GOOD;
        } else if (maxDeviation <= this.THRESHOLDS.WARNING) {
            state = this.STATES.WARNING;
        } else {
            state = this.STATES.BAD;
        }

        return {
            state: state,
            deviations: {
                neck: neckDeviation,
                shoulder: shoulderDeviation
            },
            metrics: {
                neckTilt: metrics.neckTilt,
                shoulderTilt: metrics.shoulderTilt
            }
        };
    },

    /**
     * Reset baseline to defaults
     */
    resetBaseline() {
        this.baseline = {
            neckAngle: 0,
            shoulderTilt: 0
        };
    }
};

// Make globally available
window.PostureAnalyzer = PostureAnalyzer;
