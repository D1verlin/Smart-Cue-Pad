using SmartCuePad.Models;

namespace SmartCuePad.Services;

public interface IBpmDetector
{
    /// <summary>
    /// Analyzes the PCM float samples and returns the detected BPM.
    /// </summary>
    double Detect(float[] samples, int sampleRate);
}
