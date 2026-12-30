using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Primitives;
using Fido2NetLib;

namespace Apsil.Api;

public sealed record AuthOptions(
    string DiscordClientId,
    string DiscordClientSecret,
    string DiscordRedirectUri,
    string PortalUrl,
    string? CookieDomain,
    string? WebAuthnRpId,
    HashSet<string> AdminDiscordIds,
    string BuildProfile,
    bool EnableMemoryTestRoutes)
{
    public bool DiscordConfigured =>
        !string.IsNullOrWhiteSpace(DiscordClientId) &&
        !string.IsNullOrWhiteSpace(DiscordClientSecret) &&
        !string.IsNullOrWhiteSpace(DiscordRedirectUri);
}

public static class AuthEndpoints
{
    public const string SessionCookieName = "apsil_session";
    public const string PendingUserCodeCookieName = "apsil_pending_uc";
    public const string OAuthStateCookieName = "apsil_oauth_state";
    private const string HostCookiePrefix = "__Host-";
    public const string CsrfHeaderName = "X-Apsil-Csrf";
    public const string DefaultAgentClientId = "apsil-agent";
    public const string DefaultAgentScope = "device:pair profile:read";
    public const string DeviceCodeGrantType = "urn:ietf:params:oauth:grant-type:device_code";
    private const int AuditLogRetentionDays = 180;
    private const int ExportAuditLogMaxRows = 1000;
    private const int MaxRateBuckets = 8192;

    private static readonly TimeSpan WebSessionTtl = TimeSpan.FromDays(7);
    private static readonly TimeSpan OAuthStateTtl = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan WebAuthnChallengeTtl = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan DeviceCodeTtl = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan AccessTokenTtl = TimeSpan.FromMinutes(15);
    private static readonly TimeSpan RefreshTokenTtl = TimeSpan.FromDays(30);

    private static readonly DateTimeOffset StartedAtUtc = DateTimeOffset.UtcNow;

    private static readonly HashSet<string> AllowedPrivacyLevels = new(StringComparer.Ordinal)
    {
        "Exact", "Approx", "Zone", "Statut"
    };

    private static readonly HashSet<string> AllowedRoles = new(StringComparer.Ordinal)
    {
        "user", "tester", "admin"
    };

    private static string ResolveScopesForRole(string role) => role switch
    {
        "admin" => "device:pair profile:read lab:access admin:users",
        "tester" => "device:pair profile:read lab:access",
        _ => DefaultAgentScope
    };

    private static readonly Regex UserCodeRegex = new(@"^[A-Z0-9]{4}-[A-Z0-9]{4}$", RegexOptions.Compiled);
    private static readonly byte[] RateLimitHmacKey = RandomNumberGenerator.GetBytes(32);
    private static readonly ConcurrentDictionary<string, RateBucket> RateBuckets = new(StringComparer.Ordinal);
    private static readonly Lock RateEvictLock = new();
    private static long _lastBucketSweepMs;
    private static volatile IPNetwork[] _trustedProxyNetworks = new[]
    {
        IPNetwork.Parse("127.0.0.0/8"),
        IPNetwork.Parse("172.16.0.0/12"),
        IPNetwork.Parse("::1/128")
    };
    private static readonly HttpClient DiscordHttp = new() { Timeout = TimeSpan.FromSeconds(10) };

    private sealed class RateBucket
    {
        public readonly Queue<long> Timestamps = new();
        public long WindowMs;
        public long LastSeenMs;
    }

    public static void ConfigureTrustedProxies(IEnumerable<IPNetwork> networks)
    {
        IPNetwork[] snapshot = networks.ToArray();
        if (snapshot.Length > 0)
        {
            _trustedProxyNetworks = snapshot;
        }
    }

    public static string SanitizeLabel(string? raw, string fallback, int maxLen = 48)
    {
        if (string.IsNullOrEmpty(raw)) return fallback;
        StringBuilder sb = new(Math.Min(raw.Length, maxLen));
        foreach (char c in raw)
        {
            if (char.IsControl(c)) continue;
            if (c is '\u200B' or '\u200C' or '\u200D' or '\u200E' or '\u200F' or '\u061C' or '\uFEFF') continue;
            if (c is >= '\u202A' and <= '\u202E') continue;
            if (c is >= '\u2066' and <= '\u2069') continue;
            sb.Append(c);
        }
        string clean = sb.ToString().Trim();
        if (clean.Length == 0) return fallback;
        return clean.Length > maxLen ? clean.Substring(0, maxLen) : clean;
    }

    public static void Map(WebApplication app, IApsilAuthStore? store, Es256JwtService jwt, WebAuthnService webAuthn, AuthOptions opts)
    {
        app.MapGet("/.well-known/jwks.json", (HttpContext ctx) =>
        {
            ctx.Response.Headers.CacheControl = "public, max-age=300";
            return Results.Content(jwt.GetJwksJson(), "application/json; charset=utf-8");
        });

        app.MapGet("/auth/discord/login", async (HttpContext ctx, CancellationToken ct) =>
        {
            if (!CheckRateLimit("discord-login:" + GetClientKey(ctx), 20, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();
            if (!opts.DiscordConfigured)
                return Results.Json(new OAuthErrorResponse("discord_not_configured", "Discord OAuth2 credentials are missing on the server."), statusCode: 503);

            string rawState = Es256JwtService.GenerateRandomToken(24);
            string stateHash = Es256JwtService.Sha256Hex(rawState);
            string codeVerifier = Es256JwtService.GenerateRandomToken(32);
            string challenge = Es256JwtService.ComputePkceChallengeS256(codeVerifier);
            await store.SaveOAuthStateAsync(stateHash, codeVerifier, OAuthStateTtl, ct);

            ctx.Response.Cookies.Append(
                ResolveCookieName(ctx, opts, OAuthStateCookieName),
                stateHash,
                BuildSessionCookieOptions(ctx, opts, OAuthStateTtl));

            string pendingUserCode = ctx.Request.Query["user_code"].ToString().Trim().ToUpperInvariant();
            string pendingCookieName = ResolveCookieName(ctx, opts, PendingUserCodeCookieName);
            if (UserCodeRegex.IsMatch(pendingUserCode))
            {
                ctx.Response.Cookies.Append(pendingCookieName, pendingUserCode, BuildSessionCookieOptions(ctx, opts, OAuthStateTtl));
            }
            else
            {
                ctx.Response.Cookies.Delete(pendingCookieName, BuildSessionCookieOptions(ctx, opts));
            }

            string authorizeUrl =
                "https://discord.com/api/oauth2/authorize" +
                "?response_type=code" +
                "&client_id=" + Uri.EscapeDataString(opts.DiscordClientId) +
                "&scope=" + Uri.EscapeDataString("identify") +
                "&redirect_uri=" + Uri.EscapeDataString(opts.DiscordRedirectUri) +
                "&state=" + Uri.EscapeDataString(rawState) +
                "&code_challenge=" + Uri.EscapeDataString(challenge) +
                "&code_challenge_method=S256";

            return Results.Redirect(authorizeUrl);
        });

        app.MapGet("/auth/discord/callback", async (HttpContext ctx, CancellationToken ct) =>
        {
            if (!CheckRateLimit("discord-cb:" + GetClientKey(ctx), 20, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();
            if (!opts.DiscordConfigured) return AuthUnavailable();

            string pendingCookieName = ResolveCookieName(ctx, opts, PendingUserCodeCookieName);
            string oauthStateCookieName = ResolveCookieName(ctx, opts, OAuthStateCookieName);
            string pendingUserCode = (ctx.Request.Cookies[pendingCookieName] ?? string.Empty).Trim().ToUpperInvariant();
            string cookieStateHash = (ctx.Request.Cookies[oauthStateCookieName] ?? string.Empty).Trim();
            ctx.Response.Cookies.Delete(pendingCookieName, BuildSessionCookieOptions(ctx, opts));
            ctx.Response.Cookies.Delete(oauthStateCookieName, BuildSessionCookieOptions(ctx, opts));
            string redirectBase = UserCodeRegex.IsMatch(pendingUserCode)
                ? AppendQuery(opts.PortalUrl, "user_code", pendingUserCode)
                : opts.PortalUrl;

            string code = ctx.Request.Query["code"].ToString();
            string state = ctx.Request.Query["state"].ToString();
            if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(state))
            {
                return Results.Redirect(AppendQuery(redirectBase, "auth_error", "missing_code"));
            }

            string queryStateHash = Es256JwtService.Sha256Hex(state);
            if (string.IsNullOrEmpty(cookieStateHash))
            {
                return Results.Redirect(AppendQuery(redirectBase, "auth_error", "invalid_state"));
            }
            byte[] aState = Encoding.UTF8.GetBytes(cookieStateHash);
            byte[] bState = Encoding.UTF8.GetBytes(queryStateHash);
            if (aState.Length != bState.Length || !CryptographicOperations.FixedTimeEquals(aState, bState))
            {
                return Results.Redirect(AppendQuery(redirectBase, "auth_error", "invalid_state"));
            }

            OAuthStateRecord? savedState = await store.ConsumeOAuthStateAsync(queryStateHash, ct);
            if (savedState is null)
            {
                return Results.Redirect(AppendQuery(redirectBase, "auth_error", "invalid_state"));
            }

            (string? discordAccessToken, string? tokenErr) = await ExchangeDiscordCodeAsync(code, savedState.CodeVerifier, opts, ct);
            if (string.IsNullOrEmpty(discordAccessToken))
            {
                return Results.Redirect(AppendQuery(redirectBase, "auth_error", tokenErr ?? "token_exchange_failed"));
            }

            ((string DiscordId, string DisplayName)? identity, string? idErr) = await FetchDiscordIdentityAsync(discordAccessToken, ct);
            if (identity is null)
            {
                return Results.Redirect(AppendQuery(redirectBase, "auth_error", idErr ?? "identity_failed"));
            }

            bool isBootstrapAdmin = opts.AdminDiscordIds.Contains(identity.Value.DiscordId);
            UserRecord user = await store.UpsertDiscordUserAsync(identity.Value.DiscordId, identity.Value.DisplayName, isBootstrapAdmin, ct);
            (string rawSession, _) = await store.CreateWebSessionAsync(user.Id, WebSessionTtl, ct);
            SetSessionCookie(ctx, rawSession, opts);
            return Results.Redirect(redirectBase);
        });

        app.MapPost("/auth/logout", async (HttpContext ctx, CancellationToken ct) =>
        {
            if (!CheckRateLimit("logout:" + GetClientKey(ctx), 30, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();
            WebSessionRecord? session = await RequireCookieSessionWithCsrfAsync(ctx, store, opts, ct);
            if (session is null) return Results.Unauthorized();

            string rawCookie = GetSessionCookieValue(ctx, opts) ?? string.Empty;
            await store.RevokeWebSessionAsync(rawCookie, ct);
            DeleteSessionCookie(ctx, opts);
            return Results.Ok(new { ok = true });
        });

        app.MapGet("/me", async (HttpContext ctx, CancellationToken ct) =>
        {
            ctx.Response.Headers.CacheControl = "no-store";
            if (!CheckRateLimit("me:" + GetClientKey(ctx), 120, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();

            string authHeader = ctx.Request.Headers.Authorization.ToString();
            if (!string.IsNullOrWhiteSpace(authHeader) && authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                string token = authHeader.Substring("Bearer ".Length).Trim();
                VerifiedAccessToken? verified = await jwt.VerifyAccessTokenAsync(token);
                if (verified is null)
                    return Results.Unauthorized();

                Guid uid = verified.UserId;
                Guid did = verified.DeviceId;

                DeviceRecord? dev = await store.GetDeviceByIdAsync(did, ct);
                if (dev is null || dev.UserId != uid || dev.RevokedAt is not null)
                    return Results.Unauthorized();

                UserRecord? liveUser = await store.GetUserByIdAsync(uid, ct);
                if (liveUser is null)
                    return Results.Unauthorized();

                if (opts.AdminDiscordIds.Contains(liveUser.DiscordId) && !string.Equals(liveUser.Role, "admin", StringComparison.Ordinal))
                {
                    UserRecord? promoted = await store.UpdateUserRoleAsync(liveUser.Id, liveUser.Id, "admin", ct);
                    if (promoted is not null) liveUser = promoted;
                }

                string liveRole = liveUser.Role;
                string liveScope = ResolveScopesForRole(liveRole);
                return Results.Ok(new BearerMeResponse(uid.ToString("D"), did.ToString("D"), liveUser.DisplayName, liveRole, liveScope));
            }

            string? rawCookie = GetSessionCookieValue(ctx, opts);
            if (string.IsNullOrWhiteSpace(rawCookie))
            {
                return Results.Ok(new PortalMeResponse(false, null, null, new(), new(), new()) { BuildProfile = opts.BuildProfile });
            }

            WebSessionRecord? session = await store.GetActiveWebSessionAsync(rawCookie, ct);
            if (session is null)
            {
                DeleteSessionCookie(ctx, opts);
                return Results.Ok(new PortalMeResponse(false, null, null, new(), new(), new()) { BuildProfile = opts.BuildProfile });
            }

            UserRecord? user = await store.GetUserByIdAsync(session.UserId, ct);
            if (user is null)
            {
                DeleteSessionCookie(ctx, opts);
                return Results.Ok(new PortalMeResponse(false, null, null, new(), new(), new()) { BuildProfile = opts.BuildProfile });
            }

            if (opts.AdminDiscordIds.Contains(user.DiscordId) && !string.Equals(user.Role, "admin", StringComparison.Ordinal))
            {
                UserRecord? promoted = await store.UpdateUserRoleAsync(user.Id, user.Id, "admin", ct);
                if (promoted is not null) user = promoted;
            }

            List<DeviceRecord> devices = await store.ListDevicesAsync(user.Id, ct);
            List<PasskeyRecord> passkeys = await store.ListPasskeysAsync(user.Id, ct);
            List<AuditEventRecord> audit = await store.ListAuditAsync(user.Id, 16, ct);

            return Results.Ok(new PortalMeResponse(
                SignedIn: true,
                User: new PortalUserDto(
                    user.Id.ToString("D"),
                    user.DisplayName,
                    user.PrivacyLevel,
                    user.Role,
                    FormatIsoUtc(user.CreatedAt)),
                CsrfToken: session.CsrfToken,
                Devices: devices.Select(MapDeviceDto).ToList(),
                Passkeys: passkeys.Select(MapPasskeyDto).ToList(),
                AuditLog: audit.Select(a => new AuditDto(
                    FormatIsoUtc(a.CreatedAt),
                    a.Detail)).ToList())
            {
                BuildProfile = opts.BuildProfile
            });
        });

        app.MapPatch("/me/privacy", async (HttpContext ctx, PrivacyUpdateRequest req, CancellationToken ct) =>
        {
            if (!string.Equals(opts.BuildProfile, "full-lab", StringComparison.OrdinalIgnoreCase))
                return Results.Json(
                    new OAuthErrorResponse("feature_locked", "Privacy visibility preference is locked in public-local mode."),
                    statusCode: StatusCodes.Status403Forbidden);
            if (store is null || !store.IsReady) return AuthUnavailable();
            WebSessionRecord? session = await RequireCookieSessionWithCsrfAsync(ctx, store, opts, ct);
            if (session is null) return Results.Unauthorized();
            if (!CheckRateLimit("me-privacy:" + session.UserId.ToString("N"), 20, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);

            string level = (req.PrivacyLevel ?? string.Empty).Trim();
            if (!AllowedPrivacyLevels.Contains(level))
                return Results.BadRequest(new OAuthErrorResponse("invalid_privacy_level", "Allowed: Exact, Approx, Zone, Statut."));

            UserRecord? updated = await store.UpdatePrivacyLevelAsync(session.UserId, level, ct);
            return updated is null ? Results.NotFound() : Results.Ok(new { privacy_level = updated.PrivacyLevel });
        });

        app.MapPost("/me/export", async (HttpContext ctx, CancellationToken ct) =>
        {
            ctx.Response.Headers.CacheControl = "no-store";
            if (store is null || !store.IsReady) return AuthUnavailable();

            WebSessionRecord? session = await RequireCookieSessionWithCsrfAsync(ctx, store, opts, ct);
            if (session is null) return Results.Unauthorized();
            if (!CheckRateLimit("me-export:" + session.UserId.ToString("N"), 5, TimeSpan.FromHours(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);

            UserRecord? user = await store.GetUserByIdAsync(session.UserId, ct);
            if (user is null) return Results.Unauthorized();

            List<DeviceRecord> devices = await store.ListDevicesAsync(user.Id, ct);
            List<PasskeyRecord> passkeys = await store.ListPasskeysAsync(user.Id, ct);
            List<AuditEventRecord> auditRaw = await store.ListAuditAsync(user.Id, ExportAuditLogMaxRows + 1, ct);
            bool auditTruncated = auditRaw.Count > ExportAuditLogMaxRows;
            List<AuditEventRecord> audit = auditTruncated ? auditRaw.Take(ExportAuditLogMaxRows).ToList() : auditRaw;
            await store.AppendAuditAsync(user.Id, "rgpd.export", "Export RGPD généré (0 donnée de télémétrie).", ct);

            ctx.Response.Headers["Content-Disposition"] = "attachment; filename=\"apsil-rgpd-export.json\"";
            return Results.Ok(new
            {
                exported_utc = FormatIsoUtc(DateTimeOffset.UtcNow),
                telemetry_included = false,
                audit_log_retention_days = AuditLogRetentionDays,
                audit_log_truncated = auditTruncated,
                user = new
                {
                    id = user.Id.ToString("D"),
                    discord_id = user.DiscordId,
                    display_name = user.DisplayName,
                    privacy_level = user.PrivacyLevel,
                    role = user.Role,
                    created_at = FormatIsoUtc(user.CreatedAt)
                },
                devices = devices.Select(MapDeviceDto).ToList(),
                passkeys = passkeys.Select(MapPasskeyDto).ToList(),
                audit_log = audit.Select(a => new { a.Action, a.Detail, created_at = FormatIsoUtc(a.CreatedAt) }).ToList()
            });
        });

        app.MapDelete("/me", async (HttpContext ctx, CancellationToken ct) =>
        {
            if (store is null || !store.IsReady) return AuthUnavailable();
            WebSessionRecord? session = await RequireCookieSessionWithCsrfAsync(ctx, store, opts, ct);
            if (session is null) return Results.Unauthorized();
            if (!CheckRateLimit("me-delete:" + session.UserId.ToString("N"), 5, TimeSpan.FromHours(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);

            await store.DeleteUserCascadeAsync(session.UserId, ct);
            DeleteSessionCookie(ctx, opts);
            return Results.Ok(new { deleted = true });
        });

        app.MapPost("/devices/{id:guid}/revoke", async (HttpContext ctx, Guid id, CancellationToken ct) =>
        {
            if (store is null || !store.IsReady) return AuthUnavailable();
            WebSessionRecord? session = await RequireCookieSessionWithCsrfAsync(ctx, store, opts, ct);
            if (session is null) return Results.Unauthorized();
            if (!CheckRateLimit("dev-revoke:" + session.UserId.ToString("N"), 20, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);

            bool found = await store.RevokeDeviceAsync(session.UserId, id, ct);
            return found ? Results.Ok(new { revoked = true, device_id = id.ToString("D") }) : Results.NotFound();
        });

        app.MapPost("/auth/passkey/register/options", async (HttpContext ctx, CancellationToken ct) =>
        {
            ctx.Response.Headers.CacheControl = "no-store";
            if (!CheckRateLimit("pk-reg-opt:" + GetClientKey(ctx), 15, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();

            WebSessionRecord? session = await RequireCookieSessionWithCsrfAsync(ctx, store, opts, ct);
            if (session is null) return Results.Unauthorized();

            UserRecord? user = await store.GetUserByIdAsync(session.UserId, ct);
            if (user is null) return Results.Unauthorized();

            List<PasskeyRecord> existing = await store.ListPasskeysAsync(user.Id, ct);
            CredentialCreateOptions options = webAuthn.CreateRegistrationOptions(user, existing);
            string optionsJson = options.ToJson();
            string challengeB64 = Es256JwtService.Base64UrlEncode(options.Challenge);

            await store.SaveWebAuthnChallengeAsync(
                Es256JwtService.Sha256Hex(challengeB64),
                "register",
                user.Id,
                optionsJson,
                WebAuthnChallengeTtl,
                ct);

            return Results.Content(optionsJson, "application/json; charset=utf-8");
        });

        app.MapPost("/auth/passkey/register/verify", async (HttpContext ctx, PasskeyRegisterVerifyRequest req, CancellationToken ct) =>
        {
            ctx.Response.Headers.CacheControl = "no-store";
            if (!CheckRateLimit("pk-reg-ver:" + GetClientKey(ctx), 15, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();

            WebSessionRecord? session = await RequireCookieSessionWithCsrfAsync(ctx, store, opts, ct);
            if (session is null) return Results.Unauthorized();

            if (req.Attestation is null || req.Attestation.Response is null || req.Attestation.Response.ClientDataJson is null)
                return Results.BadRequest(new OAuthErrorResponse("invalid_request", "Missing attestation payload."));

            string challengeB64;
            try
            {
                challengeB64 = WebAuthnService.ExtractChallengeFromClientData(req.Attestation.Response.ClientDataJson);
            }
            catch (Exception ex) when (ex is JsonException or FormatException or ArgumentException)
            {
                return Results.BadRequest(new OAuthErrorResponse("invalid_client_data", "Malformed clientDataJSON."));
            }
            if (string.IsNullOrWhiteSpace(challengeB64))
                return Results.BadRequest(new OAuthErrorResponse("invalid_challenge", "Missing challenge in clientDataJSON."));

            WebAuthnChallengeRecord? challengeRec = await store.ConsumeWebAuthnChallengeAsync(
                Es256JwtService.Sha256Hex(challengeB64),
                "register",
                session.UserId,
                ct);
            if (challengeRec is null)
                return Results.BadRequest(new OAuthErrorResponse("invalid_challenge", "Challenge invalid, expired, or already used."));

            try
            {
                Fido2NetLib.Objects.RegisteredPublicKeyCredential verified = await webAuthn.VerifyRegistrationAsync(
                    req.Attestation,
                    challengeRec.OptionsJson,
                    async (credIdBytes, token) =>
                    {
                        string cid = Es256JwtService.Base64UrlEncode(credIdBytes);
                        PasskeyRecord? existing = await store.GetPasskeyByCredentialIdAsync(cid, token);
                        return existing is null;
                    },
                    ct);

                string credIdB64 = Es256JwtService.Base64UrlEncode(verified.Id);
                string pubKeyB64 = Convert.ToBase64String(verified.PublicKey);
                string transports = WebAuthnService.NormalizeTransports(verified.Transports);
                string label = WebAuthnService.FormatUserDisplay(req.Label ?? "Passkey");

                PasskeyRecord? saved = await store.CreatePasskeyAsync(
                    session.UserId,
                    credIdB64,
                    label,
                    verified.Type.ToString(),
                    pubKeyB64,
                    verified.SignCount,
                    transports,
                    ct);
                if (saved is null)
                    return Results.BadRequest(new OAuthErrorResponse("duplicate_credential", "Passkey already registered."));

                return Results.Ok(new PasskeyRegisterResponseDto(true, MapPasskeyDto(saved)));
            }
            catch (Fido2VerificationException)
            {
                return Results.BadRequest(new OAuthErrorResponse("verification_failed", "WebAuthn attestation verification failed."));
            }
            catch (Exception ex) when (ex is JsonException or FormatException or ArgumentException)
            {
                return Results.BadRequest(new OAuthErrorResponse("invalid_request", "Malformed WebAuthn attestation payload."));
            }
        });

        app.MapPost("/auth/passkey/login/options", async (HttpContext ctx, CancellationToken ct) =>
        {
            ctx.Response.Headers.CacheControl = "no-store";
            if (!CheckRateLimit("pk-log-opt:" + GetClientKey(ctx), 20, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();

            AssertionOptions options = webAuthn.CreateLoginOptions();
            string optionsJson = options.ToJson();
            string challengeB64 = Es256JwtService.Base64UrlEncode(options.Challenge);

            await store.SaveWebAuthnChallengeAsync(
                Es256JwtService.Sha256Hex(challengeB64),
                "login",
                null,
                optionsJson,
                WebAuthnChallengeTtl,
                ct);

            return Results.Content(optionsJson, "application/json; charset=utf-8");
        });

        app.MapPost("/auth/passkey/login/verify", async (HttpContext ctx, PasskeyLoginVerifyRequest req, CancellationToken ct) =>
        {
            ctx.Response.Headers.CacheControl = "no-store";
            if (!CheckRateLimit("pk-log-ver:" + GetClientKey(ctx), 20, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();

            if (req.Assertion is null || req.Assertion.RawId is null || req.Assertion.Response is null || req.Assertion.Response.ClientDataJson is null)
                return Results.BadRequest(new OAuthErrorResponse("invalid_request", "Missing assertion payload."));

            string challengeB64;
            try
            {
                challengeB64 = WebAuthnService.ExtractChallengeFromClientData(req.Assertion.Response.ClientDataJson);
            }
            catch (Exception ex) when (ex is JsonException or FormatException or ArgumentException)
            {
                return Results.BadRequest(new OAuthErrorResponse("invalid_client_data", "Malformed clientDataJSON."));
            }
            if (string.IsNullOrWhiteSpace(challengeB64))
                return Results.Unauthorized();

            WebAuthnChallengeRecord? challengeRec = await store.ConsumeWebAuthnChallengeAsync(
                Es256JwtService.Sha256Hex(challengeB64),
                "login",
                null,
                ct);
            if (challengeRec is null)
                return Results.Unauthorized();

            string credIdB64 = Es256JwtService.Base64UrlEncode(req.Assertion.RawId);
            PasskeyRecord? stored = await store.GetPasskeyByCredentialIdAsync(credIdB64, ct);
            if (stored is null)
                return Results.Unauthorized();

            try
            {
                Fido2NetLib.Objects.VerifyAssertionResult verified = await webAuthn.VerifyAssertionAsync(
                    req.Assertion,
                    challengeRec.OptionsJson,
                    stored,
                    ct);

                bool updated = await store.UpdatePasskeyUsageAsync(stored.Id, verified.SignCount, ct);
                if (!updated)
                    return Results.Unauthorized();
                UserRecord? user = await store.GetUserByIdAsync(stored.UserId, ct);
                if (user is null) return Results.Unauthorized();

                (string rawSession, _) = await store.CreateWebSessionAsync(user.Id, WebSessionTtl, ct);
                SetSessionCookie(ctx, rawSession, opts);
                await store.AppendAuditAsync(user.Id, "auth.passkey_login", "Connexion via Passkey WebAuthn (« " + stored.Label + " »).", ct);

                return Results.Ok(new PasskeyLoginResponseDto(true, user.DisplayName));
            }
            catch (Fido2VerificationException)
            {
                return Results.Json(new OAuthErrorResponse("verification_failed", "WebAuthn assertion verification failed."), statusCode: 401);
            }
            catch (Exception ex) when (ex is JsonException or FormatException or ArgumentException)
            {
                return Results.BadRequest(new OAuthErrorResponse("invalid_request", "Malformed WebAuthn assertion payload."));
            }
        });

        app.MapPost("/auth/passkey/{id:guid}/delete", async (HttpContext ctx, Guid id, CancellationToken ct) =>
        {
            if (store is null || !store.IsReady) return AuthUnavailable();
            WebSessionRecord? session = await RequireCookieSessionWithCsrfAsync(ctx, store, opts, ct);
            if (session is null) return Results.Unauthorized();
            if (!CheckRateLimit("pk-delete:" + session.UserId.ToString("N"), 20, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);

            bool deleted = await store.DeletePasskeyAsync(session.UserId, id, ct);
            return deleted ? Results.Ok(new { deleted = true, passkey_id = id.ToString("D") }) : Results.NotFound();
        });

        app.MapPost("/oauth/device", async (HttpContext ctx, CancellationToken ct) =>
        {
            ctx.Response.Headers.CacheControl = "no-store";
            if (!CheckRateLimit("device:" + GetClientKey(ctx), 10, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();

            (Dictionary<string, string>? form, IResult? bodyError) = await ReadJsonOrFormAsync(ctx, ct);
            if (bodyError is not null) return bodyError;
            string clientId = form!.TryGetValue("client_id", out string? cid) && !string.IsNullOrWhiteSpace(cid)
                ? cid.Trim()
                : DefaultAgentClientId;
            if (!string.Equals(clientId, DefaultAgentClientId, StringComparison.Ordinal))
                return Results.BadRequest(new OAuthErrorResponse("invalid_client", "Unsupported client_id."));

            string rawDeviceCode = Es256JwtService.GenerateRandomToken(32);
            string userCode = Es256JwtService.GenerateUserCode();
            await store.CreateDeviceCodeAsync(rawDeviceCode, userCode, clientId, DefaultAgentScope, DeviceCodeTtl, ct);

            string verifyUri = opts.PortalUrl.TrimEnd('/') + "/";
            return Results.Ok(new DeviceAuthResponse(
                DeviceCode: rawDeviceCode,
                UserCode: userCode,
                VerificationUri: verifyUri,
                VerificationUriComplete: verifyUri + "?user_code=" + Uri.EscapeDataString(userCode),
                ExpiresIn: (int)DeviceCodeTtl.TotalSeconds,
                Interval: 5));
        });

        app.MapPost("/oauth/device/approve", async (HttpContext ctx, DeviceApproveRequest req, CancellationToken ct) =>
        {
            if (!CheckRateLimit("dev-approve-ip:" + GetClientKey(ctx), 20, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();
            WebSessionRecord? session = await RequireCookieSessionWithCsrfAsync(ctx, store, opts, ct);
            if (session is null) return Results.Unauthorized();
            if (!CheckRateLimit("dev-approve-usr:" + session.UserId.ToString("N"), 10, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);

            string code = (req.UserCode ?? string.Empty).Trim().ToUpperInvariant();
            if (!UserCodeRegex.IsMatch(code))
                return Results.BadRequest(new OAuthErrorResponse("invalid_code", "Code invalid, expired, or already used."));

            string label = SanitizeLabel(req.DeviceLabel, "Apsil Agent — Windows", 48);

            DeviceApproveResult res = await store.ApproveDeviceCodeAsync(code, session.UserId, label, ct);
            if (!res.Success || res.Device is null)
                return Results.BadRequest(new OAuthErrorResponse("invalid_code", "Code invalid, expired, or already used."));

            return Results.Ok(new { approved = true, device = MapDeviceDto(res.Device) });
        });

        app.MapPost("/oauth/token", async (HttpContext ctx, CancellationToken ct) =>
        {
            ctx.Response.Headers.CacheControl = "no-store";
            if (!CheckRateLimit("token:" + GetClientKey(ctx), 120, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();

            (Dictionary<string, string>? form, IResult? bodyError) = await ReadJsonOrFormAsync(ctx, ct);
            if (bodyError is not null) return bodyError;
            string grantType = form!.TryGetValue("grant_type", out string? gt) ? gt.Trim() : string.Empty;

            if (string.Equals(grantType, DeviceCodeGrantType, StringComparison.Ordinal))
            {
                string rawDeviceCode = form.TryGetValue("device_code", out string? dc) ? dc.Trim() : string.Empty;
                if (string.IsNullOrEmpty(rawDeviceCode))
                    return Results.BadRequest(new OAuthErrorResponse("invalid_request", "Missing device_code."));

                DevicePollResult poll = await store.PollAndConsumeDeviceCodeAsync(rawDeviceCode, ct);
                if (!string.Equals(poll.Status, "approved", StringComparison.Ordinal))
                {
                    string desc = string.Equals(poll.Status, "slow_down", StringComparison.Ordinal)
                        ? "Polling too frequently; wait at least 5 seconds between requests."
                        : "Device authorization not yet granted.";
                    return Results.BadRequest(new OAuthErrorResponse(poll.Status, desc));
                }

                UserRecord? user = await store.GetUserByIdAsync(poll.UserId, ct);
                if (user is null)
                    return Results.BadRequest(new OAuthErrorResponse("invalid_grant", "Account no longer exists."));

                string effectiveScope = ResolveScopesForRole(user.Role);
                string accessToken = jwt.IssueAccessToken(user.Id, poll.DeviceId, user.DisplayName, user.Role, effectiveScope, AccessTokenTtl);
                string refreshToken = await store.IssueRefreshTokenAsync(user.Id, poll.DeviceId, effectiveScope, RefreshTokenTtl, ct);
                return Results.Ok(new TokenSuccessResponse(
                    AccessToken: accessToken,
                    TokenType: "Bearer",
                    ExpiresIn: (int)AccessTokenTtl.TotalSeconds,
                    RefreshToken: refreshToken,
                    Scope: effectiveScope,
                    DeviceId: poll.DeviceId.ToString("D"),
                    DisplayName: user.DisplayName));
            }

            if (string.Equals(grantType, "refresh_token", StringComparison.Ordinal))
            {
                string rawRefresh = form.TryGetValue("refresh_token", out string? rt) ? rt.Trim() : string.Empty;
                if (string.IsNullOrEmpty(rawRefresh))
                    return Results.BadRequest(new OAuthErrorResponse("invalid_request", "Missing refresh_token."));

                RefreshRotationResult rot = await store.RotateRefreshTokenAsync(rawRefresh, RefreshTokenTtl, ct);
                if (!rot.Success || string.IsNullOrEmpty(rot.NewRefreshToken))
                    return Results.BadRequest(new OAuthErrorResponse("invalid_grant", rot.ReuseDetected ? "Refresh token reuse detected; device revoked." : "Refresh token invalid or expired."));

                UserRecord? user = await store.GetUserByIdAsync(rot.UserId, ct);
                if (user is null)
                    return Results.BadRequest(new OAuthErrorResponse("invalid_grant", "Account no longer exists."));

                string effectiveScope = ResolveScopesForRole(user.Role);
                string accessToken = jwt.IssueAccessToken(user.Id, rot.DeviceId, user.DisplayName, user.Role, effectiveScope, AccessTokenTtl);
                return Results.Ok(new TokenSuccessResponse(
                    AccessToken: accessToken,
                    TokenType: "Bearer",
                    ExpiresIn: (int)AccessTokenTtl.TotalSeconds,
                    RefreshToken: rot.NewRefreshToken,
                    Scope: effectiveScope,
                    DeviceId: rot.DeviceId.ToString("D"),
                    DisplayName: user.DisplayName));
            }

            return Results.BadRequest(new OAuthErrorResponse("unsupported_grant_type", "Unsupported grant_type."));
        });

        app.MapGet("/admin/overview", async (HttpContext ctx, CancellationToken ct) =>
        {
            ctx.Response.Headers.CacheControl = "no-store";
            if (!CheckRateLimit("admin-ov:" + GetClientKey(ctx), 30, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();

            UserRecord? admin = await RequireAdminCookieSessionAsync(ctx, store, opts, ct, requireCsrf: false);
            if (admin is null)
            {
                return await HasActiveWebSessionAsync(ctx, store, opts, ct)
                    ? Results.Json(new OAuthErrorResponse("forbidden", "Admin role required."), statusCode: 403)
                    : Results.Unauthorized();
            }

            const int defaultPageSize = 25;
            const int maxPageSize = 100;
            int requestedLimit = defaultPageSize;
            if (int.TryParse(ctx.Request.Query["pageSize"].FirstOrDefault(), out int psRaw))
            {
                requestedLimit = Math.Clamp(psRaw, 1, maxPageSize);
            }
            else if (int.TryParse(ctx.Request.Query["limit"].FirstOrDefault(), out int limRaw))
            {
                requestedLimit = Math.Clamp(limRaw, 1, maxPageSize);
            }

            const int maxOffset = 100_000;
            int requestedOffset = 0;
            int requestedPage = 1;
            if (int.TryParse(ctx.Request.Query["offset"].FirstOrDefault(), out int offRaw) &&
                !ctx.Request.Query.ContainsKey("page"))
            {
                requestedOffset = Math.Clamp(offRaw, 0, maxOffset);
                requestedPage = (requestedOffset / requestedLimit) + 1;
            }
            else if (int.TryParse(ctx.Request.Query["page"].FirstOrDefault(), out int pgRaw))
            {
                requestedPage = Math.Max(1, pgRaw);
                long calcOff = (long)(requestedPage - 1) * requestedLimit;
                requestedOffset = calcOff > maxOffset ? maxOffset : (int)calcOff;
                requestedPage = (requestedOffset / requestedLimit) + 1;
            }

            AdminOverviewData data = await store.GetAdminOverviewAsync(requestedOffset, requestedLimit, ct);
            long uptimeSec = Math.Max(0L, (long)(DateTimeOffset.UtcNow - StartedAtUtc).TotalSeconds);
            int totalPages = Math.Max(1, (int)Math.Ceiling(data.TotalUsers / (double)data.Limit));
            AdminPaginationDto pagination = new(
                Page: requestedPage,
                PageSize: data.Limit,
                Offset: data.Offset,
                Limit: data.Limit,
                TotalUsers: data.TotalUsers,
                TotalPages: totalPages,
                HasPrev: data.Offset > 0,
                HasNext: (long)data.Offset + data.Limit < data.TotalUsers);

            AdminStatsDto stats = new(
                TotalUsers: data.TotalUsers,
                UsersByRole: new AdminRoleCountsDto(data.RoleUserCount, data.RoleTesterCount, data.RoleAdminCount),
                ActiveUsers7d: data.ActiveUsers7d,
                ActiveUsers30d: data.ActiveUsers30d,
                ActiveDevices: data.ActiveDevices,
                RevokedDevices: data.RevokedDevices,
                TotalPasskeys: data.TotalPasskeys,
                ActiveWebSessions: data.ActiveWebSessions,
                Downloads: data.Downloads.Select(d => new DownloadCounterDto(
                    d.PackageKey,
                    d.Count,
                    FormatIsoUtc(d.UpdatedAt))).ToList(),
                ServerUptimeSec: uptimeSec,
                ApiProfile: opts.BuildProfile);

            List<AdminUserRowDto> users = data.Users.Select(row => new AdminUserRowDto(
                Id: row.User.Id.ToString("D"),
                DisplayName: row.User.DisplayName,
                Role: row.User.Role,
                PrivacyLevel: row.User.PrivacyLevel,
                DeviceCount: row.ActiveDeviceCount,
                PasskeyCount: row.PasskeyCount,
                CreatedAt: FormatIsoUtc(row.User.CreatedAt),
                LastActiveAt: FormatIsoUtc(row.LastActiveAt),
                IsBootstrapAdmin: opts.AdminDiscordIds.Contains(row.User.DiscordId))).ToList();

            return Results.Ok(new AdminOverviewResponse(stats, users, pagination));
        });

        app.MapPatch("/admin/users/{id:guid}/role", async (HttpContext ctx, Guid id, AdminRoleUpdateRequest req, CancellationToken ct) =>
        {
            ctx.Response.Headers.CacheControl = "no-store";
            if (!CheckRateLimit("admin-role:" + GetClientKey(ctx), 30, TimeSpan.FromMinutes(1)))
                return Results.Json(new OAuthErrorResponse("slow_down", "Rate limit exceeded."), statusCode: 429);
            if (store is null || !store.IsReady) return AuthUnavailable();

            UserRecord? admin = await RequireAdminCookieSessionAsync(ctx, store, opts, ct, requireCsrf: true);
            if (admin is null)
            {
                return await HasActiveWebSessionAsync(ctx, store, opts, ct)
                    ? Results.Json(new OAuthErrorResponse("forbidden", "Admin role required."), statusCode: 403)
                    : Results.Unauthorized();
            }

            string newRole = (req.Role ?? string.Empty).Trim().ToLowerInvariant();
            if (!AllowedRoles.Contains(newRole))
                return Results.BadRequest(new OAuthErrorResponse("invalid_role", "Allowed: user, tester, admin."));

            UserRecord? target = await store.GetUserByIdAsync(id, ct);
            if (target is null) return Results.NotFound();

            if (!string.Equals(newRole, "admin", StringComparison.Ordinal))
            {
                if (opts.AdminDiscordIds.Contains(target.DiscordId))
                    return Results.BadRequest(new OAuthErrorResponse("bootstrap_admin_protected", "Bootstrap admin cannot be demoted."));

                if (string.Equals(target.Role, "admin", StringComparison.Ordinal))
                {
                    int adminCount = await store.CountAdminsAsync(ct);
                    if (adminCount <= 1)
                        return Results.BadRequest(new OAuthErrorResponse("last_admin_protected", "Cannot demote the last remaining admin."));
                }
            }

            UserRecord? updated = await store.UpdateUserRoleAsync(admin.Id, target.Id, newRole, ct);
            return updated is null ? Results.NotFound() : Results.Ok(new { user_id = updated.Id.ToString("D"), role = updated.Role });
        });

        // Enabled EXCLUSIVELY when APSIL_AUTH_STORE=memory (automated local integration tests).
        if (opts.EnableMemoryTestRoutes && store is not null)
        {
            app.MapPost("/internal/test-login", async (HttpContext ctx, TestLoginRequest req, CancellationToken ct) =>
            {
                string did = string.IsNullOrWhiteSpace(req.DiscordId) ? "test-discord-1" : req.DiscordId.Trim();
                string dname = string.IsNullOrWhiteSpace(req.DisplayName) ? "TestPilot" : req.DisplayName.Trim();
                bool isBootstrapAdmin = opts.AdminDiscordIds.Contains(did);
                UserRecord user = await store.UpsertDiscordUserAsync(did, dname, isBootstrapAdmin, ct);
                (string rawSession, WebSessionRecord session) = await store.CreateWebSessionAsync(user.Id, WebSessionTtl, ct);
                SetSessionCookie(ctx, rawSession, opts);
                return Results.Ok(new { user_id = user.Id.ToString("D"), role = user.Role, csrf_token = session.CsrfToken });
            });
        }
    }

    private static async Task<bool> HasActiveWebSessionAsync(HttpContext ctx, IApsilAuthStore store, AuthOptions opts, CancellationToken ct)
    {
        string? rawCookie = GetSessionCookieValue(ctx, opts);
        if (string.IsNullOrWhiteSpace(rawCookie)) return false;
        return await store.GetActiveWebSessionAsync(rawCookie, ct) is not null;
    }

    private static async Task<UserRecord?> RequireAdminCookieSessionAsync(
        HttpContext ctx,
        IApsilAuthStore store,
        AuthOptions opts,
        CancellationToken ct,
        bool requireCsrf)
    {
        WebSessionRecord? session;
        if (requireCsrf)
        {
            session = await RequireCookieSessionWithCsrfAsync(ctx, store, opts, ct);
        }
        else
        {
            string? rawCookie = GetSessionCookieValue(ctx, opts);
            session = string.IsNullOrWhiteSpace(rawCookie) ? null : await store.GetActiveWebSessionAsync(rawCookie, ct);
        }
        if (session is null) return null;

        UserRecord? user = await store.GetUserByIdAsync(session.UserId, ct);
        if (user is null) return null;

        if (opts.AdminDiscordIds.Contains(user.DiscordId) && !string.Equals(user.Role, "admin", StringComparison.Ordinal))
        {
            UserRecord? promoted = await store.UpdateUserRoleAsync(user.Id, user.Id, "admin", ct);
            if (promoted is not null) user = promoted;
        }

        return string.Equals(user.Role, "admin", StringComparison.Ordinal) ? user : null;
    }

    internal static IResult AuthUnavailable() =>
        Results.Json(new OAuthErrorResponse("auth_unavailable", "Database store is not configured."), statusCode: 503);

    private static async Task<WebSessionRecord?> RequireCookieSessionWithCsrfAsync(
        HttpContext ctx,
        IApsilAuthStore store,
        AuthOptions opts,
        CancellationToken ct)
    {
        string? rawCookie = GetSessionCookieValue(ctx, opts);
        if (string.IsNullOrWhiteSpace(rawCookie)) return null;

        WebSessionRecord? session = await store.GetActiveWebSessionAsync(rawCookie, ct);
        if (session is null) return null;

        string csrfHeader = ctx.Request.Headers[CsrfHeaderName].ToString();
        if (string.IsNullOrEmpty(csrfHeader)) return null;

        byte[] a = Encoding.UTF8.GetBytes(session.CsrfToken);
        byte[] b = Encoding.UTF8.GetBytes(csrfHeader);
        if (a.Length != b.Length || !CryptographicOperations.FixedTimeEquals(a, b))
            return null;

        string origin = ctx.Request.Headers.Origin.ToString();
        if (!string.IsNullOrEmpty(origin) && !opts.EnableMemoryTestRoutes)
        {
            if (Uri.TryCreate(opts.PortalUrl, UriKind.Absolute, out Uri? portalUri))
            {
                string expectedOrigin = portalUri.GetLeftPart(UriPartial.Authority);
                if (!string.Equals(origin, expectedOrigin, StringComparison.OrdinalIgnoreCase))
                    return null;
            }
        }

        return session;
    }

    private static bool IsHttpsRequest(HttpContext ctx) =>
        ctx.Request.IsHttps ||
        string.Equals(ctx.Request.Headers["X-Forwarded-Proto"].ToString(), "https", StringComparison.OrdinalIgnoreCase);

    private static bool UseHostCookiePrefix(HttpContext ctx, AuthOptions opts) =>
        IsHttpsRequest(ctx) && !opts.EnableMemoryTestRoutes && string.IsNullOrWhiteSpace(opts.CookieDomain);

    private static string ResolveCookieName(HttpContext ctx, AuthOptions opts, string baseName) =>
        UseHostCookiePrefix(ctx, opts) ? (HostCookiePrefix + baseName) : baseName;

    private static string? GetSessionCookieValue(HttpContext ctx, AuthOptions opts) =>
        ctx.Request.Cookies[ResolveCookieName(ctx, opts, SessionCookieName)];

    private static CookieOptions BuildSessionCookieOptions(HttpContext ctx, AuthOptions opts, TimeSpan? maxAge = null)
    {
        bool useHostPrefix = UseHostCookiePrefix(ctx, opts);
        bool isHttps = IsHttpsRequest(ctx);
        CookieOptions cookieOpts = new()
        {
            HttpOnly = true,
            Secure = useHostPrefix || (isHttps && !opts.EnableMemoryTestRoutes),
            SameSite = SameSiteMode.Lax,
            Path = "/"
        };
        if (maxAge.HasValue)
        {
            cookieOpts.MaxAge = maxAge.Value;
        }
        if (!useHostPrefix && !string.IsNullOrWhiteSpace(opts.CookieDomain) && !opts.EnableMemoryTestRoutes)
        {
            cookieOpts.Domain = opts.CookieDomain;
        }
        return cookieOpts;
    }

    private static void SetSessionCookie(HttpContext ctx, string rawToken, AuthOptions opts)
    {
        ctx.Response.Cookies.Append(ResolveCookieName(ctx, opts, SessionCookieName), rawToken, BuildSessionCookieOptions(ctx, opts, WebSessionTtl));
    }

    private static void DeleteSessionCookie(HttpContext ctx, AuthOptions opts)
    {
        CookieOptions delOpts = BuildSessionCookieOptions(ctx, opts);
        string resolved = ResolveCookieName(ctx, opts, SessionCookieName);
        ctx.Response.Cookies.Delete(resolved, delOpts);
        if (!string.Equals(resolved, SessionCookieName, StringComparison.Ordinal))
        {
            ctx.Response.Cookies.Delete(SessionCookieName, delOpts);
        }
    }

    private static async Task<(string? Token, string? Error)> ExchangeDiscordCodeAsync(string code, string codeVerifier, AuthOptions opts, CancellationToken ct)
    {
        using FormUrlEncodedContent content = new(new Dictionary<string, string>
        {
            ["client_id"] = opts.DiscordClientId,
            ["client_secret"] = opts.DiscordClientSecret,
            ["grant_type"] = "authorization_code",
            ["code"] = code,
            ["redirect_uri"] = opts.DiscordRedirectUri,
            ["code_verifier"] = codeVerifier
        });

        try
        {
            using HttpResponseMessage resp = await DiscordHttp.PostAsync("https://discord.com/api/oauth2/token", content, ct);
            if (!resp.IsSuccessStatusCode)
            {
                return (null, (int)resp.StatusCode >= 500 ? "discord_unavailable" : "token_exchange_failed");
            }

            await using Stream stream = await resp.Content.ReadAsStreamAsync(ct);
            using JsonDocument doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
            string? token = doc.RootElement.TryGetProperty("access_token", out JsonElement tok) && tok.ValueKind == JsonValueKind.String
                ? tok.GetString()
                : null;
            return string.IsNullOrEmpty(token) ? (null, "token_exchange_failed") : (token, null);
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            return (null, "discord_timeout");
        }
        catch (HttpRequestException)
        {
            return (null, "discord_unavailable");
        }
        catch (JsonException)
        {
            return (null, "discord_unavailable");
        }
    }

    private static async Task<((string DiscordId, string DisplayName)? Identity, string? Error)> FetchDiscordIdentityAsync(string accessToken, CancellationToken ct)
    {
        using HttpRequestMessage req = new(HttpMethod.Get, "https://discord.com/api/users/@me");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        try
        {
            using HttpResponseMessage resp = await DiscordHttp.SendAsync(req, ct);
            if (!resp.IsSuccessStatusCode)
            {
                return (null, (int)resp.StatusCode >= 500 ? "discord_unavailable" : "identity_failed");
            }

            await using Stream stream = await resp.Content.ReadAsStreamAsync(ct);
            using JsonDocument doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
            JsonElement root = doc.RootElement;
            if (!root.TryGetProperty("id", out JsonElement idEl) || idEl.ValueKind != JsonValueKind.String)
                return (null, "identity_failed");
            string discordId = idEl.GetString() ?? string.Empty;
            if (string.IsNullOrEmpty(discordId)) return (null, "identity_failed");

            string displayName = string.Empty;
            if (root.TryGetProperty("global_name", out JsonElement gn) && gn.ValueKind == JsonValueKind.String)
                displayName = gn.GetString() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(displayName) && root.TryGetProperty("username", out JsonElement un) && un.ValueKind == JsonValueKind.String)
                displayName = un.GetString() ?? string.Empty;
            string rawDisplayName = displayName;
            string cleanDisplayName = SanitizeLabel(rawDisplayName, "Pilot", 48);

            return ((discordId, cleanDisplayName), null);
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            return (null, "discord_timeout");
        }
        catch (HttpRequestException)
        {
            return (null, "discord_unavailable");
        }
        catch (JsonException)
        {
            return (null, "discord_unavailable");
        }
    }

    internal static async Task<byte[]?> ReadBoundedBodyBytesAsync(HttpRequest request, int maxBytes, CancellationToken ct)
    {
        if (request.ContentLength is long cl && cl > maxBytes)
            return null;

        using MemoryStream ms = new();
        byte[] buffer = new byte[Math.Min(4096, maxBytes + 1)];
        int total = 0;
        while (true)
        {
            int read = await request.Body.ReadAsync(buffer.AsMemory(0, buffer.Length), ct);
            if (read == 0) break;
            total += read;
            if (total > maxBytes)
                return null;
            ms.Write(buffer, 0, read);
        }
        return ms.ToArray();
    }

    private static async Task<(Dictionary<string, string>? Values, IResult? Error)> ReadJsonOrFormAsync(HttpContext ctx, CancellationToken ct)
    {
        const int maxBytes = 8192;
        Dictionary<string, string> result = new(StringComparer.OrdinalIgnoreCase);
        byte[]? bytes = await ReadBoundedBodyBytesAsync(ctx.Request, maxBytes, ct);
        if (bytes is null)
        {
            return (null, Results.Json(
                new OAuthErrorResponse("payload_too_large", "Request body exceeds 8192 bytes."),
                statusCode: StatusCodes.Status413PayloadTooLarge));
        }

        if (bytes.Length == 0)
            return (result, null);

        string contentType = ctx.Request.ContentType ?? string.Empty;
        if (contentType.Contains("application/x-www-form-urlencoded", StringComparison.OrdinalIgnoreCase))
        {
            string bodyStr = Encoding.UTF8.GetString(bytes);
            Dictionary<string, StringValues> parsed = QueryHelpers.ParseQuery(bodyStr);
            foreach (KeyValuePair<string, StringValues> kv in parsed)
            {
                result[kv.Key] = kv.Value.ToString();
            }
            return (result, null);
        }

        try
        {
            using JsonDocument doc = JsonDocument.Parse(bytes);
            if (doc.RootElement.ValueKind != JsonValueKind.Object)
            {
                return (null, Results.BadRequest(new OAuthErrorResponse("invalid_request", "JSON body must be an object.")));
            }
            foreach (JsonProperty prop in doc.RootElement.EnumerateObject())
            {
                if (prop.Value.ValueKind == JsonValueKind.String)
                    result[prop.Name] = prop.Value.GetString() ?? string.Empty;
            }
            return (result, null);
        }
        catch
        {
            return (null, Results.BadRequest(new OAuthErrorResponse("invalid_request", "Malformed JSON body.")));
        }
    }

    private static string FormatIsoUtc(DateTimeOffset dt) =>
        dt.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);

    private static DeviceDto MapDeviceDto(DeviceRecord d)
    {
        bool revoked = d.RevokedAt is not null;
        return new DeviceDto(
            Id: d.Id.ToString("D"),
            Label: d.Label,
            Code: d.PairCode,
            Storage: "DPAPI (CurrentUser)",
            LastSeen: FormatIsoUtc(revoked ? d.RevokedAt!.Value : d.LastSeenAt),
            Status: revoked ? "revoked" : "active");
    }

    private static PasskeyDto MapPasskeyDto(PasskeyRecord p) =>
        new(
            Id: p.Id.ToString("D"),
            Label: p.Label,
            CredType: p.CredType,
            CreatedAt: FormatIsoUtc(p.CreatedAt),
            LastUsed: FormatIsoUtc(p.LastUsedAt));

    private static string AppendQuery(string url, string key, string value)
    {
        string sep = url.Contains('?') ? "&" : "?";
        return url + sep + Uri.EscapeDataString(key) + "=" + Uri.EscapeDataString(value);
    }

    private static bool IsTrustedProxy(IPAddress? remoteIp)
    {
        if (remoteIp is null) return false;
        IPAddress normalized = remoteIp.IsIPv4MappedToIPv6 ? remoteIp.MapToIPv4() : remoteIp;
        IPNetwork[] networks = _trustedProxyNetworks;
        foreach (IPNetwork net in networks)
        {
            if (net.Contains(normalized)) return true;
        }
        return false;
    }

    private static string NormalizeIpBucketKey(string rawIp)
    {
        if (!IPAddress.TryParse(rawIp, out IPAddress? parsed))
            return "invalid";
        if (parsed.IsIPv4MappedToIPv6)
            parsed = parsed.MapToIPv4();
        if (parsed.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork)
            return parsed.ToString();
        if (parsed.AddressFamily == System.Net.Sockets.AddressFamily.InterNetworkV6)
        {
            byte[] bytes = parsed.GetAddressBytes();
            Array.Clear(bytes, 8, bytes.Length - 8);
            return new IPAddress(bytes).ToString() + "/64";
        }
        return parsed.ToString();
    }

    public static string GetEphemeralClientHash(HttpContext ctx)
    {
        // Trust X-Real-IP strictly when the immediate socket peer is a configured reverse proxy.
        // Normalize IPv4-mapped IPv6 and mask IPv6 to /64 before ephemeral HMAC-SHA256 hashing.
        IPAddress? remoteIp = ctx.Connection.RemoteIpAddress;
        string rawIp = remoteIp?.ToString() ?? "unknown";
        if (IsTrustedProxy(remoteIp))
        {
            string realIp = ctx.Request.Headers["X-Real-IP"].ToString().Trim();
            if (!string.IsNullOrWhiteSpace(realIp) && realIp.Length <= 64 && IPAddress.TryParse(realIp, out IPAddress? headerIp))
            {
                rawIp = headerIp.ToString();
            }
        }
        string bucketIp = string.Equals(rawIp, "unknown", StringComparison.Ordinal) ? "unknown" : NormalizeIpBucketKey(rawIp);
        byte[] mac = HMACSHA256.HashData(RateLimitHmacKey, Encoding.UTF8.GetBytes(bucketIp));
        return Convert.ToHexStringLower(mac).Substring(0, 24);
    }

    private static string GetClientKey(HttpContext ctx) => GetEphemeralClientHash(ctx);

    private static void SweepOrEvictRateBuckets(long nowMs, bool forceCapacity)
    {
        lock (RateEvictLock)
        {
            if (!forceCapacity && RateBuckets.Count <= 2048) return;
            long prev = Interlocked.Read(ref _lastBucketSweepMs);
            if (!forceCapacity && nowMs - prev < 60000) return;
            Interlocked.Exchange(ref _lastBucketSweepMs, nowMs);

            foreach (KeyValuePair<string, RateBucket> kv in RateBuckets)
            {
                bool remove;
                lock (kv.Value)
                {
                    long staleCutoff = nowMs - Math.Max(kv.Value.WindowMs, 60000L);
                    while (kv.Value.Timestamps.Count > 0 && kv.Value.Timestamps.Peek() < staleCutoff)
                    {
                        kv.Value.Timestamps.Dequeue();
                    }
                    remove = kv.Value.Timestamps.Count == 0 && (nowMs - kv.Value.LastSeenMs) >= Math.Max(kv.Value.WindowMs, 60000L);
                }
                if (remove)
                {
                    RateBuckets.TryRemove(kv.Key, out _);
                }
            }

            if (RateBuckets.Count >= MaxRateBuckets)
            {
                int toEvict = Math.Max(1, RateBuckets.Count / 10);
                List<KeyValuePair<string, long>> oldest = new(RateBuckets.Count);
                foreach (KeyValuePair<string, RateBucket> kv in RateBuckets)
                {
                    long lastSeen;
                    lock (kv.Value)
                    {
                        lastSeen = kv.Value.LastSeenMs;
                    }
                    oldest.Add(new KeyValuePair<string, long>(kv.Key, lastSeen));
                }
                oldest.Sort((x, y) => x.Value.CompareTo(y.Value));
                for (int i = 0; i < toEvict && i < oldest.Count; i++)
                {
                    RateBuckets.TryRemove(oldest[i].Key, out _);
                }
            }
        }
    }

    internal static bool CheckRateLimit(string bucketKey, int maxRequests, TimeSpan window)
    {
        long nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        long windowMs = Math.Max(1000L, (long)window.TotalMilliseconds);
        long cutoffMs = nowMs - windowMs;

        if (RateBuckets.Count >= MaxRateBuckets)
        {
            SweepOrEvictRateBuckets(nowMs, forceCapacity: true);
        }
        else if (RateBuckets.Count > 2048 && nowMs - Interlocked.Read(ref _lastBucketSweepMs) > 60000)
        {
            SweepOrEvictRateBuckets(nowMs, forceCapacity: false);
        }

        if (!RateBuckets.TryGetValue(bucketKey, out RateBucket? bucket))
        {
            if (RateBuckets.Count >= MaxRateBuckets)
            {
                SweepOrEvictRateBuckets(nowMs, forceCapacity: true);
                if (RateBuckets.Count >= MaxRateBuckets)
                {
                    return false;
                }
            }
            bucket = RateBuckets.GetOrAdd(bucketKey, _ => new RateBucket { WindowMs = windowMs, LastSeenMs = nowMs });
        }

        lock (bucket)
        {
            if (windowMs > bucket.WindowMs) bucket.WindowMs = windowMs;
            bucket.LastSeenMs = nowMs;
            while (bucket.Timestamps.Count > 0 && bucket.Timestamps.Peek() < cutoffMs)
            {
                bucket.Timestamps.Dequeue();
            }
            if (bucket.Timestamps.Count >= maxRequests) return false;
            bucket.Timestamps.Enqueue(nowMs);
            return true;
        }
    }
}
