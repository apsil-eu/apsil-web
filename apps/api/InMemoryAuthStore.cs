using System.Collections.Concurrent;

namespace Apsil.Api;

/// <summary>
/// Thread-safe in-memory auth store enabled ONLY when APSIL_AUTH_STORE=memory (local integration tests).
/// Never used by default in production.
/// </summary>
public sealed class InMemoryAuthStore : IApsilAuthStore
{
    private static readonly TimeSpan MinDevicePollInterval = TimeSpan.FromSeconds(5);
    private readonly Lock _lock = new();
    private readonly Dictionary<Guid, UserRecord> _users = new();
    private readonly Dictionary<string, Guid> _discordToUser = new(StringComparer.Ordinal);
    private readonly Dictionary<string, WebSessionRecord> _sessionsByHash = new(StringComparer.Ordinal);
    private readonly Dictionary<string, OAuthStateRecord> _statesByHash = new(StringComparer.Ordinal);
    private readonly Dictionary<Guid, DeviceRecord> _devices = new();
    private readonly Dictionary<string, DeviceCodeRecord> _deviceCodesByHash = new(StringComparer.Ordinal);
    private readonly Dictionary<string, string> _userCodeToDeviceHash = new(StringComparer.Ordinal);
    private readonly Dictionary<string, RefreshTokenRecord> _refreshByHash = new(StringComparer.Ordinal);
    private readonly Dictionary<Guid, PasskeyRecord> _passkeys = new();
    private readonly Dictionary<string, Guid> _credentialIdToPasskey = new(StringComparer.Ordinal);
    private readonly Dictionary<string, WebAuthnChallengeRecord> _challengesByHash = new(StringComparer.Ordinal);
    private readonly Dictionary<string, DownloadCounterRecord> _downloads = new(StringComparer.Ordinal);
    private readonly List<AuditEventRecord> _audit = new();
    private long _auditSeq;

    public bool IsReady => true;

    public Task EnsureSchemaAsync(CancellationToken ct = default) => Task.CompletedTask;

    public Task<UserRecord> UpsertDiscordUserAsync(string discordId, string displayName, bool isBootstrapAdmin = false, CancellationToken ct = default)
    {
        lock (_lock)
        {
            DateTimeOffset now = DateTimeOffset.UtcNow;
            if (_discordToUser.TryGetValue(discordId, out Guid existingId) && _users.TryGetValue(existingId, out UserRecord? existing))
            {
                string nextRole = isBootstrapAdmin ? "admin" : existing.Role;
                UserRecord updated = existing with { DisplayName = displayName, Role = nextRole, UpdatedAt = now };
                _users[existingId] = updated;
                return Task.FromResult(updated);
            }

            Guid id = Guid.NewGuid();
            string initialRole = isBootstrapAdmin ? "admin" : "user";
            UserRecord created = new(id, discordId, displayName, "Approx", initialRole, now, now);
            _users[id] = created;
            _discordToUser[discordId] = id;
            AddAuditUnsafe(id, "account.created", "Compte initialisé via Discord OAuth2 (scope identify).");
            return Task.FromResult(created);
        }
    }

    public Task<UserRecord?> GetUserByIdAsync(Guid userId, CancellationToken ct = default)
    {
        lock (_lock)
        {
            return Task.FromResult(_users.TryGetValue(userId, out UserRecord? u) ? u : null);
        }
    }

    public Task<UserRecord?> UpdatePrivacyLevelAsync(Guid userId, string privacyLevel, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (!_users.TryGetValue(userId, out UserRecord? u)) return Task.FromResult<UserRecord?>(null);
            UserRecord updated = u with { PrivacyLevel = privacyLevel, UpdatedAt = DateTimeOffset.UtcNow };
            _users[userId] = updated;
            AddAuditUnsafe(userId, "privacy.updated", "Niveau de confidentialité cible réglé sur « " + privacyLevel + " ».");
            return Task.FromResult<UserRecord?>(updated);
        }
    }

    public Task<UserRecord?> UpdateUserRoleAsync(Guid adminUserId, Guid targetUserId, string newRole, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (!_users.TryGetValue(targetUserId, out UserRecord? u))
                return Task.FromResult<UserRecord?>(null);
            string prev = u.Role;
            UserRecord updated = u with { Role = newRole, UpdatedAt = DateTimeOffset.UtcNow };
            _users[targetUserId] = updated;
            AddAuditUnsafe(targetUserId, "role.updated", "Rôle modifié : " + prev + " → " + newRole + ".");
            if (adminUserId != targetUserId)
            {
                AddAuditUnsafe(adminUserId, "admin.role_updated", "Rôle de « " + u.DisplayName + " » modifié : " + prev + " → " + newRole + ".");
            }
            return Task.FromResult<UserRecord?>(updated);
        }
    }

    public Task<int> CountAdminsAsync(CancellationToken ct = default)
    {
        lock (_lock)
        {
            return Task.FromResult(_users.Values.Count(u => string.Equals(u.Role, "admin", StringComparison.Ordinal)));
        }
    }

    public Task<AdminOverviewData> GetAdminOverviewAsync(int offset = 0, int limit = 25, CancellationToken ct = default)
    {
        lock (_lock)
        {
            int safeOffset = Math.Max(0, offset);
            int safeLimit = Math.Clamp(limit, 1, 100);

            DateTimeOffset now = DateTimeOffset.UtcNow;
            DateTimeOffset d7 = now.AddDays(-7);
            DateTimeOffset d30 = now.AddDays(-30);

            int roleUser = 0;
            int roleTester = 0;
            int roleAdmin = 0;
            int active7d = 0;
            int active30d = 0;
            List<AdminUserRowData> orderedRows = new();

            foreach (UserRecord u in _users.Values.OrderByDescending(x => x.CreatedAt).ThenBy(x => x.Id))
            {
                if (string.Equals(u.Role, "admin", StringComparison.Ordinal)) roleAdmin++;
                else if (string.Equals(u.Role, "tester", StringComparison.Ordinal)) roleTester++;
                else roleUser++;

                List<DeviceRecord> userDevs = _devices.Values.Where(d => d.UserId == u.Id).ToList();
                List<PasskeyRecord> userPks = _passkeys.Values.Where(p => p.UserId == u.Id).ToList();
                DateTimeOffset lastActive = u.UpdatedAt;
                foreach (DeviceRecord d in userDevs)
                {
                    if (d.LastSeenAt > lastActive) lastActive = d.LastSeenAt;
                }
                foreach (PasskeyRecord p in userPks)
                {
                    if (p.LastUsedAt > lastActive) lastActive = p.LastUsedAt;
                }

                if (lastActive >= d7) active7d++;
                if (lastActive >= d30) active30d++;

                orderedRows.Add(new AdminUserRowData(
                    u,
                    userDevs.Count(d => d.RevokedAt is null),
                    userDevs.Count,
                    userPks.Count,
                    lastActive));
            }

            List<AdminUserRowData> pagedRows = orderedRows.Skip(safeOffset).Take(safeLimit).ToList();
            int activeDevs = _devices.Values.Count(d => d.RevokedAt is null);
            int revokedDevs = _devices.Values.Count(d => d.RevokedAt is not null);
            int activeSessions = _sessionsByHash.Values.Count(s => s.RevokedAt is null && s.ExpiresAt > now);

            return Task.FromResult(new AdminOverviewData(
                _users.Count,
                roleUser,
                roleTester,
                roleAdmin,
                active7d,
                active30d,
                activeDevs,
                revokedDevs,
                _passkeys.Count,
                activeSessions,
                _downloads.Values.OrderBy(x => x.PackageKey).ToList(),
                pagedRows,
                safeOffset,
                safeLimit));
        }
    }

    public Task DeleteUserCascadeAsync(Guid userId, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (_users.Remove(userId, out UserRecord? u))
            {
                _discordToUser.Remove(u.DiscordId);
            }

            foreach (string k in _sessionsByHash.Where(kv => kv.Value.UserId == userId).Select(kv => kv.Key).ToList())
                _sessionsByHash.Remove(k);
            foreach (Guid k in _devices.Where(kv => kv.Value.UserId == userId).Select(kv => kv.Key).ToList())
                _devices.Remove(k);
            foreach (string k in _refreshByHash.Where(kv => kv.Value.UserId == userId).Select(kv => kv.Key).ToList())
                _refreshByHash.Remove(k);
            foreach (string k in _deviceCodesByHash.Where(kv => kv.Value.ApprovedUserId == userId).Select(kv => kv.Key).ToList())
            {
                _userCodeToDeviceHash.Remove(_deviceCodesByHash[k].UserCode);
                _deviceCodesByHash.Remove(k);
            }
            foreach (Guid k in _passkeys.Where(kv => kv.Value.UserId == userId).Select(kv => kv.Key).ToList())
            {
                _credentialIdToPasskey.Remove(_passkeys[k].CredentialId);
                _passkeys.Remove(k);
            }
            foreach (string k in _challengesByHash.Where(kv => kv.Value.UserId == userId).Select(kv => kv.Key).ToList())
            {
                _challengesByHash.Remove(k);
            }
            _audit.RemoveAll(a => a.UserId == userId);
            return Task.CompletedTask;
        }
    }

    public Task<(string RawToken, WebSessionRecord Session)> CreateWebSessionAsync(Guid userId, TimeSpan ttl, CancellationToken ct = default)
    {
        lock (_lock)
        {
            string raw = Es256JwtService.GenerateRandomToken(32);
            string hash = Es256JwtService.Sha256Hex(raw);
            string csrf = Es256JwtService.GenerateRandomToken(24);
            DateTimeOffset now = DateTimeOffset.UtcNow;
            WebSessionRecord rec = new(Guid.NewGuid(), userId, hash, csrf, now, now.Add(ttl), null);
            _sessionsByHash[hash] = rec;
            return Task.FromResult((raw, rec));
        }
    }

    public Task<WebSessionRecord?> GetActiveWebSessionAsync(string rawSessionToken, CancellationToken ct = default)
    {
        lock (_lock)
        {
            string hash = Es256JwtService.Sha256Hex(rawSessionToken);
            if (!_sessionsByHash.TryGetValue(hash, out WebSessionRecord? rec))
                return Task.FromResult<WebSessionRecord?>(null);
            if (rec.RevokedAt is not null || rec.ExpiresAt <= DateTimeOffset.UtcNow)
                return Task.FromResult<WebSessionRecord?>(null);
            return Task.FromResult<WebSessionRecord?>(rec);
        }
    }

    public Task RevokeWebSessionAsync(string rawSessionToken, CancellationToken ct = default)
    {
        lock (_lock)
        {
            string hash = Es256JwtService.Sha256Hex(rawSessionToken);
            if (_sessionsByHash.TryGetValue(hash, out WebSessionRecord? rec) && rec.RevokedAt is null)
            {
                _sessionsByHash[hash] = rec with { RevokedAt = DateTimeOffset.UtcNow };
                AddAuditUnsafe(rec.UserId, "session.logout", "Déconnexion du portail Web (session révoquée).");
            }
            return Task.CompletedTask;
        }
    }

    public Task SaveOAuthStateAsync(string stateHash, string codeVerifier, TimeSpan ttl, CancellationToken ct = default)
    {
        lock (_lock)
        {
            DateTimeOffset now = DateTimeOffset.UtcNow;
            _statesByHash[stateHash] = new OAuthStateRecord(stateHash, codeVerifier, now, now.Add(ttl));
            return Task.CompletedTask;
        }
    }

    public Task<OAuthStateRecord?> ConsumeOAuthStateAsync(string stateHash, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (!_statesByHash.Remove(stateHash, out OAuthStateRecord? rec))
                return Task.FromResult<OAuthStateRecord?>(null);
            if (rec.ExpiresAt <= DateTimeOffset.UtcNow)
                return Task.FromResult<OAuthStateRecord?>(null);
            return Task.FromResult<OAuthStateRecord?>(rec);
        }
    }

    public Task<DeviceCodeRecord> CreateDeviceCodeAsync(string rawDeviceCode, string userCode, string clientId, string scope, TimeSpan ttl, CancellationToken ct = default)
    {
        lock (_lock)
        {
            string hash = Es256JwtService.Sha256Hex(rawDeviceCode);
            DateTimeOffset now = DateTimeOffset.UtcNow;
            DeviceCodeRecord rec = new(Guid.NewGuid(), hash, userCode, clientId, scope, "pending", null, null, now, now.Add(ttl), null);
            _deviceCodesByHash[hash] = rec;
            _userCodeToDeviceHash[userCode] = hash;
            return Task.FromResult(rec);
        }
    }

    public Task<DeviceApproveResult> ApproveDeviceCodeAsync(string userCode, Guid userId, string deviceLabel, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (!_userCodeToDeviceHash.TryGetValue(userCode, out string? hash) || !_deviceCodesByHash.TryGetValue(hash, out DeviceCodeRecord? rec))
                return Task.FromResult(new DeviceApproveResult(false, "invalid_code", null));

            if (rec.ExpiresAt <= DateTimeOffset.UtcNow)
                return Task.FromResult(new DeviceApproveResult(false, "expired_token", null));

            if (!string.Equals(rec.Status, "pending", StringComparison.Ordinal))
                return Task.FromResult(new DeviceApproveResult(false, "already_used", null));

            DateTimeOffset now = DateTimeOffset.UtcNow;
            DeviceRecord dev = new(Guid.NewGuid(), userId, deviceLabel, userCode, now, now, null);
            _devices[dev.Id] = dev;
            _deviceCodesByHash[hash] = rec with { Status = "approved", ApprovedUserId = userId, ApprovedDeviceId = dev.Id };
            AddAuditUnsafe(userId, "device.paired", "Appairage RFC 8628 réussi pour « " + deviceLabel + " » (" + userCode + ").");
            return Task.FromResult(new DeviceApproveResult(true, null, dev));
        }
    }

    public Task<DevicePollResult> PollAndConsumeDeviceCodeAsync(string rawDeviceCode, CancellationToken ct = default)
    {
        lock (_lock)
        {
            string hash = Es256JwtService.Sha256Hex(rawDeviceCode);
            if (!_deviceCodesByHash.TryGetValue(hash, out DeviceCodeRecord? rec))
                return Task.FromResult(new DevicePollResult("invalid_grant", Guid.Empty, Guid.Empty, string.Empty));

            DateTimeOffset now = DateTimeOffset.UtcNow;
            if (rec.ExpiresAt <= now)
                return Task.FromResult(new DevicePollResult("expired_token", Guid.Empty, Guid.Empty, string.Empty));

            if (string.Equals(rec.Status, "pending", StringComparison.Ordinal))
            {
                bool tooFast = rec.LastPolledAt.HasValue && (now - rec.LastPolledAt.Value) < MinDevicePollInterval;
                _deviceCodesByHash[hash] = rec with { LastPolledAt = now };
                return Task.FromResult(new DevicePollResult(tooFast ? "slow_down" : "authorization_pending", Guid.Empty, Guid.Empty, string.Empty));
            }

            if (string.Equals(rec.Status, "approved", StringComparison.Ordinal) &&
                rec.ApprovedUserId.HasValue && rec.ApprovedDeviceId.HasValue)
            {
                _deviceCodesByHash[hash] = rec with { Status = "consumed", LastPolledAt = now };
                _userCodeToDeviceHash.Remove(rec.UserCode);
                return Task.FromResult(new DevicePollResult("approved", rec.ApprovedUserId.Value, rec.ApprovedDeviceId.Value, rec.Scope));
            }

            return Task.FromResult(new DevicePollResult("invalid_grant", Guid.Empty, Guid.Empty, string.Empty));
        }
    }

    public Task<string> IssueRefreshTokenAsync(Guid userId, Guid deviceId, string scope, TimeSpan ttl, CancellationToken ct = default)
    {
        lock (_lock)
        {
            string raw = Es256JwtService.GenerateRandomToken(32);
            string hash = Es256JwtService.Sha256Hex(raw);
            DateTimeOffset now = DateTimeOffset.UtcNow;
            RefreshTokenRecord rec = new(Guid.NewGuid(), Guid.NewGuid(), userId, deviceId, hash, scope, now, now.Add(ttl), null, null);
            _refreshByHash[hash] = rec;
            return Task.FromResult(raw);
        }
    }

    public Task<RefreshRotationResult> RotateRefreshTokenAsync(string rawRefreshToken, TimeSpan ttl, CancellationToken ct = default)
    {
        lock (_lock)
        {
            string hash = Es256JwtService.Sha256Hex(rawRefreshToken);
            if (!_refreshByHash.TryGetValue(hash, out RefreshTokenRecord? rec))
                return Task.FromResult(new RefreshRotationResult(false, false, null, Guid.Empty, Guid.Empty, string.Empty));

            DateTimeOffset now = DateTimeOffset.UtcNow;
            if (rec.UsedAt is not null || rec.RevokedAt is not null)
            {
                RevokeFamilyAndDeviceUnsafe(rec.FamilyId, rec.UserId, rec.DeviceId, now, "Alerte sécurité : réutilisation d'un refresh token détectée — appareil révoqué.");
                return Task.FromResult(new RefreshRotationResult(false, true, null, rec.UserId, rec.DeviceId, rec.Scope));
            }

            if (rec.ExpiresAt <= now)
                return Task.FromResult(new RefreshRotationResult(false, false, null, Guid.Empty, Guid.Empty, string.Empty));

            if (!_devices.TryGetValue(rec.DeviceId, out DeviceRecord? dev) || dev.RevokedAt is not null)
                return Task.FromResult(new RefreshRotationResult(false, false, null, Guid.Empty, Guid.Empty, string.Empty));

            _refreshByHash[hash] = rec with { UsedAt = now };
            _devices[rec.DeviceId] = dev with { LastSeenAt = now };

            string nextRaw = Es256JwtService.GenerateRandomToken(32);
            string nextHash = Es256JwtService.Sha256Hex(nextRaw);
            RefreshTokenRecord next = new(Guid.NewGuid(), rec.FamilyId, rec.UserId, rec.DeviceId, nextHash, rec.Scope, now, now.Add(ttl), null, null);
            _refreshByHash[nextHash] = next;

            return Task.FromResult(new RefreshRotationResult(true, false, nextRaw, rec.UserId, rec.DeviceId, rec.Scope));
        }
    }

    public Task<DeviceRecord?> GetDeviceByIdAsync(Guid deviceId, CancellationToken ct = default)
    {
        lock (_lock)
        {
            return Task.FromResult(_devices.TryGetValue(deviceId, out DeviceRecord? d) ? d : null);
        }
    }

    public Task<List<DeviceRecord>> ListDevicesAsync(Guid userId, CancellationToken ct = default)
    {
        lock (_lock)
        {
            List<DeviceRecord> list = _devices.Values
                .Where(d => d.UserId == userId)
                .OrderByDescending(d => d.CreatedAt)
                .ToList();
            return Task.FromResult(list);
        }
    }

    public Task<bool> RevokeDeviceAsync(Guid userId, Guid deviceId, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (!_devices.TryGetValue(deviceId, out DeviceRecord? dev) || dev.UserId != userId)
                return Task.FromResult(false);
            if (dev.RevokedAt is null)
            {
                DateTimeOffset now = DateTimeOffset.UtcNow;
                _devices[deviceId] = dev with { RevokedAt = now };
                foreach (string k in _refreshByHash.Where(kv => kv.Value.DeviceId == deviceId && kv.Value.RevokedAt is null).Select(kv => kv.Key).ToList())
                {
                    _refreshByHash[k] = _refreshByHash[k] with { RevokedAt = now };
                }
                AddAuditUnsafe(userId, "device.revoked", "Révocation immédiate de l'appareil « " + dev.Label + " » (" + dev.PairCode + ").");
            }
            return Task.FromResult(true);
        }
    }

    public Task SaveWebAuthnChallengeAsync(string challengeHash, string purpose, Guid? userId, string optionsJson, TimeSpan ttl, CancellationToken ct = default)
    {
        lock (_lock)
        {
            DateTimeOffset now = DateTimeOffset.UtcNow;
            foreach (string expiredKey in _challengesByHash.Where(kv => kv.Value.ExpiresAt <= now).Select(kv => kv.Key).ToList())
            {
                _challengesByHash.Remove(expiredKey);
            }
            _challengesByHash[challengeHash] = new WebAuthnChallengeRecord(challengeHash, purpose, userId, optionsJson, now, now.Add(ttl));
            return Task.CompletedTask;
        }
    }

    public Task<WebAuthnChallengeRecord?> ConsumeWebAuthnChallengeAsync(string challengeHash, string purpose, Guid? expectedUserId, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (!_challengesByHash.Remove(challengeHash, out WebAuthnChallengeRecord? rec))
                return Task.FromResult<WebAuthnChallengeRecord?>(null);
            if (rec.ExpiresAt <= DateTimeOffset.UtcNow)
                return Task.FromResult<WebAuthnChallengeRecord?>(null);
            if (!string.Equals(rec.Purpose, purpose, StringComparison.Ordinal))
                return Task.FromResult<WebAuthnChallengeRecord?>(null);
            if (expectedUserId.HasValue && rec.UserId != expectedUserId)
                return Task.FromResult<WebAuthnChallengeRecord?>(null);
            return Task.FromResult<WebAuthnChallengeRecord?>(rec);
        }
    }

    public Task<PasskeyRecord?> CreatePasskeyAsync(Guid userId, string credentialId, string label, string credType, string publicKeyCose, long signCount, string transports, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (_credentialIdToPasskey.ContainsKey(credentialId))
                return Task.FromResult<PasskeyRecord?>(null);
            DateTimeOffset now = DateTimeOffset.UtcNow;
            PasskeyRecord rec = new(Guid.NewGuid(), userId, credentialId, label, credType, publicKeyCose, signCount, transports, now, now);
            _passkeys[rec.Id] = rec;
            _credentialIdToPasskey[credentialId] = rec.Id;
            AddAuditUnsafe(userId, "passkey.added", "Passkey WebAuthn ajoutée : « " + label + " ».");
            return Task.FromResult<PasskeyRecord?>(rec);
        }
    }

    public Task<PasskeyRecord?> GetPasskeyByCredentialIdAsync(string credentialId, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (_credentialIdToPasskey.TryGetValue(credentialId, out Guid id) && _passkeys.TryGetValue(id, out PasskeyRecord? rec))
                return Task.FromResult<PasskeyRecord?>(rec);
            return Task.FromResult<PasskeyRecord?>(null);
        }
    }

    public Task<List<PasskeyRecord>> ListPasskeysAsync(Guid userId, CancellationToken ct = default)
    {
        lock (_lock)
        {
            List<PasskeyRecord> list = _passkeys.Values
                .Where(p => p.UserId == userId)
                .OrderByDescending(p => p.CreatedAt)
                .ToList();
            return Task.FromResult(list);
        }
    }

    public Task<bool> UpdatePasskeyUsageAsync(Guid passkeyId, long newSignCount, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (!_passkeys.TryGetValue(passkeyId, out PasskeyRecord? rec) || rec.SignCount > newSignCount)
            {
                return Task.FromResult(false);
            }
            _passkeys[passkeyId] = rec with { SignCount = newSignCount, LastUsedAt = DateTimeOffset.UtcNow };
            return Task.FromResult(true);
        }
    }

    public Task<bool> DeletePasskeyAsync(Guid userId, Guid passkeyId, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (!_passkeys.TryGetValue(passkeyId, out PasskeyRecord? rec) || rec.UserId != userId)
                return Task.FromResult(false);
            _passkeys.Remove(passkeyId);
            _credentialIdToPasskey.Remove(rec.CredentialId);
            AddAuditUnsafe(userId, "passkey.deleted", "Passkey WebAuthn supprimée : « " + rec.Label + " ».");
            return Task.FromResult(true);
        }
    }

    public Task AppendAuditAsync(Guid userId, string action, string detail, CancellationToken ct = default)
    {
        lock (_lock)
        {
            AddAuditUnsafe(userId, action, detail);
            return Task.CompletedTask;
        }
    }

    public Task<List<AuditEventRecord>> ListAuditAsync(Guid userId, int limit = 16, CancellationToken ct = default)
    {
        lock (_lock)
        {
            return Task.FromResult(_audit.Where(a => a.UserId == userId).OrderByDescending(a => a.Id).Take(limit).ToList());
        }
    }

    public Task<int> PurgeExpiredAsync(CancellationToken ct = default)
    {
        lock (_lock)
        {
            DateTimeOffset now = DateTimeOffset.UtcNow;
            DateTimeOffset revokedCutoff = now.AddDays(-7);
            int removed = 0;

            foreach (string k in _statesByHash.Where(kv => kv.Value.ExpiresAt <= now).Select(kv => kv.Key).ToList())
            {
                _statesByHash.Remove(k);
                removed++;
            }
            foreach (string k in _challengesByHash.Where(kv => kv.Value.ExpiresAt <= now).Select(kv => kv.Key).ToList())
            {
                _challengesByHash.Remove(k);
                removed++;
            }
            foreach (string k in _deviceCodesByHash.Where(kv => kv.Value.ExpiresAt <= now).Select(kv => kv.Key).ToList())
            {
                _userCodeToDeviceHash.Remove(_deviceCodesByHash[k].UserCode);
                _deviceCodesByHash.Remove(k);
                removed++;
            }
            foreach (string k in _sessionsByHash.Where(kv => kv.Value.ExpiresAt <= now || (kv.Value.RevokedAt is not null && kv.Value.RevokedAt <= revokedCutoff)).Select(kv => kv.Key).ToList())
            {
                _sessionsByHash.Remove(k);
                removed++;
            }
            foreach (string k in _refreshByHash.Where(kv => kv.Value.ExpiresAt <= now || (kv.Value.RevokedAt is not null && kv.Value.RevokedAt <= revokedCutoff)).Select(kv => kv.Key).ToList())
            {
                _refreshByHash.Remove(k);
                removed++;
            }
            DateTimeOffset auditCutoff = now.AddDays(-180);
            removed += _audit.RemoveAll(a => a.CreatedAt <= auditCutoff);
            return Task.FromResult(removed);
        }
    }

    private void RevokeFamilyAndDeviceUnsafe(Guid familyId, Guid userId, Guid deviceId, DateTimeOffset now, string detail)
    {
        foreach (string k in _refreshByHash.Where(kv => (kv.Value.FamilyId == familyId || kv.Value.DeviceId == deviceId) && kv.Value.RevokedAt is null).Select(kv => kv.Key).ToList())
        {
            _refreshByHash[k] = _refreshByHash[k] with { RevokedAt = now };
        }
        if (_devices.TryGetValue(deviceId, out DeviceRecord? dev) && dev.RevokedAt is null)
        {
            _devices[deviceId] = dev with { RevokedAt = now };
        }
        AddAuditUnsafe(userId, "security.refresh_reuse", detail);
    }

    private void AddAuditUnsafe(Guid userId, string action, string detail)
    {
        _auditSeq++;
        _audit.Add(new AuditEventRecord(_auditSeq, userId, action, detail, DateTimeOffset.UtcNow));
    }
}
