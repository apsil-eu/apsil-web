using System.Globalization;
using System.Text.Json.Serialization;

namespace Apsil.Api;

public sealed record HealthResponse(
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("service")] string Service,
    [property: JsonPropertyName("profile")] string Profile);

public sealed record ClockTimeResponse(
    [property: JsonPropertyName("server_utc_ms")] long ServerUtcMs,
    [property: JsonPropertyName("iso_utc")] string IsoUtc,
    [property: JsonPropertyName("protocol")] string Protocol);

public sealed record CristianSyncSample(
    double OffsetMs,
    double RttMs,
    string Source,
    DateTimeOffset SyncedAtUtc);

/// <summary>
/// Stateless Cristian time-synchronization contract (protocol: cristian-v1).
/// Zero personal data and zero game telemetry stored or returned.
/// </summary>
public static class ClockSyncContract
{
    public const string ProtocolId = "cristian-v1";

    public static ClockTimeResponse CreateServerTimeResponse(DateTimeOffset utcNow)
    {
        DateTimeOffset normalized = utcNow.ToUniversalTime();
        return new ClockTimeResponse(
            ServerUtcMs: normalized.ToUnixTimeMilliseconds(),
            IsoUtc: normalized.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture),
            Protocol: ProtocolId);
    }

    public static CristianSyncSample ComputeCristianSample(
        double t1ClientMs,
        double t2ServerMs,
        double t3ServerMs,
        double t4ClientMs,
        string? source = null)
    {
        double rtt = (t4ClientMs - t1ClientMs) - (t3ServerMs - t2ServerMs);
        if (double.IsNaN(rtt) || double.IsInfinity(rtt) || rtt < 0.0)
        {
            rtt = 0.0;
        }

        double offset = ((t2ServerMs - t1ClientMs) + (t3ServerMs - t4ClientMs)) * 0.5;
        if (double.IsNaN(offset) || double.IsInfinity(offset))
        {
            offset = 0.0;
        }

        string effectiveSource = string.IsNullOrWhiteSpace(source) ? "local" : source;
        return new CristianSyncSample(offset, rtt, effectiveSource, DateTimeOffset.UtcNow);
    }
}
