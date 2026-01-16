/**
 * Device Orientation Module - Track phone tilt to improve posture detection
 */

const Orientation = {
    isSupported: false,
    isActive: false,
    currentOrientation: {
        alpha: 0,  // Compass direction
        beta: 0,   // Front-to-back tilt (-180 to 180)
        gamma: 0   // Left-to-right tilt (-90 to 90)
    },
    onUpdate: null,

    /**
     * Check if device orientation is supported
     * @returns {boolean}
     */
    checkSupport() {
        this.isSupported = 'DeviceOrientationEvent' in window;
        return this.isSupported;
    },

    /**
     * Request permission for device orientation (iOS 13+ requirement)
     * @returns {Promise<boolean>}
     */
    async requestPermission() {
        // iOS 13+ requires explicit permission request
        if (typeof DeviceOrientationEvent !== 'undefined' &&
            typeof DeviceOrientationEvent.requestPermission === 'function') {
            try {
                const response = await DeviceOrientationEvent.requestPermission();
                return response === 'granted';
            } catch (error) {
                console.error('Orientation permission error:', error);
                return false;
            }
        }

        // Android and other platforms don't need explicit permission
        return this.isSupported;
    },

    /**
     * Start listening to orientation changes
     * @param {Function} onUpdate - Callback with orientation data
     */
    start(onUpdate) {
        if (!this.isSupported) {
            console.warn('Device orientation not supported');
            return false;
        }

        this.onUpdate = onUpdate;
        this.isActive = true;

        window.addEventListener('deviceorientation', this.handleOrientation.bind(this));
        return true;
    },

    /**
     * Stop listening to orientation changes
     */
    stop() {
        this.isActive = false;
        window.removeEventListener('deviceorientation', this.handleOrientation.bind(this));
    },

    /**
     * Handle device orientation event
     * @param {DeviceOrientationEvent} event 
     */
    handleOrientation(event) {
        if (!this.isActive) return;

        this.currentOrientation = {
            alpha: event.alpha || 0,
            beta: event.beta || 0,
            gamma: event.gamma || 0
        };

        if (this.onUpdate) {
            this.onUpdate(this.currentOrientation);
        }
    },

    /**
     * Determine device position based on orientation
     * @returns {string} 'upright', 'flat', 'tilted'
     */
    getDevicePosition() {
        const { beta } = this.currentOrientation;

        // Beta: front-to-back tilt
        // ~0° = flat on table
        // ~90° = upright (portrait, standing)
        // ~-90° = upside down upright

        const absBeta = Math.abs(beta);

        if (absBeta < 30) {
            return 'flat';
        } else if (absBeta > 60 && absBeta < 120) {
            return 'upright';
        } else {
            return 'tilted';
        }
    },

    /**
     * Check if device position is suitable for posture detection
     * Phone should be somewhat upright to see seated user
     * @returns {boolean}
     */
    isPositionSuitable() {
        const position = this.getDevicePosition();
        return position === 'upright' || position === 'tilted';
    },

    /**
     * Get adjustment factor based on device tilt
     * Can be used to adjust posture thresholds when phone is tilted
     * @returns {number} Factor 0-1, where 1 = perfect upright
     */
    getTiltAdjustmentFactor() {
        const { beta } = this.currentOrientation;
        const idealAngle = 90; // Perfectly upright
        const deviation = Math.abs(Math.abs(beta) - idealAngle);

        // Return factor from 1 (at ideal) to 0.5 (at 45° deviation)
        return Math.max(0.5, 1 - (deviation / 90));
    }
};

// Make globally available
window.Orientation = Orientation;
