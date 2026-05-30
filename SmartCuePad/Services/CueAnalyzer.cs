using NAudio.Wave;
using SmartCuePad.Models;

namespace SmartCuePad.Services;

/// <summary>
/// Orchestrates audio decoding (NAudio), BPM detection and cue point analysis.
/// Audio is decoded to mono 44100 Hz float[] for processing.
/// </summary>
public class CueAnalyzer : ICueAnalyzer
{
    private readonly IBpmDetector _bpmDetector;
    private readonly IPeakFinder _peakFinder;
    private readonly ILogger<CueAnalyzer> _logger;

    public CueAnalyzer(IBpmDetector bpmDetector, IPeakFinder peakFinder, ILogger<CueAnalyzer> logger)
    {
        _bpmDetector = bpmDetector;
        _peakFinder  = peakFinder;
        _logger      = logger;
    }

    public async Task<AnalysisResult> AnalyzeAsync(Stream audioStream, string fileName)
    {
        // Copy to MemoryStream so NAudio can seek
        using var ms = new MemoryStream();
        await audioStream.CopyToAsync(ms);
        ms.Position = 0;

        string ext = Path.GetExtension(fileName).ToLowerInvariant();
        _logger.LogInformation("Analyzing track: {File} ({Ext})", fileName, ext);

        float[] samples;
        int sampleRate;
        double durationSeconds;

        try
        {
            (samples, sampleRate, durationSeconds) = DecodeToMono(ms, ext);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to decode audio file: {File}", fileName);
            throw new InvalidOperationException($"Unable to decode audio file '{fileName}'. " +
                "Ensure it is a valid MP3, WAV, M4A or AAC file.", ex);
        }

        _logger.LogInformation("Decoded {Samples} samples at {Rate} Hz, duration {Dur:F1}s",
            samples.Length, sampleRate, durationSeconds);

        double bpm = _bpmDetector.Detect(samples, sampleRate);
        _logger.LogInformation("Detected BPM: {Bpm}", bpm);

        var cuePoints = _peakFinder.FindCuePoints(samples, sampleRate, bpm);
        _logger.LogInformation("Found {Count} cue points", cuePoints.Count);

        string trackTitle = Path.GetFileNameWithoutExtension(fileName);

        return new AnalysisResult
        {
            Bpm            = bpm,
            DurationSeconds = durationSeconds,
            CuePoints      = cuePoints,
            TrackTitle     = trackTitle,
            Format         = ext.TrimStart('.'),
            SessionKey     = Guid.NewGuid().ToString("N")
        };
    }

    /// <summary>
    /// Decodes any supported audio format to a flat mono float[] using NAudio.
    /// Supports MP3, WAV and (on Windows via Media Foundation) M4A / AAC.
    /// </summary>
    private static (float[] samples, int sampleRate, double duration) DecodeToMono(Stream stream, string ext)
    {
        WaveStream reader = ext switch
        {
            ".mp3" => new Mp3FileReader(stream),
            ".wav" => new WaveFileReader(stream),
            ".m4a" or ".aac" => new MediaFoundationReader(CreateTempFile(stream, ext)),
            _ => throw new NotSupportedException($"Unsupported format: {ext}")
        };

        using (reader)
        {
            // Resample to 44100 Hz mono for uniform processing
            var targetFormat = new WaveFormat(44100, 1);
            using var resampler = new MediaFoundationResampler(reader, targetFormat)
            {
                ResamplerQuality = 60
            };

            var sampleProvider = resampler.ToSampleProvider();
            var allSamples = new List<float>(44100 * 60); // pre-alloc for ~60s
            var buffer = new float[4096];
            int read;
            while ((read = sampleProvider.Read(buffer, 0, buffer.Length)) > 0)
                allSamples.AddRange(buffer.AsSpan(0, read).ToArray());

            double duration = reader.TotalTime.TotalSeconds;
            return (allSamples.ToArray(), 44100, duration);
        }
    }

    /// <summary>
    /// Media Foundation cannot read from an arbitrary Stream — writes to a temp file first.
    /// </summary>
    private static string CreateTempFile(Stream stream, string ext)
    {
        string tempPath = Path.Combine(Path.GetTempPath(), $"scp_{Guid.NewGuid():N}{ext}");
        using var fs = File.Create(tempPath);
        stream.CopyTo(fs);
        return tempPath;
    }
}
