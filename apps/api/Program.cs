using System.Net;
using System.Reflection;
using System.Text.Json;
using Apsil.Api;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.HttpOverrides;

WebApplicationBuilder builder = WebApplication.CreateBuilder(args);

builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);
builder.Logging.AddFilter("System.Net.Http.HttpClient", LogLevel.Warning);

builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = 65536;
});

builder.Services.Configure<FormOptions>(options =>
{
    options.BufferBodyLengthLimit = 65536;
    options.ValueLengthLimit = 8192;
    options.MultipartBodyLengthLimit = 65536;
});

string rawProxyCidrs = Environment.GetEnvironmentVariable("APSIL_TRUSTED_PROXY_CIDRS") ?? string.Empty;
List<System.Net.IPNetwork> trustedProxyNetworks = new();
string[] proxyCidrEntries = string.IsNullOrWhiteSpace(rawProxyCidrs)
    ? new[] { "127.0.0.0/8", "172.16.0.0/12", "::1/128" }
    : rawProxyCidrs.Split(new[] { ',', ';', ' ' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
foreach (string cidr in proxyCidrEntries)
{
    trustedProxyNetworks.Add(System.Net.IPNetwork.Parse(cidr));
}
AuthEndpoints.ConfigureTrustedProxies(trustedProxyNetworks);

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.ForwardLimit = 1;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
    foreach (System.Net.IPNetwork net in trustedProxyNetworks)
    {
        options.KnownIPNetworks.Add(net);
    }
});

string buildProfile = typeof(Program).Assembly
    .GetCustomAttributes<AssemblyMetadataAttribute>()
    .FirstOrDefault(attr => string.Equals(attr.Key, "BuildProfile", StringComparison.Ordinal))
    ?.Value ?? "public-local";

if (string.IsNullOrWhiteSpace(buildProfile))
{
    buildProfile = "public-local";
}

string authStoreMode = Environment.GetEnvironmentVariable("APSIL_AUTH_STORE") ?? string.Empty;
string dbConn = Environment.GetEnvironmentVariable("APSIL_DB_CONNECTION") ?? string.Empty;
bool enableMemoryStore = string.Equals(authStoreMode, "memory", StringComparison.OrdinalIgnoreCase);

if (enableMemoryStore && builder.Environment.IsProduction())
{
    throw new InvalidOperationException("APSIL_AUTH_STORE=memory is forbidden in Production.");
}

IApsilAuthStore? authStore = null;
if (enableMemoryStore)
{
    authStore = new InMemoryAuthStore();
}
else if (!string.IsNullOrWhiteSpace(dbConn))
{
    authStore = new PostgresAuthStore(dbConn);
}
await using IAsyncDisposable? disposableAuthStore = authStore as IAsyncDisposable;

if (authStore is not null)
{
    builder.Services.AddSingleton(authStore);
    builder.Services.AddHostedService<AuthMaintenanceService>();
}

using Es256JwtService jwtService = new(
    Environment.GetEnvironmentVariable("APSIL_JWT_ES256_PEM_B64"),
    Environment.GetEnvironmentVariable("APSIL_JWT_ES256_PEM"),
    allowEphemeralKey: builder.Environment.IsDevelopment());

List<IApiExtensionModule> extensionModules = ApiExtensionRegistry.CreateAll();
foreach (IApiExtensionModule ext in extensionModules)
{
    ext.ConfigureJwt(jwtService, allowEphemeralKey: builder.Environment.IsDevelopment());
}

string rawAdminIds = Environment.GetEnvironmentVariable("APSIL_ADMIN_DISCORD_IDS") ?? string.Empty;
HashSet<string> adminDiscordIds = new(
    rawAdminIds.Split(new[] { ',', ';', ' ' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries),
    StringComparer.Ordinal);

AuthOptions authOptions = new(
    DiscordClientId: Environment.GetEnvironmentVariable("DISCORD_CLIENT_ID") ?? string.Empty,
    DiscordClientSecret: Environment.GetEnvironmentVariable("DISCORD_CLIENT_SECRET") ?? string.Empty,
    DiscordRedirectUri: Environment.GetEnvironmentVariable("DISCORD_REDIRECT_URI") ?? "https://portal.apsil.eu/api/auth/discord/callback",
    PortalUrl: Environment.GetEnvironmentVariable("APSIL_PORTAL_URL") ?? "https://portal.apsil.eu/",
    CookieDomain: Environment.GetEnvironmentVariable("APSIL_COOKIE_DOMAIN"),
    WebAuthnRpId: Environment.GetEnvironmentVariable("APSIL_WEBAUTHN_RP_ID"),
    AdminDiscordIds: adminDiscordIds,
    BuildProfile: buildProfile,
    EnableMemoryTestRoutes: enableMemoryStore && !builder.Environment.IsProduction());

WebAuthnService webAuthnService = new(authOptions.PortalUrl, authOptions.WebAuthnRpId);

foreach (IApiExtensionModule ext in extensionModules)
{
    ext.ConfigureServices(builder);
}

WebApplication app = builder.Build();

if (jwtService.IsEphemeral)
{
    app.Logger.LogWarning("APSIL_JWT_ES256_PEM_B64 is not set; using an ephemeral in-memory ES256 key (Development only).");
}

app.UseForwardedHeaders();

if (authStore is not null)
{
    try
    {
        await authStore.EnsureSchemaAsync();
        app.Logger.LogInformation("Auth store initialized (mode={Mode}, ready={Ready}).", enableMemoryStore ? "memory" : "postgres", authStore.IsReady);
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Failed to initialize auth store schema; /health and /time remain active.");
    }
}

app.Use(async (HttpContext context, RequestDelegate next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Referrer-Policy"] = "no-referrer";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    try
    {
        await next(context);
    }
    catch (BadHttpRequestException ex) when (!context.Response.HasStarted)
    {
        int code = ex.StatusCode == StatusCodes.Status413PayloadTooLarge
            ? StatusCodes.Status413PayloadTooLarge
            : StatusCodes.Status400BadRequest;
        context.Response.StatusCode = code;
        context.Response.ContentType = "application/json; charset=utf-8";
        OAuthErrorResponse err = code == StatusCodes.Status413PayloadTooLarge
            ? new("payload_too_large", "Request body exceeds maximum allowed size.")
            : new("invalid_request", "Malformed HTTP request body.");
        await context.Response.WriteAsync(JsonSerializer.Serialize(err), context.RequestAborted);
    }
    catch (JsonException) when (!context.Response.HasStarted)
    {
        context.Response.StatusCode = StatusCodes.Status400BadRequest;
        context.Response.ContentType = "application/json; charset=utf-8";
        await context.Response.WriteAsync(
            JsonSerializer.Serialize(new OAuthErrorResponse("invalid_request", "Malformed JSON body.")),
            context.RequestAborted);
    }
});

foreach (IApiExtensionModule ext in extensionModules)
{
    ext.ConfigureMiddleware(app);
}

app.MapGet("/healthz", () =>
    (authStore is not null && authStore.IsReady)
        ? Results.Text("ok", "text/plain")
        : Results.Text("unready", "text/plain", statusCode: StatusCodes.Status503ServiceUnavailable));

app.MapGet("/health", () =>
    Results.Ok(new HealthAuthResponse("ok", "apsil-api", buildProfile, authStore?.IsReady ?? false)));

app.MapGet("/time", (HttpContext context) =>
{
    context.Response.Headers.CacheControl = "no-store";
    return Results.Ok(ClockSyncContract.CreateServerTimeResponse(DateTimeOffset.UtcNow));
});

AuthEndpoints.Map(app, authStore, jwtService, webAuthnService, authOptions);

foreach (IApiExtensionModule ext in extensionModules)
{
    await ext.InitializeAndMapAsync(app, authStore, jwtService, authOptions, dbConn, enableMemoryStore);
}

try
{
    await app.RunAsync();
}
finally
{
    foreach (IApiExtensionModule ext in extensionModules)
    {
        await ext.DisposeAsync();
    }
}

internal sealed class AuthMaintenanceService(IApsilAuthStore store, ILogger<AuthMaintenanceService> logger) : BackgroundService
{
    private static readonly TimeSpan RetryInterval = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan PurgeInterval = TimeSpan.FromMinutes(15);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!store.IsReady)
        {
            using PeriodicTimer retryTimer = new(RetryInterval);
            while (!store.IsReady && await retryTimer.WaitForNextTickAsync(stoppingToken))
            {
                try
                {
                    await store.EnsureSchemaAsync(stoppingToken);
                    if (store.IsReady)
                    {
                        logger.LogInformation("Auth store schema initialized on background retry.");
                    }
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    return;
                }
                catch (Exception ex)
                {
                    logger.LogWarning(ex, "Background auth store schema retry failed.");
                }
            }
        }

        using PeriodicTimer purgeTimer = new(PurgeInterval);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                int purged = await store.PurgeExpiredAsync(stoppingToken);
                if (purged > 0)
                {
                    logger.LogInformation("Purged {Count} expired auth rows.", purged);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Periodic auth purge failed.");
            }

            try
            {
                if (!await purgeTimer.WaitForNextTickAsync(stoppingToken))
                {
                    return;
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
        }
    }
}
