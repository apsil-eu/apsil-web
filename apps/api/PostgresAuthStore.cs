using Npgsql;

namespace Apsil.Api;

public sealed class PostgresAuthStore : IApsilAuthStore, IAsyncDisposable
{
    private static readonly TimeSpan MinDevicePollInterval = TimeSpan.FromSeconds(5);
    private readonly NpgsqlDataSource _ds;
    private readonly SemaphoreSlim _schemaLock = new(1, 1);
    private volatile bool _schemaReady;

    public bool IsReady => _schemaReady;

    public PostgresAuthStore(string connectionString)
    {
        _ds = NpgsqlDataSource.Create(connectionString);
    }

    public async ValueTask DisposeAsync()
    {
        _schemaLock.Dispose();
        await _ds.DisposeAsync();
    }

    public async Task EnsureSchemaAsync(CancellationToken ct = default)
    {
        const string sql = """
            CREATE TABLE IF NOT EXISTS users (
                id            UUID PRIMARY KEY,
                discord_id    TEXT NOT NULL UNIQUE,
                display_name  TEXT NOT NULL,
                privacy_level TEXT NOT NULL DEFAULT 'Approx',
                created_at    TIMESTAMPTZ NOT NULL,
                updated_at    TIMESTAMPTZ NOT NULL
            );

            CREATE TABLE IF NOT EXISTS web_sessions (
                id          UUID PRIMARY KEY,
                user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                token_hash  TEXT NOT NULL UNIQUE,
                csrf_token  TEXT NOT NULL,
                created_at  TIMESTAMPTZ NOT NULL,
                expires_at  TIMESTAMPTZ NOT NULL,
                revoked_at  TIMESTAMPTZ NULL
            );

            CREATE TABLE IF NOT EXISTS oauth_states (
                state_hash    TEXT PRIMARY KEY,
                code_verifier TEXT NOT NULL,
                created_at    TIMESTAMPTZ NOT NULL,
                expires_at    TIMESTAMPTZ NOT NULL
            );

            CREATE TABLE IF NOT EXISTS devices (
                id           UUID PRIMARY KEY,
                user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                label        TEXT NOT NULL,
                pair_code    TEXT NOT NULL,
                created_at   TIMESTAMPTZ NOT NULL,
                last_seen_at TIMESTAMPTZ NOT NULL,
                revoked_at   TIMESTAMPTZ NULL
            );

            CREATE TABLE IF NOT EXISTS device_codes (
                id                 UUID PRIMARY KEY,
                device_code_hash   TEXT NOT NULL UNIQUE,
                user_code          TEXT NOT NULL UNIQUE,
                client_id          TEXT NOT NULL,
                scope              TEXT NOT NULL,
                status             TEXT NOT NULL,
                approved_user_id   UUID NULL REFERENCES users(id) ON DELETE CASCADE,
                approved_device_id UUID NULL REFERENCES devices(id) ON DELETE CASCADE,
                created_at         TIMESTAMPTZ NOT NULL,
                expires_at         TIMESTAMPTZ NOT NULL,
                last_polled_at     TIMESTAMPTZ NULL
            );

            CREATE TABLE IF NOT EXISTS refresh_tokens (
                id          UUID PRIMARY KEY,
                family_id   UUID NOT NULL,
                user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                device_id   UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
                token_hash  TEXT NOT NULL UNIQUE,
                scope       TEXT NOT NULL,
                created_at  TIMESTAMPTZ NOT NULL,
                expires_at  TIMESTAMPTZ NOT NULL,
                used_at     TIMESTAMPTZ NULL,
                revoked_at  TIMESTAMPTZ NULL
            );

            CREATE TABLE IF NOT EXISTS audit_log (
                id         BIGSERIAL PRIMARY KEY,
                user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                action     TEXT NOT NULL,
                detail     TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL
            );

            CREATE TABLE IF NOT EXISTS webauthn_credentials (
                id              UUID PRIMARY KEY,
                user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                credential_id   TEXT NOT NULL UNIQUE,
                label           TEXT NOT NULL,
                cred_type       TEXT NOT NULL DEFAULT 'public-key',
                public_key_cose TEXT NOT NULL,
                sign_count      BIGINT NOT NULL DEFAULT 0,
                transports      TEXT NOT NULL DEFAULT '',
                created_at      TIMESTAMPTZ NOT NULL,
                last_used_at    TIMESTAMPTZ NOT NULL
            );

            CREATE TABLE IF NOT EXISTS webauthn_challenges (
                challenge_hash TEXT PRIMARY KEY,
                purpose        TEXT NOT NULL,
                user_id        UUID NULL REFERENCES users(id) ON DELETE CASCADE,
                options_json   TEXT NOT NULL,
                created_at     TIMESTAMPTZ NOT NULL,
                expires_at     TIMESTAMPTZ NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);
            CREATE INDEX IF NOT EXISTS idx_refresh_family ON refresh_tokens(family_id);
            CREATE INDEX IF NOT EXISTS idx_refresh_device ON refresh_tokens(device_id);
            CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id, id DESC);
            CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
            CREATE INDEX IF NOT EXISTS idx_webauthn_cred_user ON webauthn_credentials(user_id);

            ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';

            CREATE TABLE IF NOT EXISTS download_counters (
                package_key TEXT PRIMARY KEY,
                count       BIGINT NOT NULL DEFAULT 0,
                updated_at  TIMESTAMPTZ NOT NULL
            );
            """;

        const int maxAttempts = 5;
        int delayMs = 500;
        await _schemaLock.WaitAsync(ct);
        try
        {
            if (_schemaReady) return;
            for (int attempt = 1; ; attempt++)
            {
                try
                {
                    await using NpgsqlCommand cmd = _ds.CreateCommand(sql);
                    await cmd.ExecuteNonQueryAsync(ct);
                    _schemaReady = true;
                    return;
                }
                catch (Exception ex) when (attempt < maxAttempts && !ct.IsCancellationRequested && (ex is NpgsqlException or TimeoutException))
                {
                    await Task.Delay(delayMs, ct);
                    delayMs = Math.Min(delayMs * 2, 8000);
                }
            }
        }
        finally
        {
            _schemaLock.Release();
        }
    }

    public async Task<UserRecord> UpsertDiscordUserAsync(string discordId, string displayName, bool isBootstrapAdmin = false, CancellationToken ct = default)
    {
        DateTimeOffset now = DateTimeOffset.UtcNow;
        Guid candidateId = Guid.NewGuid();
        string initialRole = isBootstrapAdmin ? "admin" : "user";
        const string sql = """
            INSERT INTO users (id, discord_id, display_name, privacy_level, role, created_at, updated_at)
            VALUES ($1, $2, $3, 'Approx', $5, $4, $4)
            ON CONFLICT (discord_id) DO UPDATE
              SET display_name = EXCLUDED.display_name,
                  role         = CASE WHEN $6 THEN 'admin' ELSE users.role END,
                  updated_at   = EXCLUDED.updated_at
            RETURNING id, discord_id, display_name, privacy_level, role, created_at, updated_at;
            """;

        await using NpgsqlCommand cmd = _ds.CreateCommand(sql);
        cmd.Parameters.AddWithValue(candidateId);
        cmd.Parameters.AddWithValue(discordId);
        cmd.Parameters.AddWithValue(displayName);
        cmd.Parameters.AddWithValue(now);
        cmd.Parameters.AddWithValue(initialRole);
        cmd.Parameters.AddWithValue(isBootstrapAdmin);

        await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        await r.ReadAsync(ct);
        UserRecord user = ReadUser(r);
        await r.CloseAsync();

        if (user.Id == candidateId)
        {
            await AppendAuditAsync(user.Id, "account.created", "Compte initialisé via Discord OAuth2 (scope identify).", ct);
        }
        return user;
    }

    public async Task<UserRecord?> GetUserByIdAsync(Guid userId, CancellationToken ct = default)
    {
        await using NpgsqlCommand cmd = _ds.CreateCommand("SELECT id, discord_id, display_name, privacy_level, role, created_at, updated_at FROM users WHERE id = $1;");
        cmd.Parameters.AddWithValue(userId);
        await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        return await r.ReadAsync(ct) ? ReadUser(r) : null;
    }

    public async Task<UserRecord?> UpdatePrivacyLevelAsync(Guid userId, string privacyLevel, CancellationToken ct = default)
    {
        DateTimeOffset now = DateTimeOffset.UtcNow;
        await using NpgsqlCommand cmd = _ds.CreateCommand("UPDATE users SET privacy_level = $2, updated_at = $3 WHERE id = $1 RETURNING id, discord_id, display_name, privacy_level, role, created_at, updated_at;");
        cmd.Parameters.AddWithValue(userId);
        cmd.Parameters.AddWithValue(privacyLevel);
        cmd.Parameters.AddWithValue(now);
        await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;
        UserRecord updated = ReadUser(r);
        await r.CloseAsync();
        await AppendAuditAsync(userId, "privacy.updated", "Niveau de confidentialité cible réglé sur « " + privacyLevel + " ».", ct);
        return updated;
    }

    public async Task DeleteUserCascadeAsync(Guid userId, CancellationToken ct = default)
    {
        await using NpgsqlCommand cmd = _ds.CreateCommand("DELETE FROM users WHERE id = $1;");
        cmd.Parameters.AddWithValue(userId);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<(string RawToken, WebSessionRecord Session)> CreateWebSessionAsync(Guid userId, TimeSpan ttl, CancellationToken ct = default)
    {
        string raw = Es256JwtService.GenerateRandomToken(32);
        string hash = Es256JwtService.Sha256Hex(raw);
        string csrf = Es256JwtService.GenerateRandomToken(24);
        DateTimeOffset now = DateTimeOffset.UtcNow;
        DateTimeOffset exp = now.Add(ttl);
        Guid id = Guid.NewGuid();

        await using NpgsqlCommand cmd = _ds.CreateCommand("""
            INSERT INTO web_sessions (id, user_id, token_hash, csrf_token, created_at, expires_at)
            VALUES ($1, $2, $3, $4, $5, $6);
            """);
        cmd.Parameters.AddWithValue(id);
        cmd.Parameters.AddWithValue(userId);
        cmd.Parameters.AddWithValue(hash);
        cmd.Parameters.AddWithValue(csrf);
        cmd.Parameters.AddWithValue(now);
        cmd.Parameters.AddWithValue(exp);
        await cmd.ExecuteNonQueryAsync(ct);

        return (raw, new WebSessionRecord(id, userId, hash, csrf, now, exp, null));
    }

    public async Task<WebSessionRecord?> GetActiveWebSessionAsync(string rawSessionToken, CancellationToken ct = default)
    {
        string hash = Es256JwtService.Sha256Hex(rawSessionToken);
        await using NpgsqlCommand cmd = _ds.CreateCommand("""
            SELECT id, user_id, token_hash, csrf_token, created_at, expires_at, revoked_at
            FROM web_sessions
            WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > NOW();
            """);
        cmd.Parameters.AddWithValue(hash);
        await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;
        return new WebSessionRecord(
            r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetString(3),
            r.GetFieldValue<DateTimeOffset>(4), r.GetFieldValue<DateTimeOffset>(5),
            r.IsDBNull(6) ? null : r.GetFieldValue<DateTimeOffset>(6));
    }

    public async Task RevokeWebSessionAsync(string rawSessionToken, CancellationToken ct = default)
    {
        string hash = Es256JwtService.Sha256Hex(rawSessionToken);
        await using NpgsqlCommand cmd = _ds.CreateCommand("""
            UPDATE web_sessions SET revoked_at = NOW()
            WHERE token_hash = $1 AND revoked_at IS NULL
            RETURNING user_id;
            """);
        cmd.Parameters.AddWithValue(hash);
        object? uid = await cmd.ExecuteScalarAsync(ct);
        if (uid is Guid userId)
        {
            await AppendAuditAsync(userId, "session.logout", "Déconnexion du portail Web (session révoquée).", ct);
        }
    }

    public async Task SaveOAuthStateAsync(string stateHash, string codeVerifier, TimeSpan ttl, CancellationToken ct = default)
    {
        DateTimeOffset now = DateTimeOffset.UtcNow;
        await using NpgsqlCommand cmd = _ds.CreateCommand("""
            INSERT INTO oauth_states (state_hash, code_verifier, created_at, expires_at)
            VALUES ($1, $2, $3, $4);
            """);
        cmd.Parameters.AddWithValue(stateHash);
        cmd.Parameters.AddWithValue(codeVerifier);
        cmd.Parameters.AddWithValue(now);
        cmd.Parameters.AddWithValue(now.Add(ttl));
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<OAuthStateRecord?> ConsumeOAuthStateAsync(string stateHash, CancellationToken ct = default)
    {
        await using NpgsqlCommand cmd = _ds.CreateCommand("""
            DELETE FROM oauth_states
            WHERE state_hash = $1 AND expires_at > NOW()
            RETURNING state_hash, code_verifier, created_at, expires_at;
            """);
        cmd.Parameters.AddWithValue(stateHash);
        await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;
        return new OAuthStateRecord(r.GetString(0), r.GetString(1), r.GetFieldValue<DateTimeOffset>(2), r.GetFieldValue<DateTimeOffset>(3));
    }

    public async Task<DeviceCodeRecord> CreateDeviceCodeAsync(string rawDeviceCode, string userCode, string clientId, string scope, TimeSpan ttl, CancellationToken ct = default)
    {
        Guid id = Guid.NewGuid();
        string hash = Es256JwtService.Sha256Hex(rawDeviceCode);
        DateTimeOffset now = DateTimeOffset.UtcNow;
        DateTimeOffset exp = now.Add(ttl);

        await using NpgsqlCommand cmd = _ds.CreateCommand("""
            INSERT INTO device_codes (id, device_code_hash, user_code, client_id, scope, status, created_at, expires_at)
            VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7);
            """);
        cmd.Parameters.AddWithValue(id);
        cmd.Parameters.AddWithValue(hash);
        cmd.Parameters.AddWithValue(userCode);
        cmd.Parameters.AddWithValue(clientId);
        cmd.Parameters.AddWithValue(scope);
        cmd.Parameters.AddWithValue(now);
        cmd.Parameters.AddWithValue(exp);
        await cmd.ExecuteNonQueryAsync(ct);

        return new DeviceCodeRecord(id, hash, userCode, clientId, scope, "pending", null, null, now, exp, null);
    }

    public async Task<DeviceApproveResult> ApproveDeviceCodeAsync(string userCode, Guid userId, string deviceLabel, CancellationToken ct = default)
    {
        await using NpgsqlConnection conn = await _ds.OpenConnectionAsync(ct);
        await using NpgsqlTransaction tx = await conn.BeginTransactionAsync(ct);

        string status;
        DateTimeOffset exp;
        await using (NpgsqlCommand sel = new("SELECT status, expires_at FROM device_codes WHERE user_code = $1 FOR UPDATE;", conn, tx))
        {
            sel.Parameters.AddWithValue(userCode);
            await using NpgsqlDataReader r = await sel.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return new DeviceApproveResult(false, "invalid_code", null);
            status = r.GetString(0);
            exp = r.GetFieldValue<DateTimeOffset>(1);
        }

        if (exp <= DateTimeOffset.UtcNow) return new DeviceApproveResult(false, "expired_token", null);
        if (!string.Equals(status, "pending", StringComparison.Ordinal)) return new DeviceApproveResult(false, "already_used", null);

        Guid devId = Guid.NewGuid();
        DateTimeOffset now = DateTimeOffset.UtcNow;
        await using (NpgsqlCommand insDev = new("""
            INSERT INTO devices (id, user_id, label, pair_code, created_at, last_seen_at)
            VALUES ($1, $2, $3, $4, $5, $5);
            """, conn, tx))
        {
            insDev.Parameters.AddWithValue(devId);
            insDev.Parameters.AddWithValue(userId);
            insDev.Parameters.AddWithValue(deviceLabel);
            insDev.Parameters.AddWithValue(userCode);
            insDev.Parameters.AddWithValue(now);
            await insDev.ExecuteNonQueryAsync(ct);
        }

        await using (NpgsqlCommand upd = new("""
            UPDATE device_codes
            SET status = 'approved', approved_user_id = $2, approved_device_id = $3
            WHERE user_code = $1;
            """, conn, tx))
        {
            upd.Parameters.AddWithValue(userCode);
            upd.Parameters.AddWithValue(userId);
            upd.Parameters.AddWithValue(devId);
            await upd.ExecuteNonQueryAsync(ct);
        }

        await using (NpgsqlCommand aud = new("INSERT INTO audit_log (user_id, action, detail, created_at) VALUES ($1, $2, $3, $4);", conn, tx))
        {
            aud.Parameters.AddWithValue(userId);
            aud.Parameters.AddWithValue("device.paired");
            aud.Parameters.AddWithValue("Appairage RFC 8628 réussi pour « " + deviceLabel + " » (" + userCode + ").");
            aud.Parameters.AddWithValue(now);
            await aud.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return new DeviceApproveResult(true, null, new DeviceRecord(devId, userId, deviceLabel, userCode, now, now, null));
    }

    public async Task<DevicePollResult> PollAndConsumeDeviceCodeAsync(string rawDeviceCode, CancellationToken ct = default)
    {
        string hash = Es256JwtService.Sha256Hex(rawDeviceCode);
        await using NpgsqlConnection conn = await _ds.OpenConnectionAsync(ct);
        await using NpgsqlTransaction tx = await conn.BeginTransactionAsync(ct);

        string status;
        string scope;
        Guid? uid;
        Guid? did;
        DateTimeOffset exp;
        DateTimeOffset? lastPolledAt;
        await using (NpgsqlCommand sel = new("""
            SELECT status, scope, approved_user_id, approved_device_id, expires_at, last_polled_at
            FROM device_codes WHERE device_code_hash = $1 FOR UPDATE;
            """, conn, tx))
        {
            sel.Parameters.AddWithValue(hash);
            await using NpgsqlDataReader r = await sel.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return new DevicePollResult("invalid_grant", Guid.Empty, Guid.Empty, string.Empty);
            status = r.GetString(0);
            scope = r.GetString(1);
            uid = r.IsDBNull(2) ? null : r.GetGuid(2);
            did = r.IsDBNull(3) ? null : r.GetGuid(3);
            exp = r.GetFieldValue<DateTimeOffset>(4);
            lastPolledAt = r.IsDBNull(5) ? null : r.GetFieldValue<DateTimeOffset>(5);
        }

        DateTimeOffset now = DateTimeOffset.UtcNow;
        if (exp <= now)
            return new DevicePollResult("expired_token", Guid.Empty, Guid.Empty, string.Empty);

        if (string.Equals(status, "pending", StringComparison.Ordinal))
        {
            bool tooFast = lastPolledAt.HasValue && (now - lastPolledAt.Value) < MinDevicePollInterval;
            await using (NpgsqlCommand poll = new("UPDATE device_codes SET last_polled_at = $2 WHERE device_code_hash = $1;", conn, tx))
            {
                poll.Parameters.AddWithValue(hash);
                poll.Parameters.AddWithValue(now);
                await poll.ExecuteNonQueryAsync(ct);
            }
            await tx.CommitAsync(ct);
            return new DevicePollResult(tooFast ? "slow_down" : "authorization_pending", Guid.Empty, Guid.Empty, string.Empty);
        }

        if (string.Equals(status, "approved", StringComparison.Ordinal) && uid.HasValue && did.HasValue)
        {
            await using (NpgsqlCommand consume = new("UPDATE device_codes SET status = 'consumed', last_polled_at = $2 WHERE device_code_hash = $1;", conn, tx))
            {
                consume.Parameters.AddWithValue(hash);
                consume.Parameters.AddWithValue(now);
                await consume.ExecuteNonQueryAsync(ct);
            }
            await tx.CommitAsync(ct);
            return new DevicePollResult("approved", uid.Value, did.Value, scope);
        }

        await tx.CommitAsync(ct);
        return new DevicePollResult("invalid_grant", Guid.Empty, Guid.Empty, string.Empty);
    }

    public async Task<string> IssueRefreshTokenAsync(Guid userId, Guid deviceId, string scope, TimeSpan ttl, CancellationToken ct = default)
    {
        string raw = Es256JwtService.GenerateRandomToken(32);
        string hash = Es256JwtService.Sha256Hex(raw);
        DateTimeOffset now = DateTimeOffset.UtcNow;

        await using NpgsqlCommand cmd = _ds.CreateCommand("""
            INSERT INTO refresh_tokens (id, family_id, user_id, device_id, token_hash, scope, created_at, expires_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8);
            """);
        cmd.Parameters.AddWithValue(Guid.NewGuid());
        cmd.Parameters.AddWithValue(Guid.NewGuid());
        cmd.Parameters.AddWithValue(userId);
        cmd.Parameters.AddWithValue(deviceId);
        cmd.Parameters.AddWithValue(hash);
        cmd.Parameters.AddWithValue(scope);
        cmd.Parameters.AddWithValue(now);
        cmd.Parameters.AddWithValue(now.Add(ttl));
        await cmd.ExecuteNonQueryAsync(ct);
        return raw;
    }

    public async Task<RefreshRotationResult> RotateRefreshTokenAsync(string rawRefreshToken, TimeSpan ttl, CancellationToken ct = default)
    {
        string hash = Es256JwtService.Sha256Hex(rawRefreshToken);
        await using NpgsqlConnection conn = await _ds.OpenConnectionAsync(ct);
        await using NpgsqlTransaction tx = await conn.BeginTransactionAsync(ct);

        Guid familyId;
        Guid userId;
        Guid deviceId;
        string scope;
        DateTimeOffset exp;
        DateTimeOffset? usedAt;
        DateTimeOffset? revokedAt;
        await using (NpgsqlCommand sel = new("""
            SELECT family_id, user_id, device_id, scope, expires_at, used_at, revoked_at
            FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE;
            """, conn, tx))
        {
            sel.Parameters.AddWithValue(hash);
            await using NpgsqlDataReader r = await sel.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return new RefreshRotationResult(false, false, null, Guid.Empty, Guid.Empty, string.Empty);
            familyId = r.GetGuid(0);
            userId = r.GetGuid(1);
            deviceId = r.GetGuid(2);
            scope = r.GetString(3);
            exp = r.GetFieldValue<DateTimeOffset>(4);
            usedAt = r.IsDBNull(5) ? null : r.GetFieldValue<DateTimeOffset>(5);
            revokedAt = r.IsDBNull(6) ? null : r.GetFieldValue<DateTimeOffset>(6);
        }

        DateTimeOffset now = DateTimeOffset.UtcNow;
        if (usedAt is not null || revokedAt is not null)
        {
            await using (NpgsqlCommand revFam = new("UPDATE refresh_tokens SET revoked_at = $2 WHERE (family_id = $1 OR device_id = $3) AND revoked_at IS NULL;", conn, tx))
            {
                revFam.Parameters.AddWithValue(familyId);
                revFam.Parameters.AddWithValue(now);
                revFam.Parameters.AddWithValue(deviceId);
                await revFam.ExecuteNonQueryAsync(ct);
            }
            await using (NpgsqlCommand revDev = new("UPDATE devices SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL;", conn, tx))
            {
                revDev.Parameters.AddWithValue(deviceId);
                revDev.Parameters.AddWithValue(now);
                await revDev.ExecuteNonQueryAsync(ct);
            }
            await using (NpgsqlCommand aud = new("INSERT INTO audit_log (user_id, action, detail, created_at) VALUES ($1, $2, $3, $4);", conn, tx))
            {
                aud.Parameters.AddWithValue(userId);
                aud.Parameters.AddWithValue("security.refresh_reuse");
                aud.Parameters.AddWithValue("Alerte sécurité : réutilisation d'un refresh token détectée — appareil révoqué.");
                aud.Parameters.AddWithValue(now);
                await aud.ExecuteNonQueryAsync(ct);
            }
            await tx.CommitAsync(ct);
            return new RefreshRotationResult(false, true, null, userId, deviceId, scope);
        }

        if (exp <= now)
            return new RefreshRotationResult(false, false, null, Guid.Empty, Guid.Empty, string.Empty);

        await using (NpgsqlCommand chkDev = new("SELECT revoked_at FROM devices WHERE id = $1;", conn, tx))
        {
            chkDev.Parameters.AddWithValue(deviceId);
            object? devRev = await chkDev.ExecuteScalarAsync(ct);
            if (devRev is not DBNull && devRev is not null)
                return new RefreshRotationResult(false, false, null, Guid.Empty, Guid.Empty, string.Empty);
        }

        await using (NpgsqlCommand markUsed = new("UPDATE refresh_tokens SET used_at = $2 WHERE token_hash = $1;", conn, tx))
        {
            markUsed.Parameters.AddWithValue(hash);
            markUsed.Parameters.AddWithValue(now);
            await markUsed.ExecuteNonQueryAsync(ct);
        }

        await using (NpgsqlCommand touchDev = new("UPDATE devices SET last_seen_at = $2 WHERE id = $1;", conn, tx))
        {
            touchDev.Parameters.AddWithValue(deviceId);
            touchDev.Parameters.AddWithValue(now);
            await touchDev.ExecuteNonQueryAsync(ct);
        }

        string nextRaw = Es256JwtService.GenerateRandomToken(32);
        string nextHash = Es256JwtService.Sha256Hex(nextRaw);
        await using (NpgsqlCommand insNext = new("""
            INSERT INTO refresh_tokens (id, family_id, user_id, device_id, token_hash, scope, created_at, expires_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8);
            """, conn, tx))
        {
            insNext.Parameters.AddWithValue(Guid.NewGuid());
            insNext.Parameters.AddWithValue(familyId);
            insNext.Parameters.AddWithValue(userId);
            insNext.Parameters.AddWithValue(deviceId);
            insNext.Parameters.AddWithValue(nextHash);
            insNext.Parameters.AddWithValue(scope);
            insNext.Parameters.AddWithValue(now);
            insNext.Parameters.AddWithValue(now.Add(ttl));
            await insNext.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return new RefreshRotationResult(true, false, nextRaw, userId, deviceId, scope);
    }

    public async Task<DeviceRecord?> GetDeviceByIdAsync(Guid deviceId, CancellationToken ct = default)
    {
        await using NpgsqlCommand cmd = _ds.CreateCommand("SELECT id, user_id, label, pair_code, created_at, last_seen_at, revoked_at FROM devices WHERE id = $1;");
        cmd.Parameters.AddWithValue(deviceId);
        await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        return await r.ReadAsync(ct) ? ReadDevice(r) : null;
    }

    public async Task<List<DeviceRecord>> ListDevicesAsync(Guid userId, CancellationToken ct = default)
    {
        List<DeviceRecord> list = new();
        await using NpgsqlCommand cmd = _ds.CreateCommand("SELECT id, user_id, label, pair_code, created_at, last_seen_at, revoked_at FROM devices WHERE user_id = $1 ORDER BY created_at DESC;");
        cmd.Parameters.AddWithValue(userId);
        await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(ReadDevice(r));
        }
        return list;
    }

    public async Task<bool> RevokeDeviceAsync(Guid userId, Guid deviceId, CancellationToken ct = default)
    {
        await using NpgsqlConnection conn = await _ds.OpenConnectionAsync(ct);
        await using NpgsqlTransaction tx = await conn.BeginTransactionAsync(ct);

        string label;
        string code;
        bool alreadyRevoked;
        await using (NpgsqlCommand sel = new("SELECT label, pair_code, revoked_at FROM devices WHERE id = $1 AND user_id = $2 FOR UPDATE;", conn, tx))
        {
            sel.Parameters.AddWithValue(deviceId);
            sel.Parameters.AddWithValue(userId);
            await using NpgsqlDataReader r = await sel.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return false;
            label = r.GetString(0);
            code = r.GetString(1);
            alreadyRevoked = !r.IsDBNull(2);
        }

        if (!alreadyRevoked)
        {
            DateTimeOffset now = DateTimeOffset.UtcNow;
            await using (NpgsqlCommand updDev = new("UPDATE devices SET revoked_at = $2 WHERE id = $1;", conn, tx))
            {
                updDev.Parameters.AddWithValue(deviceId);
                updDev.Parameters.AddWithValue(now);
                await updDev.ExecuteNonQueryAsync(ct);
            }
            await using (NpgsqlCommand updTok = new("UPDATE refresh_tokens SET revoked_at = $2 WHERE device_id = $1 AND revoked_at IS NULL;", conn, tx))
            {
                updTok.Parameters.AddWithValue(deviceId);
                updTok.Parameters.AddWithValue(now);
                await updTok.ExecuteNonQueryAsync(ct);
            }
            await using (NpgsqlCommand aud = new("INSERT INTO audit_log (user_id, action, detail, created_at) VALUES ($1, $2, $3, $4);", conn, tx))
            {
                aud.Parameters.AddWithValue(userId);
                aud.Parameters.AddWithValue("device.revoked");
                aud.Parameters.AddWithValue("Révocation immédiate de l'appareil « " + label + " » (" + code + ").");
                aud.Parameters.AddWithValue(now);
                await aud.ExecuteNonQueryAsync(ct);
            }
        }

        await tx.CommitAsync(ct);
        return true;
    }

    public async Task SaveWebAuthnChallengeAsync(string challengeHash, string purpose, Guid? userId, string optionsJson, TimeSpan ttl, CancellationToken ct = default)
    {
        DateTimeOffset now = DateTimeOffset.UtcNow;
        await using (NpgsqlCommand prune = _ds.CreateCommand("DELETE FROM webauthn_challenges WHERE expires_at <= $1;"))
        {
            prune.Parameters.AddWithValue(now);
            await prune.ExecuteNonQueryAsync(ct);
        }

        await using NpgsqlCommand cmd = _ds.CreateCommand(
            "INSERT INTO webauthn_challenges (challenge_hash, purpose, user_id, options_json, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6);");
        cmd.Parameters.AddWithValue(challengeHash);
        cmd.Parameters.AddWithValue(purpose);
        cmd.Parameters.AddWithValue(userId.HasValue ? (object)userId.Value : DBNull.Value);
        cmd.Parameters.AddWithValue(optionsJson);
        cmd.Parameters.AddWithValue(now);
        cmd.Parameters.AddWithValue(now.Add(ttl));
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<WebAuthnChallengeRecord?> ConsumeWebAuthnChallengeAsync(string challengeHash, string purpose, Guid? expectedUserId, CancellationToken ct = default)
    {
        await using NpgsqlCommand cmd = _ds.CreateCommand(
            "DELETE FROM webauthn_challenges WHERE challenge_hash = $1 RETURNING challenge_hash, purpose, user_id, options_json, created_at, expires_at;");
        cmd.Parameters.AddWithValue(challengeHash);
        await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;

        WebAuthnChallengeRecord rec = new(
            r.GetString(0),
            r.GetString(1),
            r.IsDBNull(2) ? null : r.GetGuid(2),
            r.GetString(3),
            r.GetFieldValue<DateTimeOffset>(4),
            r.GetFieldValue<DateTimeOffset>(5));

        if (rec.ExpiresAt <= DateTimeOffset.UtcNow) return null;
        if (!string.Equals(rec.Purpose, purpose, StringComparison.Ordinal)) return null;
        if (expectedUserId.HasValue && rec.UserId != expectedUserId) return null;
        return rec;
    }

    public async Task<PasskeyRecord?> CreatePasskeyAsync(Guid userId, string credentialId, string label, string credType, string publicKeyCose, long signCount, string transports, CancellationToken ct = default)
    {
        DateTimeOffset now = DateTimeOffset.UtcNow;
        Guid id = Guid.NewGuid();
        try
        {
            await using NpgsqlConnection conn = await _ds.OpenConnectionAsync(ct);
            await using NpgsqlTransaction tx = await conn.BeginTransactionAsync(ct);

            await using (NpgsqlCommand ins = new(
                "INSERT INTO webauthn_credentials (id, user_id, credential_id, label, cred_type, public_key_cose, sign_count, transports, created_at, last_used_at) " +
                "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9);", conn, tx))
            {
                ins.Parameters.AddWithValue(id);
                ins.Parameters.AddWithValue(userId);
                ins.Parameters.AddWithValue(credentialId);
                ins.Parameters.AddWithValue(label);
                ins.Parameters.AddWithValue(credType);
                ins.Parameters.AddWithValue(publicKeyCose);
                ins.Parameters.AddWithValue(signCount);
                ins.Parameters.AddWithValue(transports);
                ins.Parameters.AddWithValue(now);
                await ins.ExecuteNonQueryAsync(ct);
            }

            await using (NpgsqlCommand aud = new(
                "INSERT INTO audit_log (user_id, action, detail, created_at) VALUES ($1, $2, $3, $4);", conn, tx))
            {
                aud.Parameters.AddWithValue(userId);
                aud.Parameters.AddWithValue("passkey.added");
                aud.Parameters.AddWithValue("Passkey WebAuthn ajoutée : « " + label + " ».");
                aud.Parameters.AddWithValue(now);
                await aud.ExecuteNonQueryAsync(ct);
            }

            await tx.CommitAsync(ct);
            return new PasskeyRecord(id, userId, credentialId, label, credType, publicKeyCose, signCount, transports, now, now);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            return null;
        }
    }

    public async Task<PasskeyRecord?> GetPasskeyByCredentialIdAsync(string credentialId, CancellationToken ct = default)
    {
        await using NpgsqlCommand cmd = _ds.CreateCommand(
            "SELECT id, user_id, credential_id, label, cred_type, public_key_cose, sign_count, transports, created_at, last_used_at " +
            "FROM webauthn_credentials WHERE credential_id = $1;");
        cmd.Parameters.AddWithValue(credentialId);
        await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        return await r.ReadAsync(ct) ? ReadPasskey(r) : null;
    }

    public async Task<List<PasskeyRecord>> ListPasskeysAsync(Guid userId, CancellationToken ct = default)
    {
        List<PasskeyRecord> list = new();
        await using NpgsqlCommand cmd = _ds.CreateCommand(
            "SELECT id, user_id, credential_id, label, cred_type, public_key_cose, sign_count, transports, created_at, last_used_at " +
            "FROM webauthn_credentials WHERE user_id = $1 ORDER BY created_at DESC;");
        cmd.Parameters.AddWithValue(userId);
        await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(ReadPasskey(r));
        }
        return list;
    }

    public async Task<bool> UpdatePasskeyUsageAsync(Guid passkeyId, long newSignCount, CancellationToken ct = default)
    {
        await using NpgsqlCommand cmd = _ds.CreateCommand(
            "UPDATE webauthn_credentials SET sign_count = $2, last_used_at = $3 WHERE id = $1 AND sign_count <= $2;");
        cmd.Parameters.AddWithValue(passkeyId);
        cmd.Parameters.AddWithValue(newSignCount);
        cmd.Parameters.AddWithValue(DateTimeOffset.UtcNow);
        return (await cmd.ExecuteNonQueryAsync(ct)) > 0;
    }

    public async Task<bool> DeletePasskeyAsync(Guid userId, Guid passkeyId, CancellationToken ct = default)
    {
        await using NpgsqlConnection conn = await _ds.OpenConnectionAsync(ct);
        await using NpgsqlTransaction tx = await conn.BeginTransactionAsync(ct);

        string label;
        await using (NpgsqlCommand del = new(
            "DELETE FROM webauthn_credentials WHERE id = $1 AND user_id = $2 RETURNING label;", conn, tx))
        {
            del.Parameters.AddWithValue(passkeyId);
            del.Parameters.AddWithValue(userId);
            object? res = await del.ExecuteScalarAsync(ct);
            if (res is null) return false;
            label = (string)res;
        }

        await using (NpgsqlCommand aud = new(
            "INSERT INTO audit_log (user_id, action, detail, created_at) VALUES ($1, $2, $3, $4);", conn, tx))
        {
            aud.Parameters.AddWithValue(userId);
            aud.Parameters.AddWithValue("passkey.deleted");
            aud.Parameters.AddWithValue("Passkey WebAuthn supprimée : « " + label + " ».");
            aud.Parameters.AddWithValue(DateTimeOffset.UtcNow);
            await aud.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return true;
    }

    public async Task AppendAuditAsync(Guid userId, string action, string detail, CancellationToken ct = default)
    {
        await using NpgsqlCommand cmd = _ds.CreateCommand("INSERT INTO audit_log (user_id, action, detail, created_at) VALUES ($1, $2, $3, $4);");
        cmd.Parameters.AddWithValue(userId);
        cmd.Parameters.AddWithValue(action);
        cmd.Parameters.AddWithValue(detail);
        cmd.Parameters.AddWithValue(DateTimeOffset.UtcNow);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<List<AuditEventRecord>> ListAuditAsync(Guid userId, int limit = 16, CancellationToken ct = default)
    {
        List<AuditEventRecord> list = new();
        await using NpgsqlCommand cmd = _ds.CreateCommand("SELECT id, user_id, action, detail, created_at FROM audit_log WHERE user_id = $1 ORDER BY id DESC LIMIT $2;");
        cmd.Parameters.AddWithValue(userId);
        cmd.Parameters.AddWithValue(limit);
        await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(new AuditEventRecord(r.GetInt64(0), r.GetGuid(1), r.GetString(2), r.GetString(3), r.GetFieldValue<DateTimeOffset>(4)));
        }
        return list;
    }

    public async Task<UserRecord?> UpdateUserRoleAsync(Guid adminUserId, Guid targetUserId, string newRole, CancellationToken ct = default)
    {
        await using NpgsqlConnection conn = await _ds.OpenConnectionAsync(ct);
        await using NpgsqlTransaction tx = await conn.BeginTransactionAsync(ct);

        string prevRole;
        string targetName;
        await using (NpgsqlCommand sel = new("SELECT role, display_name FROM users WHERE id = $1 FOR UPDATE;", conn, tx))
        {
            sel.Parameters.AddWithValue(targetUserId);
            await using NpgsqlDataReader r = await sel.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return null;
            prevRole = r.GetString(0);
            targetName = r.GetString(1);
        }

        DateTimeOffset now = DateTimeOffset.UtcNow;
        UserRecord updated;
        await using (NpgsqlCommand upd = new(
            "UPDATE users SET role = $2, updated_at = $3 WHERE id = $1 RETURNING id, discord_id, display_name, privacy_level, role, created_at, updated_at;", conn, tx))
        {
            upd.Parameters.AddWithValue(targetUserId);
            upd.Parameters.AddWithValue(newRole);
            upd.Parameters.AddWithValue(now);
            await using NpgsqlDataReader r = await upd.ExecuteReaderAsync(ct);
            await r.ReadAsync(ct);
            updated = ReadUser(r);
        }

        await using (NpgsqlCommand aud1 = new(
            "INSERT INTO audit_log (user_id, action, detail, created_at) VALUES ($1, $2, $3, $4);", conn, tx))
        {
            aud1.Parameters.AddWithValue(targetUserId);
            aud1.Parameters.AddWithValue("role.updated");
            aud1.Parameters.AddWithValue("Rôle modifié : " + prevRole + " → " + newRole + ".");
            aud1.Parameters.AddWithValue(now);
            await aud1.ExecuteNonQueryAsync(ct);
        }

        if (adminUserId != targetUserId)
        {
            await using NpgsqlCommand aud2 = new(
                "INSERT INTO audit_log (user_id, action, detail, created_at) VALUES ($1, $2, $3, $4);", conn, tx);
            aud2.Parameters.AddWithValue(adminUserId);
            aud2.Parameters.AddWithValue("admin.role_updated");
            aud2.Parameters.AddWithValue("Rôle de « " + targetName + " » modifié : " + prevRole + " → " + newRole + ".");
            aud2.Parameters.AddWithValue(now);
            await aud2.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return updated;
    }

    public async Task<int> CountAdminsAsync(CancellationToken ct = default)
    {
        await using NpgsqlCommand cmd = _ds.CreateCommand("SELECT COUNT(*)::int FROM users WHERE role = 'admin';");
        object? res = await cmd.ExecuteScalarAsync(ct);
        return res is int i ? i : Convert.ToInt32(res);
    }

    public async Task<AdminOverviewData> GetAdminOverviewAsync(int offset = 0, int limit = 25, CancellationToken ct = default)
    {
        int safeOffset = Math.Max(0, offset);
        int safeLimit = Math.Clamp(limit, 1, 100);
        DateTimeOffset now = DateTimeOffset.UtcNow;
        DateTimeOffset d7 = now.AddDays(-7);
        DateTimeOffset d30 = now.AddDays(-30);

        int totalUsers = 0;
        int roleUser = 0;
        int roleTester = 0;
        int roleAdmin = 0;
        int active7d = 0;
        int active30d = 0;

        const string userAggSql = """
            WITH activity AS (
                SELECT
                    u.role,
                    GREATEST(u.updated_at, COALESCE(d.last_seen, u.updated_at), COALESCE(p.last_used, u.updated_at)) AS last_active
                FROM users u
                LEFT JOIN (SELECT user_id, MAX(last_seen_at) AS last_seen FROM devices GROUP BY user_id) d ON d.user_id = u.id
                LEFT JOIN (SELECT user_id, MAX(last_used_at) AS last_used FROM webauthn_credentials GROUP BY user_id) p ON p.user_id = u.id
            )
            SELECT
                COUNT(*)::int,
                COUNT(*) FILTER (WHERE role = 'admin')::int,
                COUNT(*) FILTER (WHERE role = 'tester')::int,
                COUNT(*) FILTER (WHERE role NOT IN ('admin', 'tester'))::int,
                COUNT(*) FILTER (WHERE last_active >= $1)::int,
                COUNT(*) FILTER (WHERE last_active >= $2)::int
            FROM activity;
            """;

        await using (NpgsqlCommand aggCmd = _ds.CreateCommand(userAggSql))
        {
            aggCmd.Parameters.AddWithValue(d7);
            aggCmd.Parameters.AddWithValue(d30);
            await using NpgsqlDataReader ar = await aggCmd.ExecuteReaderAsync(ct);
            if (await ar.ReadAsync(ct))
            {
                totalUsers = ar.GetInt32(0);
                roleAdmin = ar.GetInt32(1);
                roleTester = ar.GetInt32(2);
                roleUser = ar.GetInt32(3);
                active7d = ar.GetInt32(4);
                active30d = ar.GetInt32(5);
            }
        }

        List<AdminUserRowData> users = new();
        const string userSql = """
            SELECT
                u.id, u.discord_id, u.display_name, u.privacy_level, u.role, u.created_at, u.updated_at,
                COALESCE(d.active_cnt, 0)::int,
                COALESCE(d.total_cnt, 0)::int,
                COALESCE(p.pk_cnt, 0)::int,
                GREATEST(u.updated_at, COALESCE(d.last_seen, u.updated_at), COALESCE(p.last_used, u.updated_at)) AS last_active
            FROM users u
            LEFT JOIN (
                SELECT user_id,
                       COUNT(*) FILTER (WHERE revoked_at IS NULL) AS active_cnt,
                       COUNT(*) AS total_cnt,
                       MAX(last_seen_at) AS last_seen
                FROM devices GROUP BY user_id
            ) d ON d.user_id = u.id
            LEFT JOIN (
                SELECT user_id, COUNT(*) AS pk_cnt, MAX(last_used_at) AS last_used
                FROM webauthn_credentials GROUP BY user_id
            ) p ON p.user_id = u.id
            ORDER BY u.created_at DESC, u.id ASC
            LIMIT $1 OFFSET $2;
            """;

        await using (NpgsqlCommand cmd = _ds.CreateCommand(userSql))
        {
            cmd.Parameters.AddWithValue(safeLimit);
            cmd.Parameters.AddWithValue(safeOffset);
            await using NpgsqlDataReader r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                UserRecord u = ReadUser(r);
                int devActive = r.GetInt32(7);
                int devTotal = r.GetInt32(8);
                int pkCnt = r.GetInt32(9);
                DateTimeOffset lastActive = r.GetFieldValue<DateTimeOffset>(10);
                users.Add(new AdminUserRowData(u, devActive, devTotal, pkCnt, lastActive));
            }
        }

        int activeDevices = 0;
        int revokedDevices = 0;
        int totalPasskeys = 0;
        int activeWebSessions = 0;

        await using (NpgsqlCommand statsCmd = _ds.CreateCommand(
            "SELECT " +
            "(SELECT COUNT(*)::int FROM devices WHERE revoked_at IS NULL), " +
            "(SELECT COUNT(*)::int FROM devices WHERE revoked_at IS NOT NULL), " +
            "(SELECT COUNT(*)::int FROM webauthn_credentials), " +
            "(SELECT COUNT(*)::int FROM web_sessions WHERE revoked_at IS NULL AND expires_at > $1);"))
        {
            statsCmd.Parameters.AddWithValue(now);
            await using NpgsqlDataReader sr = await statsCmd.ExecuteReaderAsync(ct);
            if (await sr.ReadAsync(ct))
            {
                activeDevices = sr.GetInt32(0);
                revokedDevices = sr.GetInt32(1);
                totalPasskeys = sr.GetInt32(2);
                activeWebSessions = sr.GetInt32(3);
            }
        }

        List<DownloadCounterRecord> downloads = new();
        await using (NpgsqlCommand dlCmd = _ds.CreateCommand("SELECT package_key, count, updated_at FROM download_counters ORDER BY package_key ASC;"))
        await using (NpgsqlDataReader dr = await dlCmd.ExecuteReaderAsync(ct))
        {
            while (await dr.ReadAsync(ct))
            {
                downloads.Add(new DownloadCounterRecord(dr.GetString(0), dr.GetInt64(1), dr.GetFieldValue<DateTimeOffset>(2)));
            }
        }

        return new AdminOverviewData(
            totalUsers,
            roleUser,
            roleTester,
            roleAdmin,
            active7d,
            active30d,
            activeDevices,
            revokedDevices,
            totalPasskeys,
            activeWebSessions,
            downloads,
            users,
            safeOffset,
            safeLimit);
    }

    public async Task<int> PurgeExpiredAsync(CancellationToken ct = default)
    {
        if (!_schemaReady) return 0;
        const string sql = """
            WITH d1 AS (DELETE FROM oauth_states WHERE expires_at <= NOW() RETURNING 1),
                 d2 AS (DELETE FROM webauthn_challenges WHERE expires_at <= NOW() RETURNING 1),
                 d3 AS (DELETE FROM device_codes WHERE expires_at <= NOW() RETURNING 1),
                 d4 AS (DELETE FROM web_sessions WHERE expires_at <= NOW() OR (revoked_at IS NOT NULL AND revoked_at <= NOW() - INTERVAL '7 days') RETURNING 1),
                 d5 AS (DELETE FROM refresh_tokens WHERE expires_at <= NOW() OR (revoked_at IS NOT NULL AND revoked_at <= NOW() - INTERVAL '7 days') RETURNING 1),
                 d6 AS (DELETE FROM audit_log WHERE created_at <= NOW() - INTERVAL '180 days' RETURNING 1)
            SELECT (SELECT COUNT(*)::int FROM d1)
                 + (SELECT COUNT(*)::int FROM d2)
                 + (SELECT COUNT(*)::int FROM d3)
                 + (SELECT COUNT(*)::int FROM d4)
                 + (SELECT COUNT(*)::int FROM d5)
                 + (SELECT COUNT(*)::int FROM d6);
            """;
        await using NpgsqlCommand cmd = _ds.CreateCommand(sql);
        object? res = await cmd.ExecuteScalarAsync(ct);
        return res is int i ? i : Convert.ToInt32(res);
    }

    private static UserRecord ReadUser(NpgsqlDataReader r) =>
        new(r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetFieldValue<DateTimeOffset>(5), r.GetFieldValue<DateTimeOffset>(6));

    private static DeviceRecord ReadDevice(NpgsqlDataReader r) =>
        new(r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetString(3), r.GetFieldValue<DateTimeOffset>(4), r.GetFieldValue<DateTimeOffset>(5), r.IsDBNull(6) ? null : r.GetFieldValue<DateTimeOffset>(6));

    private static PasskeyRecord ReadPasskey(NpgsqlDataReader r) =>
        new(r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5), r.GetInt64(6), r.GetString(7), r.GetFieldValue<DateTimeOffset>(8), r.GetFieldValue<DateTimeOffset>(9));
}
