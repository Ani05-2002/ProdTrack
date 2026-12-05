
let audioContext = null;

// Enable audio after a user interaction.

export async function enableBreakSound() {

    try {

        const AudioContextClass =
            window.AudioContext ||
            window.webkitAudioContext;

        if (!AudioContextClass) return false;

        if (!audioContext ||
            audioContext.state === "closed") {

            audioContext = new AudioContextClass();
        }

        if (audioContext.state !== "running") {
            await audioContext.resume();
        }

        return audioContext.state === "running";

    } catch {
        return false;
    }
}

export function isBreakSoundEnabled() {

    return audioContext?.state === "running";
}

// Play a short reminder or overdue alert.

export function playBreakSound(overdue = false) {

    if (!isBreakSoundEnabled()) return false;

    try {

        const context = audioContext;

        const notes = overdue
            ? [660, 880, 660]
            : [880, 1040];

        notes.forEach((frequency, index) => {

            const oscillator =
                context.createOscillator();

            const gain =
                context.createGain();

            const start =
                context.currentTime + index * 0.3;

            oscillator.type = "sine";

            oscillator.frequency.value = frequency;

            gain.gain.setValueAtTime(
                0.001,
                start
            );

            gain.gain.exponentialRampToValueAtTime(
                0.15,
                start + 0.03
            );

            gain.gain.exponentialRampToValueAtTime(
                0.001,
                start + 0.22
            );

            oscillator.connect(gain);

            gain.connect(context.destination);

            oscillator.start(start);

            oscillator.stop(start + 0.25);

            oscillator.onended = () => {
                oscillator.disconnect();
                gain.disconnect();
            };
        });

        return true;

    } catch {
        return false;
    }
}
