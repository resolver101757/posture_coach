/**
 * Alerts Module - Voice alerts and vibration feedback
 */

const Alerts = {
    isMuted: false,
    synth: window.speechSynthesis,
    lastAlertTime: 0,
    alertCooldown: 10000,  // 10 seconds between alerts
    badPostureStartTime: null,
    badPostureThreshold: 5000,  // 5 seconds of bad posture before alert

    /**
     * Initialize the alerts system
     */
    init() {
        // Pre-warm speech synthesis
        if (this.synth) {
            const warmup = new SpeechSynthesisUtterance('');
            warmup.volume = 0;
            this.synth.speak(warmup);
        }
    },

    /**
     * Speak the posture reminder
     */
    speak() {
        if (this.isMuted || !this.synth) return;

        // Cancel any ongoing speech
        this.synth.cancel();

        const utterance = new SpeechSynthesisUtterance('Check your posture');
        utterance.rate = 0.9;
        utterance.pitch = 1;
        utterance.volume = 0.8;

        // Try to use a pleasant voice
        const voices = this.synth.getVoices();
        const preferredVoice = voices.find(v =>
            v.lang.startsWith('en') && v.name.includes('Female')
        ) || voices.find(v => v.lang.startsWith('en'));

        if (preferredVoice) {
            utterance.voice = preferredVoice;
        }

        this.synth.speak(utterance);
    },

    /**
     * Trigger vibration if supported
     */
    vibrate() {
        if (this.isMuted) return;

        if ('vibrate' in navigator) {
            navigator.vibrate([200, 100, 200]);
        }
    },

    /**
     * Trigger full alert (voice + vibration)
     */
    triggerAlert() {
        const now = Date.now();

        // Check cooldown
        if (now - this.lastAlertTime < this.alertCooldown) {
            return false;
        }

        this.lastAlertTime = now;
        this.speak();
        this.vibrate();

        console.log('Alert triggered');
        return true;
    },

    /**
     * Update bad posture tracking
     * @param {string} postureState - 'good', 'warning', or 'bad'
     * @returns {boolean} True if alert should be triggered
     */
    updatePostureState(postureState) {
        const now = Date.now();

        if (postureState === 'bad') {
            // Start tracking bad posture if not already
            if (!this.badPostureStartTime) {
                this.badPostureStartTime = now;
            }

            // Check if bad posture has been held long enough
            const badDuration = now - this.badPostureStartTime;
            if (badDuration >= this.badPostureThreshold) {
                return this.triggerAlert();
            }
        } else {
            // Reset bad posture tracking
            this.badPostureStartTime = null;
        }

        return false;
    },

    /**
     * Toggle mute state
     * @returns {boolean} New mute state
     */
    toggleMute() {
        this.isMuted = !this.isMuted;

        if (this.isMuted) {
            this.synth.cancel();
            navigator.vibrate?.(0); // Cancel vibration
        }

        return this.isMuted;
    },

    /**
     * Set mute state
     * @param {boolean} muted
     */
    setMuted(muted) {
        this.isMuted = muted;

        if (this.isMuted) {
            this.synth.cancel();
        }
    },

    /**
     * Reset alert timing
     */
    reset() {
        this.badPostureStartTime = null;
        this.lastAlertTime = 0;
    },

    /**
     * Get remaining time until bad posture triggers alert
     * @returns {number} Milliseconds remaining, or null if not in bad posture
     */
    getTimeUntilAlert() {
        if (!this.badPostureStartTime) return null;

        const elapsed = Date.now() - this.badPostureStartTime;
        return Math.max(0, this.badPostureThreshold - elapsed);
    }
};

// Make globally available
window.Alerts = Alerts;
