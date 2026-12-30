namespace Apsil.Api;

public interface IApsilAuthStore
{
    bool IsReady { get; }
    Task EnsureSchemaAsync(CancellationToken ct = default);

    Task<UserRecord> UpsertDiscordUserAsync(string discordId, string displayName, bool isBootstrapAdmin = false, CancellationToken ct = default);
    Task<UserRecord?> GetUserByIdAsync(Guid userId, CancellationToken ct = default);
    Task<UserRecord?> UpdatePrivacyLevelAsync(Guid userId, string privacyLevel, CancellationToken ct = default);
    Task<UserRecord?> UpdateUserRoleAsync(Guid adminUserId, Guid targetUserId, string newRole, CancellationToken ct = default);
    Task<int> CountAdminsAsync(CancellationToken ct = default);
    Task<AdminOverviewData> GetAdminOverviewAsync(int offset = 0, int limit = 25, CancellationToken ct = default);
    Task DeleteUserCascadeAsync(Guid userId, CancellationToken ct = default);

    Task<(string RawToken, WebSessionRecord Session)> CreateWebSessionAsync(Guid userId, TimeSpan ttl, CancellationToken ct = default);
    Task<WebSessionRecord?> GetActiveWebSessionAsync(string rawSessionToken, CancellationToken ct = default);
    Task RevokeWebSessionAsync(string rawSessionToken, CancellationToken ct = default);

    Task SaveOAuthStateAsync(string stateHash, string codeVerifier, TimeSpan ttl, CancellationToken ct = default);
    Task<OAuthStateRecord?> ConsumeOAuthStateAsync(string stateHash, CancellationToken ct = default);

    Task<DeviceCodeRecord> CreateDeviceCodeAsync(string rawDeviceCode, string userCode, string clientId, string scope, TimeSpan ttl, CancellationToken ct = default);
    Task<DeviceApproveResult> ApproveDeviceCodeAsync(string userCode, Guid userId, string deviceLabel, CancellationToken ct = default);
    Task<DevicePollResult> PollAndConsumeDeviceCodeAsync(string rawDeviceCode, CancellationToken ct = default);

    Task<string> IssueRefreshTokenAsync(Guid userId, Guid deviceId, string scope, TimeSpan ttl, CancellationToken ct = default);
    Task<RefreshRotationResult> RotateRefreshTokenAsync(string rawRefreshToken, TimeSpan ttl, CancellationToken ct = default);

    Task<DeviceRecord?> GetDeviceByIdAsync(Guid deviceId, CancellationToken ct = default);
    Task<List<DeviceRecord>> ListDevicesAsync(Guid userId, CancellationToken ct = default);
    Task<bool> RevokeDeviceAsync(Guid userId, Guid deviceId, CancellationToken ct = default);

    Task SaveWebAuthnChallengeAsync(string challengeHash, string purpose, Guid? userId, string optionsJson, TimeSpan ttl, CancellationToken ct = default);
    Task<WebAuthnChallengeRecord?> ConsumeWebAuthnChallengeAsync(string challengeHash, string purpose, Guid? expectedUserId, CancellationToken ct = default);

    Task<PasskeyRecord?> CreatePasskeyAsync(Guid userId, string credentialId, string label, string credType, string publicKeyCose, long signCount, string transports, CancellationToken ct = default);
    Task<PasskeyRecord?> GetPasskeyByCredentialIdAsync(string credentialId, CancellationToken ct = default);
    Task<List<PasskeyRecord>> ListPasskeysAsync(Guid userId, CancellationToken ct = default);
    Task<bool> UpdatePasskeyUsageAsync(Guid passkeyId, long newSignCount, CancellationToken ct = default);
    Task<bool> DeletePasskeyAsync(Guid userId, Guid passkeyId, CancellationToken ct = default);

    Task AppendAuditAsync(Guid userId, string action, string detail, CancellationToken ct = default);
    Task<List<AuditEventRecord>> ListAuditAsync(Guid userId, int limit = 16, CancellationToken ct = default);

    Task<int> PurgeExpiredAsync(CancellationToken ct = default) => Task.FromResult(0);
}
