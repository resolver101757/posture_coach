/**
 * Camera Module - Handles camera access and stream management
 */

const Camera = {
    stream: null,
    currentFacing: 'user', // 'user' = front, 'environment' = back
    
    /**
     * Request camera permission and start stream
     * @param {string} facing - 'user' for front camera, 'environment' for back
     * @returns {Promise<MediaStream>}
     */
    async start(facing = 'user') {
        this.currentFacing = facing;
        
        // Stop existing stream if any
        if (this.stream) {
            this.stop();
        }
        
        const constraints = {
            video: {
                facingMode: facing,
                width: { ideal: 1280 },  // 720p for accuracy on Pixel 10 Pro XL
                height: { ideal: 720 },
                frameRate: { ideal: 30 }
            },
            audio: false
        };
        
        try {
            this.stream = await navigator.mediaDevices.getUserMedia(constraints);
            return this.stream;
        } catch (error) {
            console.error('Camera access error:', error);
            throw error;
        }
    },
    
    /**
     * Stop the camera stream
     */
    stop() {
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
            this.stream = null;
        }
    },
    
    /**
     * Switch between front and back camera
     * @returns {Promise<MediaStream>}
     */
    async switchCamera() {
        const newFacing = this.currentFacing === 'user' ? 'environment' : 'user';
        return await this.start(newFacing);
    },
    
    /**
     * Attach stream to a video element
     * @param {HTMLVideoElement} videoElement 
     */
    attachToVideo(videoElement) {
        if (this.stream && videoElement) {
            videoElement.srcObject = this.stream;
        }
    },
    
    /**
     * Check if camera permission is granted
     * @returns {Promise<string>} 'granted', 'denied', or 'prompt'
     */
    async checkPermission() {
        try {
            const result = await navigator.permissions.query({ name: 'camera' });
            return result.state;
        } catch (error) {
            // Fallback for browsers that don't support permissions API
            return 'prompt';
        }
    },
    
    /**
     * Get list of available cameras
     * @returns {Promise<MediaDeviceInfo[]>}
     */
    async getAvailableCameras() {
        const devices = await navigator.mediaDevices.enumerateDevices();
        return devices.filter(device => device.kind === 'videoinput');
    }
};

// Make globally available
window.Camera = Camera;
