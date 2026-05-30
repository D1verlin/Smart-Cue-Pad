using System.Text;
using System.Xml;
using SmartCuePad.Models;

namespace SmartCuePad.Services;

/// <summary>
/// Generates a Rekordbox 6.x-compatible XML file.
/// Uses MemoryStream + UTF-8 StreamWriter to ensure correct encoding declaration.
/// </summary>
public class RekordboxExporter : IRekordboxExporter
{
    private static readonly Dictionary<string, (int r, int g, int b)> TypeColors = new()
    {
        { "Intro",     (255, 184,   0) },
        { "Drop",      (255,  61, 110) },
        { "Breakdown", ( 77, 142, 255) },
        { "Outro",     (  0, 196, 122) },
        { "Hot Cue",   (168,  85, 247) },
    };

    public string GenerateXml(ExportRequest request)
    {
        using var ms  = new MemoryStream();
        using var sw  = new StreamWriter(ms, new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));
        var settings = new XmlWriterSettings
        {
            Indent            = true,
            IndentChars       = "  ",
            Encoding          = new UTF8Encoding(true),
            OmitXmlDeclaration = false,
            CloseOutput       = false,
        };

        using (var writer = XmlWriter.Create(sw, settings))
        {
            writer.WriteStartDocument();

            writer.WriteStartElement("DJ_PLAYLISTS");
            writer.WriteAttributeString("Version", "1.0.0");

            writer.WriteStartElement("PRODUCT");
            writer.WriteAttributeString("Name",    "Smart Cue Pad");
            writer.WriteAttributeString("Version", "1.0");
            writer.WriteAttributeString("Company", "SmartCuePad");
            writer.WriteEndElement();

            writer.WriteStartElement("COLLECTION");
            writer.WriteAttributeString("Entries", "1");

            writer.WriteStartElement("TRACK");
            writer.WriteAttributeString("TrackID",    "1");
            writer.WriteAttributeString("Name",       request.TrackTitle);
            writer.WriteAttributeString("Artist",     request.Artist);
            writer.WriteAttributeString("TotalTime",  ((int)Math.Ceiling(request.DurationSeconds)).ToString());
            writer.WriteAttributeString("AverageBpm", request.Bpm.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
            writer.WriteAttributeString("Kind",       "Audio File");

            // Beatgrid
            writer.WriteStartElement("TEMPO");
            writer.WriteAttributeString("Inizio",  "0.000");
            writer.WriteAttributeString("Bpm",     request.Bpm.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
            writer.WriteAttributeString("Metro",   "4/4");
            writer.WriteAttributeString("Battito", "1");
            writer.WriteEndElement();

            // Cue points
            for (int i = 0; i < request.CuePoints.Count; i++)
            {
                var cp = request.CuePoints[i];
                var (r, g, b) = TypeColors.GetValueOrDefault(cp.Type, (255, 255, 255));

                writer.WriteStartElement("POSITION_MARK");
                writer.WriteAttributeString("Name",  cp.Label);
                writer.WriteAttributeString("Type",  "0");
                writer.WriteAttributeString("Start", cp.TimeSeconds.ToString("F3", System.Globalization.CultureInfo.InvariantCulture));
                writer.WriteAttributeString("Num",   i < 8 ? i.ToString() : "-1");
                writer.WriteAttributeString("Red",   r.ToString());
                writer.WriteAttributeString("Green", g.ToString());
                writer.WriteAttributeString("Blue",  b.ToString());
                writer.WriteEndElement();
            }

            writer.WriteEndElement(); // TRACK
            writer.WriteEndElement(); // COLLECTION
            writer.WriteEndElement(); // DJ_PLAYLISTS
            writer.WriteEndDocument();
        }

        sw.Flush();
        return Encoding.UTF8.GetString(ms.ToArray());
    }
}
