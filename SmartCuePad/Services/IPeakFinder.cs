using SmartCuePad.Models;

namespace SmartCuePad.Services;

public interface IPeakFinder
{
    /// <summary>
    /// Finds structural sections (intro, drops, breakdowns, outro) in the track.
    /// </summary>
    List<CuePoint> FindCuePoints(float[] samples, int sampleRate, double bpm);
}
