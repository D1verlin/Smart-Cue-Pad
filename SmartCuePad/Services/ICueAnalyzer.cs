using SmartCuePad.Models;

namespace SmartCuePad.Services;

public interface ICueAnalyzer
{
    /// <summary>
    /// Full pipeline: read audio stream → detect BPM → find cue points → return result.
    /// </summary>
    Task<AnalysisResult> AnalyzeAsync(Stream audioStream, string fileName);
}
