using System.Text.Json.Serialization;

namespace Apsil.Api;

public sealed record UserRecord(
    Guid Id,
    string DiscordId,
    string DisplayName,
    string PrivacyLevel,
    string Role,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public sealed record WebSessionRecord(
    Guid Id,
    Guid UserId,
    string TokenHash,
    string CsrfToken,
    DateTimeOffset CreatedAt,
    DateTimeOffset ExpiresAt,
    DateTimeOffset? RevokedAt);

public sealed record OAuthStateRecord(
    string StateHash,
    string CodeVerifier,
    DateTimeOffset CreatedAt,
    DateTimeOffset ExpiresAt);

public sealed record DeviceRecord(
    Guid Id,
    Guid UserId,
    string Label,
    string PairCode,
    DateTimeOffset CreatedAt,
    DateTimeOffset LastSeenAt,
    DateTimeOffset? RevokedAt);

public sealed record DeviceCodeRecord(
    Guid Id,
    string DeviceCodeHash,
    string UserCode,
    string ClientId,
    string Scope,
    string Status,
    Guid? ApprovedUserId,
    Guid? ApprovedDeviceId,
    DateTimeOffset CreatedAt,
    DateTimeOffset ExpiresAt,
    DateTimeOffset? LastPolledAt);

public sealed record RefreshTokenRecord(
    Guid Id,
    Guid FamilyId,
    Guid UserId,
    Guid DeviceId,
    string TokenHash,
    string Scope,
    DateTimeOffset CreatedAt,
    DateTimeOffset ExpiresAt,
    DateTimeOffset? UsedAt,
    DateTimeOffset? RevokedAt);

public sealed record AuditEventRecord(
    long Id,
    Guid UserId,
    string Action,
    string Detail,
    DateTimeOffset CreatedAt);

public sealed record PasskeyRecord(
    Guid Id,
    Guid UserId,
    string CredentialId,
    string Label,
    string CredType,
    string PublicKeyCose,
    long SignCount,
    string Transports,
    DateTimeOffset CreatedAt,
    DateTimeOffset LastUsedAt);

public sealed record WebAuthnChallengeRecord(
    string ChallengeHash,
    string Purpose,
    Guid? UserId,
    string OptionsJson,
    DateTimeOffset CreatedAt,
    DateTimeOffset ExpiresAt);

public sealed record RefreshRotationResult(
    bool Success,
    bool ReuseDetected,
    string? NewRefreshToken,
    Guid UserId,
    Guid DeviceId,
    string Scope);

public sealed record DevicePollResult(
    string Status,
    Guid UserId,
    Guid DeviceId,
    string Scope);

public sealed record DeviceApproveResult(
    bool Success,
    string? Error,
    DeviceRecord? Device);

public sealed record HealthAuthResponse(
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("service")] string Service,
    [property: JsonPropertyName("profile")] string Profile,
    [property: JsonPropertyName("auth_ready")] bool AuthReady);

public sealed record DeviceAuthRequest(
    [property: JsonPropertyName("client_id")] string? ClientId,
    [property: JsonPropertyName("scope")] string? Scope);

public sealed record DeviceAuthResponse(
    [property: JsonPropertyName("device_code")] string DeviceCode,
    [property: JsonPropertyName("user_code")] string UserCode,
    [property: JsonPropertyName("verification_uri")] string VerificationUri,
    [property: JsonPropertyName("verification_uri_complete")] string VerificationUriComplete,
    [property: JsonPropertyName("expires_in")] int ExpiresIn,
    [property: JsonPropertyName("interval")] int Interval);

public sealed record DeviceApproveRequest(
    [property: JsonPropertyName("user_code")] string? UserCode,
    [property: JsonPropertyName("device_label")] string? DeviceLabel);

public sealed record PrivacyUpdateRequest(
    [property: JsonPropertyName("privacy_level")] string? PrivacyLevel);

public sealed record TokenSuccessResponse(
    [property: JsonPropertyName("access_token")] string AccessToken,
    [property: JsonPropertyName("token_type")] string TokenType,
    [property: JsonPropertyName("expires_in")] int ExpiresIn,
    [property: JsonPropertyName("refresh_token")] string RefreshToken,
    [property: JsonPropertyName("scope")] string Scope,
    [property: JsonPropertyName("device_id")] string DeviceId,
    [property: JsonPropertyName("display_name")] string DisplayName);

public sealed record OAuthErrorResponse(
    [property: JsonPropertyName("error")] string Error,
    [property: JsonPropertyName("error_description")] string ErrorDescription);

public sealed record PortalUserDto(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("display_name")] string DisplayName,
    [property: JsonPropertyName("privacy_level")] string PrivacyLevel,
    [property: JsonPropertyName("role")] string Role,
    [property: JsonPropertyName("created_at")] string CreatedAt);

public sealed record DeviceDto(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("label")] string Label,
    [property: JsonPropertyName("code")] string Code,
    [property: JsonPropertyName("storage")] string Storage,
    [property: JsonPropertyName("last_seen")] string LastSeen,
    [property: JsonPropertyName("status")] string Status);

public sealed record AuditDto(
    [property: JsonPropertyName("time")] string Time,
    [property: JsonPropertyName("text")] string Text);

public sealed record PasskeyDto(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("label")] string Label,
    [property: JsonPropertyName("cred_type")] string CredType,
    [property: JsonPropertyName("created_at")] string CreatedAt,
    [property: JsonPropertyName("last_used")] string LastUsed);

public sealed record PasskeyRegisterVerifyRequest(
    [property: JsonPropertyName("label")] string? Label,
    [property: JsonPropertyName("attestation")] Fido2NetLib.AuthenticatorAttestationRawResponse? Attestation);

public sealed record PasskeyLoginVerifyRequest(
    [property: JsonPropertyName("assertion")] Fido2NetLib.AuthenticatorAssertionRawResponse? Assertion);

public sealed record PasskeyRegisterResponseDto(
    [property: JsonPropertyName("registered")] bool Registered,
    [property: JsonPropertyName("passkey")] PasskeyDto Passkey);

public sealed record PasskeyLoginResponseDto(
    [property: JsonPropertyName("signed_in")] bool SignedIn,
    [property: JsonPropertyName("display_name")] string DisplayName);

public sealed record PortalMeResponse(
    [property: JsonPropertyName("signed_in")] bool SignedIn,
    [property: JsonPropertyName("user")] PortalUserDto? User,
    [property: JsonPropertyName("csrf_token")] string? CsrfToken,
    [property: JsonPropertyName("devices")] List<DeviceDto> Devices,
    [property: JsonPropertyName("passkeys")] List<PasskeyDto> Passkeys,
    [property: JsonPropertyName("audit_log")] List<AuditDto> AuditLog)
{
    [JsonPropertyName("build_profile")]
    public string BuildProfile { get; init; } = "public-local";
}

public sealed record BearerMeResponse(
    [property: JsonPropertyName("sub")] string Sub,
    [property: JsonPropertyName("device_id")] string DeviceId,
    [property: JsonPropertyName("display_name")] string DisplayName,
    [property: JsonPropertyName("role")] string Role,
    [property: JsonPropertyName("scope")] string Scope);

public sealed record DownloadCounterRecord(
    string PackageKey,
    long Count,
    DateTimeOffset UpdatedAt);

public sealed record AdminUserRowData(
    UserRecord User,
    int ActiveDeviceCount,
    int TotalDeviceCount,
    int PasskeyCount,
    DateTimeOffset LastActiveAt);

public sealed record AdminOverviewData(
    int TotalUsers,
    int RoleUserCount,
    int RoleTesterCount,
    int RoleAdminCount,
    int ActiveUsers7d,
    int ActiveUsers30d,
    int ActiveDevices,
    int RevokedDevices,
    int TotalPasskeys,
    int ActiveWebSessions,
    List<DownloadCounterRecord> Downloads,
    List<AdminUserRowData> Users,
    int Offset = 0,
    int Limit = 25);

public sealed record AdminPaginationDto(
    [property: JsonPropertyName("page")] int Page,
    [property: JsonPropertyName("page_size")] int PageSize,
    [property: JsonPropertyName("offset")] int Offset,
    [property: JsonPropertyName("limit")] int Limit,
    [property: JsonPropertyName("total_users")] int TotalUsers,
    [property: JsonPropertyName("total_pages")] int TotalPages,
    [property: JsonPropertyName("has_prev")] bool HasPrev,
    [property: JsonPropertyName("has_next")] bool HasNext);

public sealed record AdminRoleCountsDto(
    [property: JsonPropertyName("user")] int User,
    [property: JsonPropertyName("tester")] int Tester,
    [property: JsonPropertyName("admin")] int Admin);

public sealed record DownloadCounterDto(
    [property: JsonPropertyName("package_key")] string PackageKey,
    [property: JsonPropertyName("count")] long Count,
    [property: JsonPropertyName("updated_at")] string UpdatedAt);

public sealed record AdminStatsDto(
    [property: JsonPropertyName("total_users")] int TotalUsers,
    [property: JsonPropertyName("users_by_role")] AdminRoleCountsDto UsersByRole,
    [property: JsonPropertyName("active_users_7d")] int ActiveUsers7d,
    [property: JsonPropertyName("active_users_30d")] int ActiveUsers30d,
    [property: JsonPropertyName("active_devices")] int ActiveDevices,
    [property: JsonPropertyName("revoked_devices")] int RevokedDevices,
    [property: JsonPropertyName("total_passkeys")] int TotalPasskeys,
    [property: JsonPropertyName("active_web_sessions")] int ActiveWebSessions,
    [property: JsonPropertyName("downloads")] List<DownloadCounterDto> Downloads,
    [property: JsonPropertyName("server_uptime_sec")] long ServerUptimeSec,
    [property: JsonPropertyName("api_profile")] string ApiProfile);

public sealed record AdminUserRowDto(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("display_name")] string DisplayName,
    [property: JsonPropertyName("role")] string Role,
    [property: JsonPropertyName("privacy_level")] string PrivacyLevel,
    [property: JsonPropertyName("device_count")] int DeviceCount,
    [property: JsonPropertyName("passkey_count")] int PasskeyCount,
    [property: JsonPropertyName("created_at")] string CreatedAt,
    [property: JsonPropertyName("last_active_at")] string LastActiveAt,
    [property: JsonPropertyName("is_bootstrap_admin")] bool IsBootstrapAdmin);

public sealed record AdminOverviewResponse(
    [property: JsonPropertyName("stats")] AdminStatsDto Stats,
    [property: JsonPropertyName("users")] List<AdminUserRowDto> Users,
    [property: JsonPropertyName("pagination")] AdminPaginationDto Pagination);

public sealed record AdminRoleUpdateRequest(
    [property: JsonPropertyName("role")] string? Role);

public sealed record TestLoginRequest(
    [property: JsonPropertyName("discord_id")] string? DiscordId,
    [property: JsonPropertyName("display_name")] string? DisplayName);
