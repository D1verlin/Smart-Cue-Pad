using SmartCuePad.Models;

namespace SmartCuePad.Services;

/// <summary>
/// Analyses RMS energy across 8-bar phrases to identify structural sections.
/// Robust fallback strategy guarantees ≥3 cue points on any track.
/// </summary>
public class PeakFinder : IPeakFinder
{
    private static readonly Dictionary<string, string> TypeColors = new()
    {
        { "Intro",      "#ffb800" },
        { "Drop",       "#ff3d6e" },
        { "Breakdown",  "#4d8eff" },
        { "Outro",      "#00c47a" },
        { "Hot Cue",    "#a855f7" }
    };

    public List<CuePoint> FindCuePoints(float[] samples, int sampleRate, double bpm)
    {
        if (samples.Length == 0 || bpm <= 0)
            return GenerateFallbackCues(samples.Length, sampleRate, 128.0);

        double beatsPerPhrase = 16.0; // 4 bars × 4 beats for finer resolution
        double phraseDurationSec = beatsPerPhrase / (bpm / 60.0);
        int phraseSamples = (int)(phraseDurationSec * sampleRate);

        if (phraseSamples <= 0)
            return GenerateFallbackCues(samples.Length, sampleRate, bpm);

        int phraseCount = samples.Length / phraseSamples;

        if (phraseCount < 2)
            return GenerateFallbackCues(samples.Length, sampleRate, bpm);

        // ── 1. Compute RMS per phrase ────────────────────────────────────────
        double[] rms = new double[phraseCount];
        for (int p = 0; p < phraseCount; p++)
        {
            int offset = p * phraseSamples;
            int len = Math.Min(phraseSamples, samples.Length - offset);
            double sumSq = 0;
            for (int i = 0; i < len; i++)
                sumSq += (double)samples[offset + i] * samples[offset + i];
            rms[p] = Math.Sqrt(sumSq / len);
        }

        // ── 2. Normalize and Smooth ──────────────────────────────────────────
        double maxRms = rms.Max();
        double minRms = rms.Min();
        double range  = maxRms - minRms;
        double[] norm = range > 1e-6
            ? rms.Select(r => (r - minRms) / range).ToArray()
            : rms.Select(_ => 0.5).ToArray();

        // Apply 3-point moving average to smooth out sudden clicks
        double[] smoothed = new double[phraseCount];
        for (int p = 0; p < phraseCount; p++)
        {
            double sum = norm[p];
            int count = 1;
            if (p > 0) { sum += norm[p - 1]; count++; }
            if (p < phraseCount - 1) { sum += norm[p + 1]; count++; }
            smoothed[p] = sum / count;
        }

        // ── 3. State machine classification ─────────────────────────────────
        var sections = new List<(int idx, string type)> { (0, "Intro") };

        // Adaptive thresholds (percentile-based on smoothed)
        double sorted50 = Percentile(smoothed, 50);
        double sorted75 = Percentile(smoothed, 75);
        double dropThresh      = sorted75 * 0.90;   // High energy required
        double breakdownThresh = sorted50 * 0.80;   // Drop in energy

        string state = "intro";
        for (int p = 1; p < phraseCount; p++)
        {
            double delta = smoothed[p] - smoothed[p - 1];

            switch (state)
            {
                case "intro":
                    // To transition to a drop, we want high energy AND a noticeable positive jump
                    if (smoothed[p] >= dropThresh && delta >= 0.05)
                    {
                        sections.Add((p, "Drop"));
                        state = "drop";
                    }
                    break;

                case "drop":
                    // To transition to a breakdown, energy must drop significantly
                    if (smoothed[p] <= breakdownThresh && delta <= -0.02)
                    {
                        sections.Add((p, "Breakdown"));
                        state = "breakdown";
                    }
                    break;

                case "breakdown":
                    if (smoothed[p] >= dropThresh && delta >= 0.05)
                    {
                        sections.Add((p, "Drop"));
                        state = "drop";
                    }
                    break;
            }

            // Outro: last ~4 phrases (since we halved phrase length)
            if (p == phraseCount - 4)
            {
                if (smoothed[p] <= breakdownThresh)
                    sections.Add((p, "Outro"));
                else
                    sections.Add((phraseCount - 1, "Outro"));
                break;
            }
        }

        // ── 4. Ensure we have enough cue points ─────────────────────────────
        if (sections.Count < 3)
        {
            // Fallback: add cues at 25%, 50%, 75%
            foreach (int pct in new[] { 25, 50, 75 })
            {
                int idx = phraseCount * pct / 100;
                if (!sections.Any(s => s.idx == idx))
                {
                    string lbl = pct == 50 ? "Drop" : pct == 75 ? "Breakdown" : "Intro";
                    sections.Add((idx, lbl));
                }
            }
        }

        // ── 5. Convert to CuePoint objects ──────────────────────────────────
        return sections
            .DistinctBy(x => x.Item1)
            .OrderBy(x => x.Item1)
            .Select((x, i) => new CuePoint
            {
                Id          = i + 1,
                TimeSeconds = Math.Round(x.Item1 * phraseDurationSec, 3),
                Label       = x.Item2,
                Type        = x.Item2,
                Color       = TypeColors.GetValueOrDefault(x.Item2, "#ffffff"),
                BeatNumber  = (int)(x.Item1 * beatsPerPhrase) + 1,
            })
            .ToList();
    }

    /// <summary>Returns evenly-spaced fallback cues when structure analysis fails.</summary>
    private static List<CuePoint> GenerateFallbackCues(int sampleCount, int sampleRate, double bpm)
    {
        double totalSec = sampleCount > 0 && sampleRate > 0
            ? (double)sampleCount / sampleRate : 200.0;

        var labels = new[] { "Intro", "Drop", "Breakdown", "Outro" };
        var colors = new[] { "#ffb800", "#ff3d6e", "#4d8eff", "#00c47a" };
        var result = new List<CuePoint>();
        for (int i = 0; i < labels.Length; i++)
        {
            result.Add(new CuePoint
            {
                Id          = i + 1,
                TimeSeconds = Math.Round(totalSec * i / labels.Length, 3),
                Label       = labels[i],
                Type        = labels[i],
                Color       = colors[i],
                BeatNumber  = 1,
            });
        }
        return result;
    }

    private static double Percentile(double[] data, int pct)
    {
        var sorted = data.OrderBy(x => x).ToArray();
        int idx = (int)Math.Ceiling(sorted.Length * pct / 100.0) - 1;
        return sorted[Math.Clamp(idx, 0, sorted.Length - 1)];
    }
}
