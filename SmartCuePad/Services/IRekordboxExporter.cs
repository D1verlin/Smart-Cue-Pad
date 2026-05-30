using SmartCuePad.Models;

namespace SmartCuePad.Services;

public interface IRekordboxExporter
{
    /// <summary>
    /// Generates a Rekordbox-compatible XML string from the export request.
    /// </summary>
    string GenerateXml(ExportRequest request);
}
