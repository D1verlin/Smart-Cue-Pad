namespace SmartCuePad.Services;

/// <summary>
/// Detects BPM using energy-onset auto-correlation on mono PCM samples.
/// Works well on electronic music (house, techno, drum &amp; bass) in the 60–200 BPM range.
/// </summary>
public class BpmDetector : IBpmDetector
{
    private const int WindowSize = 512;
    private const double MinBpm = 60.0;
    private const double MaxBpm = 200.0;

    public double Detect(float[] samples, int sampleRate)
    {
        if (samples.Length == 0) return 128.0; // sensible default

        // 1. Compute short-time energy per window
        var energies = ComputeWindowEnergy(samples);

        // 2. Compute spectral flux (energy difference between consecutive windows)
        var flux = ComputeFlux(energies);

        // 3. Apply adaptive threshold to find onset candidates
        var onsets = DetectOnsets(flux);

        // 4. Build onset interval histogram and find dominant BPM
        double bpm = EstimateBpmFromOnsets(onsets, sampleRate);

        // 5. Round to nearest 0.5
        return Math.Round(bpm * 2.0) / 2.0;
    }

    private static float[] ComputeWindowEnergy(float[] samples)
    {
        int count = samples.Length / WindowSize;
        var energy = new float[count];
        for (int i = 0; i < count; i++)
        {
            float sum = 0f;
            int offset = i * WindowSize;
            for (int j = 0; j < WindowSize; j++)
            {
                float s = samples[offset + j];
                sum += s * s;
            }
            energy[i] = sum / WindowSize;
        }
        return energy;
    }

    private static float[] ComputeFlux(float[] energy)
    {
        var flux = new float[energy.Length];
        for (int i = 1; i < energy.Length; i++)
        {
            float diff = energy[i] - energy[i - 1];
            flux[i] = diff > 0 ? diff : 0f; // half-wave rectify
        }
        return flux;
    }

    private static List<int> DetectOnsets(float[] flux)
    {
        // Adaptive threshold: local mean over ±20 frames + small offset
        var onsets = new List<int>();
        int window = 20;
        for (int i = window; i < flux.Length - window; i++)
        {
            float localMean = 0f;
            for (int k = i - window; k <= i + window; k++)
                localMean += flux[k];
            localMean /= (2 * window + 1);

            float threshold = localMean * 1.5f;
            if (flux[i] > threshold)
            {
                // Peak picking: ensure it's a local max
                bool isMax = true;
                for (int k = i - 2; k <= i + 2; k++)
                {
                    if (k != i && flux[k] >= flux[i]) { isMax = false; break; }
                }
                if (isMax) onsets.Add(i);
            }
        }
        return onsets;
    }

    private static double EstimateBpmFromOnsets(List<int> onsets, int sampleRate)
    {
        if (onsets.Count < 2) return 128.0;

        // Convert window indices to time in seconds
        double windowDurationSec = (double)WindowSize / sampleRate;

        // Build interval histogram (in ms, quantized to 5 ms bins)
        var histogram = new Dictionary<int, int>();
        double minIntervalMs = 60000.0 / MaxBpm;
        double maxIntervalMs = 60000.0 / MinBpm;

        for (int i = 0; i < onsets.Count; i++)
        {
            for (int j = i + 1; j < onsets.Count; j++)
            {
                double intervalMs = (onsets[j] - onsets[i]) * windowDurationSec * 1000.0;
                if (intervalMs > maxIntervalMs) break;
                if (intervalMs < minIntervalMs) continue;

                int bin = (int)(Math.Round(intervalMs / 5.0) * 5); // 5ms bin
                histogram[bin] = histogram.GetValueOrDefault(bin, 0) + 1;
            }
        }

        if (histogram.Count == 0) return 128.0;

        // Find the most common interval bin
        int dominantBin = histogram.MaxBy(kvp => kvp.Value).Key;
        double dominantIntervalMs = dominantBin + 2.5; // centre of bin
        double bpm = 60000.0 / dominantIntervalMs;

        // Fold into [60, 200] range (handle half/double tempo)
        while (bpm < MinBpm) bpm *= 2.0;
        while (bpm > MaxBpm) bpm /= 2.0;

        return bpm;
    }
}
